import { Router } from "express";
import mongoose from "mongoose";
import { getSubHubDbConnection } from "../db/sub-hub-connections.js";
import { getCustomersConnection } from "../db/customers-connection.js";
import { SubHub } from "../db/models/sub-hub.js";
import { requireAuth } from "../middlewares/auth.js";
import { unlockAnalytics, requireAnalyticsPin } from "../middlewares/analytics-pin.js";
import { loadScope, type ScopedRequest } from "../middlewares/scope.js";
import { computeAnalytics, istParts } from "../lib/analytics-engine.mjs";

const router = Router();
router.use(requireAuth as any);
router.post("/unlock", unlockAnalytics as any);
router.use(requireAnalyticsPin as any);
router.use(loadScope as any);

const DAY_MS = 86_400_000;
const MAX_ORDERS = 60_000;
const CATALOG_TTL_MS = 5 * 60 * 1000;
const FTW_REGEX = new RegExp("^#*FTW", "i");

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ORDER_PROJECTION = {
  orderId: 1, createdAt: 1, status: 1, paymentStatus: 1, total: 1, discount: 1, slotCharge: 1, deliveryCharge: 1,
  paidAmount: 1, customerId: 1, customerName: 1, phone: 1, subHubName: 1, subHubId: 1, payments: 1, paymentMode: 1,
  timeslotLabel: 1, deliveryType: 1, scheduleType: 1, isExpress: 1, cancellationReason: 1, cancelReason: 1,
  assignedDeliveryPersonId: 1, assignedDeliveryPersonName: 1, deliveryAssignedAt: 1, deliveryPickedUpAt: 1,
  deliveryDeliveredAt: 1, deliveryArea: 1, dueAmount: 1, walletUsed: 1,
  "items.productId": 1, "items.name": 1, "items.price": 1, "items.quantity": 1, "items.unit": 1, "items.imageUrl": 1,
} as const;

// ── Product catalog (id → category) with a short cache ──────────────────
type CatalogEntry = { category: string; name: string; imageUrl: string };
const catalogCache = new Map<string, { at: number; map: Map<string, CatalogEntry> }>();

async function getCatalog(req: ScopedRequest): Promise<Map<string, CatalogEntry>> {
  const scope = req.scope;
  const cacheKey = !scope || scope.isMaster ? "all" : [...scope.subHubIds].sort().join(",");
  const hit = catalogCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CATALOG_TTL_MS) return hit.map;

  const filter: any = !scope || scope.isMaster ? {} : { _id: { $in: scope.subHubIds.map((id) => new mongoose.Types.ObjectId(id)) } };
  const hubs: any[] = await SubHub.find(filter, { dbName: 1 }).lean();
  const map = new Map<string, CatalogEntry>();
  await Promise.all(
    hubs.filter((h) => h.dbName).map(async (h) => {
      try {
        const conn = await getSubHubDbConnection(h.dbName);
        const docs = await conn.db!.collection("products")
          .find({}, { projection: { name: 1, category: 1, imageUrl: 1 } }).toArray();
        for (const d of docs) {
          map.set(String(d._id), {
            category: String(d.category || "").trim() || "Uncategorised",
            name: String(d.name || ""),
            imageUrl: typeof d.imageUrl === "string" ? d.imageUrl : "",
          });
        }
      } catch {
        /* a sub hub DB that cannot be read only affects category labels */
      }
    }),
  );
  catalogCache.set(cacheKey, { at: Date.now(), map });
  return map;
}

function scopeClauses(req: ScopedRequest): any[] | null {
  const scope = req.scope;
  if (!scope || scope.isMaster) return [];
  if (scope.subHubIds.length === 0) return null;
  return [{ subHubId: { $in: scope.subHubIds } }];
}

async function ordersCollection() {
  return (await getSubHubDbConnection("orders")).db!.collection("orders");
}

function customerClause(key: string): any | null {
  if (key.startsWith("id:")) return { customerId: key.slice(3) };
  if (key.startsWith("ph:")) return { phone: { $regex: `${escapeRegex(key.slice(3))}$` } };
  if (key.startsWith("nm:")) return { customerName: key.slice(3) };
  return null;
}

// GET /api/analytics/options  — categories and products for the filter pickers
router.get("/options", async (req: ScopedRequest, res) => {
  try {
    const catalog = await getCatalog(req);
    const categories = [...new Set([...catalog.values()].map((c) => c.category))].sort();
    const products = [...catalog.entries()]
      .map(([key, v]) => ({ key, name: v.name, category: v.category }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ categories, products });
  } catch (err) {
    req.log.error({ err }, "Failed to load analytics options");
    res.status(500).json({ error: "InternalError", message: "Failed to load filter options" });
  }
});

// GET /api/analytics/customers/search?q=
router.get("/customers/search", async (req: ScopedRequest, res) => {
  try {
    const term = String(req.query.q ?? "").trim();
    if (term.length < 2) { res.json({ results: [] }); return; }
    const scoped = scopeClauses(req);
    if (scoped === null) { res.json({ results: [] }); return; }

    const rx = new RegExp(escapeRegex(term), "i");
    const cc = (await getCustomersConnection()).db!.collection("customers");
    const docs = await cc.find({ $or: [{ name: rx }, { phone: rx }] }, { projection: { name: 1, phone: 1 } }).limit(10).toArray();
    const ids = docs.map((d) => String(d._id));
    const orders = await ordersCollection();
    const stats = ids.length
      ? await orders.aggregate([
          { $match: { $and: [{ isDeleted: { $ne: true } }, ...scoped, { customerId: { $in: ids } }, { status: { $ne: "cancelled" } }, { paymentStatus: { $ne: "failed" } }] } },
          { $group: { _id: "$customerId", orders: { $sum: 1 }, spend: { $sum: "$total" }, last: { $max: "$createdAt" } } },
        ]).toArray()
      : [];
    const byId = new Map(stats.map((s) => [String(s._id), s]));
    const results = docs.filter((d) => byId.has(String(d._id))).map((d) => {
      const s = byId.get(String(d._id));
      return { key: `id:${d._id}`, name: d.name || "Unnamed", phone: d.phone || "", orders: s?.orders ?? 0, spend: Math.round(s?.spend ?? 0), lastOrder: s?.last ?? null };
    }).sort((a, b) => b.orders - a.orders);
    res.json({ results });
  } catch (err) {
    req.log.error({ err }, "Customer search failed");
    res.status(500).json({ error: "InternalError", message: "Customer search failed" });
  }
});

// GET /api/analytics/overview?from&to&subHubId&status&channel&category&product&customer
// With no `from`, the whole history of the system is analysed.
router.get("/overview", async (req: ScopedRequest, res) => {
  try {
    const q = req.query as Record<string, string>;
    const scoped = scopeClauses(req);
    if (scoped === null) { res.json({ empty: true }); return; }

    const now = new Date();
    const end = q.to ? new Date(`${q.to}T23:59:59.999+05:30`) : now;
    const explicitStart = q.from ? new Date(`${q.from}T00:00:00+05:30`) : null;
    if (Number.isNaN(end.getTime()) || (explicitStart && Number.isNaN(explicitStart.getTime()))) {
      res.status(400).json({ error: "ValidationError", message: "Invalid date range" });
      return;
    }
    const channel = q.channel === "FTS" || q.channel === "FTW" ? q.channel : "";

    const scopeAnd: any[] = [{ isDeleted: { $ne: true } }, ...scoped];
    if (q.subHubId) {
      if (req.scope && !req.scope.isMaster && !req.scope.subHubIds.includes(q.subHubId)) {
        res.status(403).json({ error: "Forbidden", message: "Sub hub not in your scope" });
        return;
      }
      scopeAnd.push({ subHubId: q.subHubId });
    }
    const channelAnd: any[] = channel === "FTW"
      ? [{ orderId: { $regex: FTW_REGEX } }]
      : channel === "FTS" ? [{ orderId: { $not: FTW_REGEX } }] : [];
    const statusAnd: any[] = q.status ? [{ status: q.status }] : [];
    const customerAnd: any[] = [];
    if (q.customer) {
      const c = customerClause(q.customer);
      if (!c) { res.status(400).json({ error: "ValidationError", message: "Invalid customer" }); return; }
      customerAnd.push(c);
    }
    const filterAnd = [...scopeAnd, ...channelAnd, ...statusAnd, ...customerAnd];

    const orders = await ordersCollection();

    const firstDoc = await orders.find({ $and: scopeAnd }, { projection: { createdAt: 1 } }).sort({ createdAt: 1 }).limit(1).toArray();
    const systemStart: Date = firstDoc[0]?.createdAt ? new Date(firstDoc[0].createdAt) : now;
    let rangeStart = explicitStart ?? systemStart;
    if (rangeStart > end) rangeStart = end;

    const createdRange: any = { $lte: end };
    if (explicitStart) createdRange.$gte = explicitStart;

    // Previous period (explicit ranges only)
    let prevStart: Date | null = null;
    let prevEnd: Date | null = null;
    if (explicitStart) {
      const span = end.getTime() - explicitStart.getTime();
      prevStart = new Date(explicitStart.getTime() - span - 1);
      prevEnd = new Date(explicitStart.getTime() - 1);
    }

    const loadOrders = (range: any) =>
      orders.find({ $and: [...filterAnd, { createdAt: range }] }, { projection: ORDER_PROJECTION as any })
        .sort({ createdAt: -1 }).allowDiskUse(true).limit(MAX_ORDERS).toArray();

    const historyMatch = { $and: [...scopeAnd, ...channelAnd, { status: { $ne: "cancelled" } }, { paymentStatus: { $ne: "failed" } }] };
    const hasItemFilter = !!(q.category || q.product);

    const [periodOrders, prevOrders, catalog, historyRaw] = await Promise.all([
      loadOrders(createdRange),
      prevStart && prevEnd ? loadOrders({ $gte: prevStart, $lte: prevEnd }) : Promise.resolve([] as any[]),
      getCatalog(req),
      orders.aggregate([
        { $match: historyMatch },
        { $sort: { createdAt: 1 } },
        { $group: {
          _id: "$customerId", name: { $last: "$customerName" }, phone: { $last: "$phone" },
          first: { $min: "$createdAt" }, last: { $max: "$createdAt" }, count: { $sum: 1 }, spend: { $sum: "$total" },
          firstOrderId: { $first: "$orderId" },
        } },
      ]).toArray(),
    ]);

    const customerHistory = historyRaw
      .filter((h) => h._id)
      .map((h) => ({ key: `id:${h._id}`, name: h.name, phone: h.phone, first: h.first, last: h.last, count: h.count, spend: h.spend, firstOrderId: h.firstOrderId }));

    // FTW payment funnel (includes soft-deleted failed checkouts)
    let ftwFunnel: any = null;
    if (channel !== "FTS" && !hasItemFilter) {
      const funnelScope = [...scoped, ...(q.subHubId ? [{ subHubId: q.subHubId }] : []), ...customerAnd];
      const rows = await orders.aggregate([
        { $match: { $and: [...funnelScope, { orderId: { $regex: FTW_REGEX } }, { createdAt: createdRange }] } },
        { $group: { _id: { ps: "$paymentStatus", cl: "$ftwPaymentCleanupReason" }, n: { $sum: 1 }, value: { $sum: "$total" } } },
      ]).toArray();
      const f = { attempts: 0, paid: 0, failed: 0, timedOut: 0, awaiting: 0, failedValue: 0, timedOutValue: 0, paidValue: 0 };
      for (const r of rows) {
        const ps = String(r._id?.ps ?? "");
        const cl = String(r._id?.cl ?? "");
        f.attempts += r.n;
        if (["paid", "completed", "partial"].includes(ps)) { f.paid += r.n; f.paidValue += r.value || 0; }
        else if (ps === "failed" && cl === "payment_timeout") { f.timedOut += r.n; f.timedOutValue += r.value || 0; }
        else if (ps === "failed") { f.failed += r.n; f.failedValue += r.value || 0; }
        else f.awaiting += r.n;
      }
      ftwFunnel = { ...f, successRate: f.attempts ? Math.round((f.paid / f.attempts) * 1000) / 10 : 0 };
    }

    // Wallet snapshot + registered customers
    let wallet: any = null;
    try {
      const cc = (await getCustomersConnection()).db!.collection("customers");
      const w = await cc.aggregate([{ $group: {
        _id: null, total: { $sum: "$walletBalance" },
        withBalance: { $sum: { $cond: [{ $gt: ["$walletBalance", 0] }, 1, 0] } }, registered: { $sum: 1 },
      } }]).toArray();
      if (w[0]) wallet = { totalBalance: Math.round(w[0].total || 0), customersWithBalance: w[0].withBalance, registered: w[0].registered };
    } catch { /* wallet snapshot is optional */ }

    // Demand-trend windows
    const trend = explicitStart && prevStart && prevEnd
      ? { label: "vs the previous period", curStart: explicitStart, curEnd: end, prevStart, prevEnd }
      : {
          label: "last 30 days vs the 30 days before",
          curStart: new Date(end.getTime() - 30 * DAY_MS), curEnd: end,
          prevStart: new Date(end.getTime() - 60 * DAY_MS), prevEnd: new Date(end.getTime() - 30 * DAY_MS - 1),
        };

    const result = computeAnalytics({
      orders: periodOrders,
      prevOrders,
      filters: { category: q.category || undefined, product: q.product || undefined, customerKey: q.customer || undefined },
      ctx: {
        catalog, now, rangeStart, rangeEnd: end, allTime: !explicitStart, explicitStart: !!explicitStart,
        hasCompare: !!explicitStart, trend, customerHistory, ftwFunnel, wallet,
      },
    });

    let customerProfile: any = null;
    if (q.customer?.startsWith("id:") && historyRaw.some((h) => String(h._id) === q.customer!.slice(3))) {
      try {
        const cc = (await getCustomersConnection()).db!.collection("customers");
        const doc = await cc.findOne({ _id: new mongoose.Types.ObjectId(q.customer.slice(3)) } as any);
        if (doc) {
          const addresses: any[] = Array.isArray(doc.addresses) ? doc.addresses : [];
          customerProfile = {
            name: doc.name || "", phone: doc.phone || "", email: doc.email || "", since: doc.createdAt ?? null,
            walletBalance: Number(doc.walletBalance) || 0,
            areas: [...new Set(addresses.map((a) => String(a?.area || "").trim()).filter(Boolean))].slice(0, 4),
            addressCount: addresses.length,
          };
        }
      } catch { /* profile is optional */ }
    }

    res.json({
      meta: {
        systemStart: istParts(systemStart).day,
        from: istParts(rangeStart).day,
        to: istParts(end).day,
        allTime: !explicitStart,
        compareFrom: prevStart ? istParts(prevStart).day : null,
        compareTo: prevEnd ? istParts(prevEnd).day : null,
        truncated: periodOrders.length >= MAX_ORDERS,
        generatedAt: now.toISOString(),
      },
      customerProfile,
      ...result,
    });
  } catch (err) {
    req.log.error({ err }, "Failed to build analytics overview");
    res.status(500).json({ error: "InternalError", message: "Failed to build analytics" });
  }
});

export default router;
