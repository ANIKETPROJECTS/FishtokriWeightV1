import { Router, type IRouter } from "express";
import mongoose from "mongoose";
import { SubHub } from "../db/models/sub-hub.js";
import { SuperHub } from "../db/models/super-hub.js";
import { getSubHubDbConnection } from "../db/sub-hub-connections.js";
import { requireAuth } from "../middlewares/auth.js";
import { loadScope, type ScopedRequest } from "../middlewares/scope.js";
import { logger } from "../lib/logger.js";

const router: IRouter = Router();
router.use(requireAuth as any);
router.use(loadScope as any);

const MOVEMENTS_COLLECTION = "inventory_movements";
const ADJUSTMENTS_COLLECTION = "inventory_adjustments";

// ── Process-level mutex: prevents concurrent product-stock mutations from
// overlapping reads (two simultaneous orders deducting the same product each
// read the same stale qty and both write back qty-5 instead of qty-10).
let _deductionBusy = false;
async function withDeductionLock<T>(fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  while (_deductionBusy) {
    if (Date.now() - start > 10_000) throw new Error("deduction lock timeout after 10s");
    await new Promise((r) => setTimeout(r, 50));
  }
  _deductionBusy = true;
  try { return await fn(); }
  finally { _deductionBusy = false; }
}

/**
 * Thrown when a stock deduction is blocked because available inventory is
 * less than the requested quantity. Caught in the order-creation route to
 * return a 409 and cancel the just-inserted order document.
 */
export class InsufficientStockError extends Error {
  constructor(
    public readonly productName: string,
    public readonly available: number,
    public readonly requested: number,
  ) {
    super(`Insufficient stock for "${productName}": requested ${requested}, available ${available}`);
    this.name = "InsufficientStockError";
  }
}

function toId(id: string) {
  try { return new mongoose.Types.ObjectId(id); } catch { return null; }
}

/**
 * Returns true if the request user is allowed to access the given sub hub.
 * Master admins always have access; non-master users must have the sub hub
 * in their resolved scope.
 */
function userCanAccessSubHub(req: ScopedRequest, subHubId: string): boolean {
  const scope = req.scope;
  if (!scope || scope.isMaster) return true;
  return scope.subHubIds.includes(String(subHubId));
}

async function getCtx(subHubId: string, res: any, req?: ScopedRequest) {
  if (req && !userCanAccessSubHub(req, subHubId)) {
    res.status(403).json({ error: "Forbidden", message: "You do not have access to this sub hub" });
    return null;
  }
  const sub = await SubHub.findById(subHubId);
  if (!sub) { res.status(404).json({ error: "NotFound", message: "Sub hub not found" }); return null; }
  if (!sub.dbName) { res.status(400).json({ error: "NoDB", message: "Sub hub has no database linked" }); return null; }
  const conn = await getSubHubDbConnection(sub.dbName);
  return { sub, conn };
}

// ─── BATCH HELPERS ────────────────────────────────────────────────────────────
type Batch = {
  _id?: any;
  batchNumber?: string;
  quantity: number;
  parts?: Array<{ name: string; price: number }>;
  price?: number | null;
  rawWeight?: number | null;
  cleanedWeight?: number | null;
  yieldPercentage?: number | null;
  shelfLifeCategory?: "A1" | "A2" | null;
  shelfLifeDays?: number | null;
  receivedDate?: Date | null;
  expiryDate?: Date | null;
  notes?: string;
  createdAt?: Date;
};

function isSurmaiProduct(product: any): boolean {
  const normalizedName = String(product?.name ?? "").trim().toLowerCase();
  return product?.demoKey === "big-fish-parts"
    || product?.isDemoBigFishSelector === true
    || normalizedName === "surmai"
    || normalizedName === "big fish"
    || normalizedName === "big fish (demo)";
}

function toDate(v: any): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

const SHELF_LIFE_DAYS: Record<"A1" | "A2", number> = { A1: 5, A2: 3 };

function shelfLifeExpiry(receivedDate: Date, days: number, preferredExpiry?: any): Date {
  const stockDateParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(receivedDate).reduce<Record<string, string>>((parts, part) => {
    if (part.type !== "literal") parts[part.type] = part.value;
    return parts;
  }, {});
  const stockDay = `${stockDateParts.year}-${stockDateParts.month}-${stockDateParts.day}`;
  const expiryDay = new Date(`${stockDay}T00:00:00.000Z`);
  expiryDay.setUTCDate(expiryDay.getUTCDate() + days);
  const datePart = expiryDay.toISOString().slice(0, 10);
  const preferred = toDate(preferredExpiry);
  const timePart = preferred
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(preferred)
    : "19:00";
  return new Date(`${datePart}T${timePart}:00+05:30`);
}

function normalizeBatch(b: any): Batch {
  const received = toDate(b?.receivedDate) ?? new Date();
  const category = b?.shelfLifeCategory === "A1" || b?.shelfLifeCategory === "A2"
    ? b.shelfLifeCategory as "A1" | "A2"
    : null;
  const shelf = category
    ? SHELF_LIFE_DAYS[category]
    : b?.shelfLifeDays != null && b.shelfLifeDays !== "" ? Number(b.shelfLifeDays) : null;
  let expiry = toDate(b?.expiryDate);
  if (category && shelf != null) {
    expiry = shelfLifeExpiry(received, shelf, b?.expiryDate);
  } else if (!expiry && shelf != null && Number.isFinite(shelf)) {
    expiry = new Date(received.getTime() + shelf * 24 * 60 * 60 * 1000);
  }
  return {
    _id: b?._id ?? new mongoose.Types.ObjectId(),
    batchNumber: b?.batchNumber ? String(b.batchNumber).trim() : "",
    quantity: Math.max(0, Number(b?.quantity) || 0),
    parts: Array.isArray(b?.parts)
      ? b.parts
        .map((part: any) => ({ name: String(part?.name ?? "").trim().slice(0, 60), price: Number(part?.price) }))
        .filter((part: any) => part.name && Number.isFinite(part.price) && part.price > 0)
      : [],
    price: b?.price != null && Number.isFinite(Number(b.price)) ? Number(b.price) : null,
    rawWeight: b?.rawWeight != null && Number.isFinite(Number(b.rawWeight)) ? Number(b.rawWeight) : null,
    cleanedWeight: b?.cleanedWeight != null && Number.isFinite(Number(b.cleanedWeight)) ? Number(b.cleanedWeight) : null,
    yieldPercentage: b?.yieldPercentage != null && Number.isFinite(Number(b.yieldPercentage)) ? Number(b.yieldPercentage) : null,
    shelfLifeCategory: category,
    shelfLifeDays: shelf != null && Number.isFinite(shelf) ? shelf : null,
    receivedDate: received,
    expiryDate: expiry,
    notes: b?.notes ? String(b.notes).trim() : "",
    createdAt: b?.createdAt ? new Date(b.createdAt) : new Date(),
  };
}

function batchesTotal(batches: Batch[] | undefined | null): number {
  if (!Array.isArray(batches)) return 0;
  return batches.reduce((s, b) => s + (Number(b?.quantity) || 0), 0);
}

function activeBatchesTotal(batches: Batch[] | undefined | null, nowMs = Date.now()): number {
  if (!Array.isArray(batches)) return 0;
  return batchesTotal(batches.filter((batch) => {
    const expiry = batch?.expiryDate ? new Date(batch.expiryDate).getTime() : null;
    return expiry == null || !Number.isFinite(expiry) || expiry >= nowMs;
  }));
}

function reduceBatchQuantity(batch: Batch, newQuantity: number) {
  // A batch has one cleaned-weight balance. Part cards affect only the sale
  // label and rate; never split or scale stock into per-part quantities.
  batch.quantity = Math.max(0, newQuantity);
}

function sortBatchesFIFO(batches: Batch[]): Batch[] {
  return [...batches].sort((a, b) => {
    const ac = new Date(a.receivedDate ?? a.createdAt ?? 0).getTime();
    const bc = new Date(b.receivedDate ?? b.createdAt ?? 0).getTime();
    return ac - bc;
  });
}

/**
 * Consume `qty` units from batches FIFO (oldest received first),
 * skipping any batches that have already expired.
 * Expired batches are preserved unchanged in the returned list so
 * admins can still see and remove them manually.
 * If non-expired batches are insufficient, `remaining` will be > 0.
 */
function consumeBatches(batches: Batch[], qty: number, now: Date = new Date()): { batches: Batch[]; remaining: number } {
  const nowMs = now.getTime();

  // Split into expired (untouched) and active (eligible for deduction)
  const expired = batches.filter((b) => b.expiryDate && new Date(b.expiryDate).getTime() < nowMs);
  const active  = batches.filter((b) => !b.expiryDate || new Date(b.expiryDate).getTime() >= nowMs);

  let remaining = qty;
  const sorted = sortBatchesFIFO(active);
  for (const b of sorted) {
    if (remaining <= 0) break;
    const take = Math.min(b.quantity, remaining);
    reduceBatchQuantity(b, b.quantity - take);
    remaining -= take;
  }

  // Keep ALL batches — including emptied ones (quantity=0) so they appear in
  // the "Completed Batches" tab in the admin UI.  Expired batches are always kept.
  const result = [...expired, ...sorted];
  return { batches: result, remaining };
}

type BigFishPartName = string;

function isBigFishPartName(value: unknown): value is BigFishPartName {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 60;
}

/**
 * Sync a product document so `quantity` matches the sum of its batches,
 * keeps batches normalized and persisted.
 */
async function persistBatches(
  productsCol: any,
  productId: any,
  batches: Batch[],
  extra: Record<string, any> = {},
  combosCol?: any,
) {
  const normalized = batches.map((b) => normalizeBatch(b));
  // quantity = only non-expired stock (expired batches are kept for admin visibility but not available for sale)
  const nowMs = Date.now();
  const total = batchesTotal(normalized.filter((b) => !b.expiryDate || new Date(b.expiryDate).getTime() >= nowMs));
  const result = await productsCol.updateOne(
    { _id: productId },
    { $set: { batches: normalized, quantity: total, updatedAt: new Date(), ...extra } }
  );
  if (result.matchedCount === 0) {
    logger.warn({ productId: String(productId), total }, "persistBatches: updateOne matched 0 documents — product not found by _id");
  } else if (result.modifiedCount === 0) {
    logger.warn({ productId: String(productId), total }, "persistBatches: updateOne matched but modified 0 documents — data unchanged");
  } else {
    logger.info({ productId: String(productId), newTotal: total, batchCount: normalized.length }, "persistBatches: stock updated successfully");
  }

  // Sync combo isActive based on whether this product's stock is available.
  // productId may be stored as a string or ObjectId inside combo.includes — match both.
  if (combosCol) {
    const pidStr = String(productId);
    const pidOid = toId(pidStr);
    const pidFilter = pidOid
      ? { "includes.productId": { $in: [pidStr, pidOid] } }
      : { "includes.productId": pidStr };

    if (total === 0) {
      // Stock is 0 (all batches consumed or expired) → deactivate every combo containing this product.
      const deactivated = await combosCol.updateMany(
        { ...pidFilter, isActive: true },
        { $set: { isActive: false, updatedAt: new Date() } },
      );
      if (deactivated.modifiedCount > 0) {
        logger.info(
          { productId: pidStr, combosDeactivated: deactivated.modifiedCount },
          "persistBatches: stock reached 0 — deactivated combos containing this product",
        );
      }
    } else if (total > 0) {
      // Product now has available stock — re-activate any inactive combo that includes
      // this product, but only when ALL of its other constituent products also have stock.
      const inactiveCombos = await combosCol.find(
        { ...pidFilter, isActive: false },
      ).toArray();

      const toReactivate: any[] = [];
      for (const combo of inactiveCombos) {
        const includes: any[] = Array.isArray(combo.includes) ? combo.includes : [];
        let allHaveStock = true;
        for (const inc of includes) {
          if (String(inc.productId) === pidStr) continue; // already confirmed > 0
          const other = await productsCol.findOne({ _id: toId(String(inc.productId)) }, { projection: { quantity: 1 } });
          if (!other || (Number(other.quantity) || 0) <= 0) { allHaveStock = false; break; }
        }
        if (allHaveStock) toReactivate.push(combo._id);
      }

      if (toReactivate.length > 0) {
        await combosCol.updateMany(
          { _id: { $in: toReactivate } },
          { $set: { isActive: true, updatedAt: new Date() } },
        );
        logger.info(
          { productId: pidStr, combosReactivated: toReactivate.length },
          "persistBatches: product stock restored — reactivated combos containing this product",
        );
      }
    }
  }

  return { batches: normalized, quantity: total };
}

// ─── ANALYTICS SUMMARY (across sub-hubs in the user's scope) ─────────────────
router.get("/analytics/summary", async (req: ScopedRequest, res) => {
  try {
    const scope = req.scope;
    const subFilter: any = {};
    if (scope && !scope.isMaster) {
      const ids = scope.subHubIds.map((id) => {
        try { return new mongoose.Types.ObjectId(id); } catch { return null; }
      }).filter(Boolean) as mongoose.Types.ObjectId[];
      if (ids.length === 0) {
        res.json({
          overview: {
            totalSubHubs: 0, trackedSubHubs: 0, totalProducts: 0, activeProducts: 0,
            outOfStockCount: 0, lowStockCount: 0, expiringSoonCount: 0, expiredCount: 0,
            totalStockValue: 0, totalQuantity: 0, categoryCount: 0,
            movementsTotal: 0, movements30d: 0, adjustmentsTotal: 0, adjustments30d: 0,
          },
          lowStock: [], expiringBatches: [], recentMovements: [], subHubBreakdown: [],
        });
        return;
      }
      subFilter._id = { $in: ids };
    }
    const subs = await SubHub.find(subFilter).lean();
    let totalProducts = 0;
    let activeProducts = 0;
    let outOfStockCount = 0;
    let lowStockCount = 0;
    let expiringSoonCount = 0;
    let expiredCount = 0;
    let totalStockValue = 0;
    let totalQuantity = 0;
    let movements30d = 0;
    let movementsTotal = 0;
    let adjustments30d = 0;
    let adjustmentsTotal = 0;
    let categories = new Set<string>();

    type LowItem = { id: string; name: string; quantity: number; unit: string; category: string; subHubName: string; subHubId: string };
    type ExpiringItem = { id: string; name: string; quantity: number; unit: string; expiryDate: string; subHubName: string; subHubId: string; daysLeft: number };
    type SubSummary = { id: string; name: string; products: number; outOfStock: number; lowStock: number; stockValue: number };
    type RecentMove = any;
    const lowItems: LowItem[] = [];
    const expiringItems: ExpiringItem[] = [];
    const subSummaries: SubSummary[] = [];
    const recent: RecentMove[] = [];

    const now = new Date();
    const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const soonCutoff = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    for (const sub of subs) {
      if (!sub.dbName) continue;
      const conn = await getSubHubDbConnection(sub.dbName);
      const productsCol = conn.db.collection("products");
      const movementsCol = conn.db.collection(MOVEMENTS_COLLECTION);
      const adjustmentsCol = conn.db.collection(ADJUSTMENTS_COLLECTION);

      const products = await productsCol.find({}).toArray();
      let subStockValue = 0;
      let subOut = 0;
      let subLow = 0;
      for (const p of products) {
        const batches: Batch[] = Array.isArray(p.batches) ? p.batches : [];
        const qty = batches.length > 0 ? activeBatchesTotal(batches, now.getTime()) : (Number(p.quantity) || 0);
        const price = Number(p.price) || 0;
        totalProducts += 1;
        totalQuantity += qty;
        totalStockValue += qty * price;
        subStockValue += qty * price;
        if ((p.status ?? "available") === "available") activeProducts += 1;
        if (p.category) categories.add(String(p.category));
        if (qty <= 0) { outOfStockCount += 1; subOut += 1; }
        else if (qty < 5) {
          lowStockCount += 1;
          subLow += 1;
          lowItems.push({
            id: String(p._id),
            name: p.name ?? "",
            quantity: qty,
            unit: p.unit ?? "",
            category: p.category ?? "",
            subHubName: sub.name ?? "",
            subHubId: String(sub._id),
          });
        }
        for (const b of batches) {
          if (!b.expiryDate || (Number(b.quantity) || 0) <= 0) continue;
          const exp = new Date(b.expiryDate);
          if (isNaN(exp.getTime())) continue;
          const daysLeft = Math.ceil((exp.getTime() - now.getTime()) / (24 * 60 * 60 * 1000));
          if (exp.getTime() < now.getTime()) {
            expiredCount += 1;
            expiringItems.push({
              id: String(p._id), name: p.name ?? "", quantity: Number(b.quantity) || 0, unit: p.unit ?? "",
              expiryDate: exp.toISOString(), subHubName: sub.name ?? "", subHubId: String(sub._id), daysLeft,
            });
          } else if (exp.getTime() <= soonCutoff.getTime()) {
            expiringSoonCount += 1;
            expiringItems.push({
              id: String(p._id), name: p.name ?? "", quantity: Number(b.quantity) || 0, unit: p.unit ?? "",
              expiryDate: exp.toISOString(), subHubName: sub.name ?? "", subHubId: String(sub._id), daysLeft,
            });
          }
        }
      }
      subSummaries.push({
        id: String(sub._id),
        name: sub.name ?? "",
        products: products.length,
        outOfStock: subOut,
        lowStock: subLow,
        stockValue: subStockValue,
      });

      const [moveTotal, moveRecent, adjTotal, adjRecent, recentDocs] = await Promise.all([
        movementsCol.countDocuments({}),
        movementsCol.countDocuments({ createdAt: { $gte: since30 } }),
        adjustmentsCol.countDocuments({}),
        adjustmentsCol.countDocuments({ createdAt: { $gte: since30 } }),
        movementsCol.find({}).sort({ createdAt: -1 }).limit(8).toArray(),
      ]);
      movementsTotal += moveTotal;
      movements30d += moveRecent;
      adjustmentsTotal += adjTotal;
      adjustments30d += adjRecent;
      for (const m of recentDocs) {
        recent.push({ ...m, subHubName: sub.name ?? "", subHubId: String(sub._id) });
      }
    }

    lowItems.sort((a, b) => a.quantity - b.quantity);
    expiringItems.sort((a, b) => a.daysLeft - b.daysLeft);
    recent.sort((a, b) => +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0));
    subSummaries.sort((a, b) => b.stockValue - a.stockValue);

    res.json({
      overview: {
        totalSubHubs: subs.length,
        trackedSubHubs: subs.filter((s) => s.dbName).length,
        totalProducts,
        activeProducts,
        outOfStockCount,
        lowStockCount,
        expiringSoonCount,
        expiredCount,
        totalStockValue,
        totalQuantity,
        categoryCount: categories.size,
        movementsTotal,
        movements30d,
        adjustmentsTotal,
        adjustments30d,
      },
      lowStock: lowItems.slice(0, 10),
      expiringBatches: expiringItems.slice(0, 12),
      recentMovements: recent.slice(0, 10),
      subHubBreakdown: subSummaries.slice(0, 8),
    });
  } catch (err) {
    res.status(500).json({ error: "InternalError", message: "Failed to fetch inventory analytics" });
  }
});

// ─── PRODUCT LIST (for selected sub-hub) ──────────────────────────────────────
router.get("/products", async (req, res) => {
  try {
    const subHubId = String(req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const search = String(req.query.search || "");
    const query: any = search ? { name: { $regex: search, $options: "i" } } : {};
    const products = await ctx.conn.db.collection("products").find(query).sort({ category: 1, name: 1 }).toArray();
    res.json({
      products: products.map((p: any) => {
        const batches: Batch[] = Array.isArray(p.batches) ? p.batches : [];
        const qty = batches.length > 0 ? activeBatchesTotal(batches) : (Number(p.quantity) || 0);
        return {
          id: String(p._id),
          name: p.name,
          shortCode: p.shortCode ?? "",
          category: p.category ?? "",
          subCategory: p.subCategory ?? "",
          unit: p.unit ?? "",
          price: Number(p.price) || 0,
          quantity: qty,
          status: p.status ?? "available",
          imageUrl: p.imageUrl ?? "",
           demoParts: p.demoKey === "big-fish-parts" && Array.isArray(p.demoParts) ? p.demoParts : null,
          batches: sortBatchesFIFO(batches).map((b) => ({
            id: String(b._id ?? ""),
            batchNumber: b.batchNumber ?? "",
            quantity: Number(b.quantity) || 0,
           parts: b.parts ?? [],
            price: b.price ?? null,
            rawWeight: b.rawWeight ?? null,
            cleanedWeight: b.cleanedWeight ?? null,
            yieldPercentage: b.yieldPercentage ?? null,
            shelfLifeCategory: b.shelfLifeCategory ?? null,
            shelfLifeDays: b.shelfLifeDays ?? null,
            receivedDate: b.receivedDate ? new Date(b.receivedDate).toISOString() : null,
            expiryDate: b.expiryDate ? new Date(b.expiryDate).toISOString() : null,
            notes: b.notes ?? "",
            createdAt: b.createdAt ? new Date(b.createdAt).toISOString() : null,
          })),
        };
      }),
      total: products.length,
      subHub: { id: String(ctx.sub._id), name: ctx.sub.name, dbName: ctx.sub.dbName },
    });
  } catch (err) {
    req.log.error({ err }, "Failed to list inventory products");
    res.status(500).json({ error: "InternalError", message: "Failed to fetch products" });
  }
});

// ─── MOVEMENT HISTORY ─────────────────────────────────────────────────────────
router.get("/movements", async (req, res) => {
  try {
    const subHubId = String(req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const productId = String(req.query.productId || "");
    const orderId = String(req.query.orderId || "");
    const type = String(req.query.type || "");
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 100));
    const filter: any = {};
    if (productId) filter.productId = productId;
    if (orderId) filter.orderId = orderId;
    if (type) filter.type = type;
    const rows = await ctx.conn.db
      .collection(MOVEMENTS_COLLECTION)
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    // Enrich order-linked movements with customer name from the orders collection
    const orderIds = [...new Set(
      rows
        .filter((r: any) => r.orderId)
        .map((r: any) => {
          try { return new mongoose.Types.ObjectId(r.orderId); } catch { return null; }
        })
        .filter((id): id is mongoose.Types.ObjectId => id !== null)
    )];
    let customerMap: Map<string, string> = new Map();
    if (orderIds.length > 0) {
      try {
        const ordersConn = await getSubHubDbConnection("orders");
        const orderDocs = await ordersConn.db
          .collection("orders")
          .find({ _id: { $in: orderIds } }, { projection: { _id: 1, customerName: 1, orderId: 1 } })
          .toArray();
        for (const o of orderDocs) {
          customerMap.set(String(o._id), JSON.stringify({ customerName: o.customerName ?? "", invoiceId: o.orderId ?? "" }));
        }
      } catch (e) {
        logger.warn({ err: e }, "movements: failed to enrich customer names — returning without");
      }
    }

    const enriched = rows.map((r: any) => {
      const batchNumbers = [...new Set(
        [r.batchNumbers, r.batchNumber]
          .flatMap((value: any) => Array.isArray(value) ? value : [value])
          .filter((value: any) => typeof value === "string" && value.trim())
          .map((value: string) => value.trim())
      )].join(", ");
      const movement = batchNumbers ? { ...r, batchNumbers } : r;
      if (!r.orderId) return movement;
      const raw = customerMap.get(String(r.orderId));
      if (!raw) return movement;
      try {
        const { customerName, invoiceId } = JSON.parse(raw);
        return { ...movement, customerName: customerName || undefined, invoiceId: invoiceId || undefined };
      } catch {
        return { ...movement, customerName: raw || undefined };
      }
    });

    res.json({ movements: enriched, total: enriched.length });
  } catch (err) {
    req.log.error({ err }, "Failed to list inventory movements");
    res.status(500).json({ error: "InternalError", message: "Failed to fetch movements" });
  }
});

// ─── ADJUSTMENTS ──────────────────────────────────────────────────────────────
router.get("/adjustments", async (req, res) => {
  try {
    const subHubId = String(req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const rows = await ctx.conn.db
      .collection(ADJUSTMENTS_COLLECTION)
      .find({})
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    res.json({ adjustments: rows, total: rows.length });
  } catch (err) {
    req.log.error({ err }, "Failed to list inventory adjustments");
    res.status(500).json({ error: "InternalError", message: "Failed to fetch adjustments" });
  }
});

router.post("/adjustments", async (req, res) => {
  try {
    const { subHubId, superHubId, date, reason, notes, items } = req.body ?? {};
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: "ValidationError", message: "At least one item is required" }); return;
    }
    if (!reason || !String(reason).trim()) {
      res.status(400).json({ error: "ValidationError", message: "Reason is required" }); return;
    }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;

    const superHub = superHubId ? await SuperHub.findById(superHubId) : null;
    const products = ctx.conn.db.collection("products");
    const movements = ctx.conn.db.collection(MOVEMENTS_COLLECTION);

    const adjustmentItems: any[] = [];
    const movementDocs: any[] = [];
    const now = new Date();

    for (const it of items) {
      const pid = toId(String(it.productId || ""));
      if (!pid) continue;
      const existing = await products.findOne({ _id: pid });
      if (!existing) continue;

      const isBigFish = isSurmaiProduct(existing);
      const currentBatches: Batch[] = Array.isArray(existing.batches) ? existing.batches.map((b: any) => normalizeBatch(b)) : [];
      const before = batchesTotal(currentBatches) || (Number(existing.quantity) || 0);

      const mode = String(it.mode || (it.addQuantity != null ? "add" : it.removeQuantity != null ? "remove" : "set"));
      let sharedPricePerKg: number | undefined;

      let newBatches = [...currentBatches];
      let delta = 0;
      let appliedBatch: Batch | null = null;

      if (mode === "add") {
        const addQty = Math.max(0, Number(it.addQuantity) || 0);
        if (addQty <= 0) continue;
        if (it.shelfLifeCategory !== "A1" && it.shelfLifeCategory !== "A2") {
          res.status(400).json({
            error: "ValidationError",
            message: `Choose shelf-life category A1 (5 days) or A2 (3 days) for ${existing.name}.`,
          });
          return;
        }
        if (isBigFish) {
          const cleanedWeight = Number(it.cleanedWeight);
          sharedPricePerKg = Number(it.price ?? existing.price);
          if (!Number.isFinite(cleanedWeight) || cleanedWeight <= 0 || Math.abs(addQty - cleanedWeight) > 0.01) {
            res.status(400).json({
              error: "ValidationError",
              message: "Surmai batch quantity must match its total cleaned weight.",
            });
            return;
          }
          if (!Number.isFinite(sharedPricePerKg) || sharedPricePerKg <= 0) {
            res.status(400).json({
              error: "ValidationError",
              message: "Enter one positive selling price per kg for Surmai.",
            });
            return;
          }
        }
        const batch = normalizeBatch({
          batchNumber: it.batchNumber,
          quantity: addQty,
          price: isBigFish ? sharedPricePerKg : it.price,
          rawWeight: it.rawWeight,
          cleanedWeight: it.cleanedWeight,
          yieldPercentage: it.yieldPercentage,
          shelfLifeCategory: it.shelfLifeCategory,
          shelfLifeDays: it.shelfLifeCategory === "A1" || it.shelfLifeCategory === "A2"
            ? SHELF_LIFE_DAYS[it.shelfLifeCategory as "A1" | "A2"]
            : undefined,
          expiryDate: it.expiryDate,
          receivedDate: it.receivedDate ?? date ?? now,
          notes: it.notes,
          parts: it.parts,
          createdAt: now,
        });
        // Part pricing is the current POS price list for this product, even when
        // FIFO later consumes stock from an older physical batch.
        const hasNewPrice = batch.price != null && Number.isFinite(batch.price) && batch.price > 0;
        const hasNewParts = Boolean(batch.parts?.length);
        if (hasNewPrice || hasNewParts) {
          const nowMs = now.getTime();
          newBatches = currentBatches.map((existingBatch) => {
            const expiresAt = existingBatch.expiryDate ? new Date(existingBatch.expiryDate).getTime() : null;
            const isActive = expiresAt == null || !Number.isFinite(expiresAt) || expiresAt >= nowMs;
            if (!isActive) return existingBatch;
            return {
              ...existingBatch,
              ...(hasNewPrice ? { price: batch.price } : {}),
              ...(hasNewParts ? { parts: batch.parts!.map((part) => ({ ...part })) } : {}),
            };
          });
        }
        newBatches.push(batch);
        delta = addQty;
        appliedBatch = batch;
      } else if (mode === "add_existing") {
        const addQty = Math.max(0, Number(it.addQuantity) || 0);
        if (addQty <= 0) continue;
        if (!it.batchId) continue;
        const targetIdx = currentBatches.findIndex((b) => String(b._id) === String(it.batchId));
        if (targetIdx < 0) continue;
        newBatches = currentBatches.map((b, i) => {
          if (i !== targetIdx) return b;
          const target = { ...b };
          reduceBatchQuantity(target, target.quantity + addQty);
          return target;
        });
        delta = addQty;
        appliedBatch = newBatches[targetIdx];
      } else if (mode === "remove") {
        const rmQty = Math.max(0, Number(it.removeQuantity) || 0);
        if (rmQty <= 0) continue;

        const reducibleQuantity = currentBatches.length > 0
          ? currentBatches.reduce((total, batch) => {
              const expiresAt = batch.expiryDate ? new Date(batch.expiryDate).getTime() : null;
              if (expiresAt != null && expiresAt < now.getTime()) return total;
              return total + Math.max(0, Number(batch.quantity) || 0);
            }, 0)
          : Math.max(0, Number(existing.quantity) || 0);
        if (rmQty > reducibleQuantity + 1e-9) {
          const unit = String(existing.unit || "units");
          const available = reducibleQuantity.toLocaleString("en-IN", { maximumFractionDigits: 3 });
          res.status(400).json({
            error: "ValidationError",
            message: `Cannot reduce more than the available stock (${available} ${unit}). Check the quantity and unit.`,
          });
          return;
        }

        // If a specific batchId is provided, reduce from that batch first then FIFO for remainder
        if (it.batchId) {
          const targetIdx = currentBatches.findIndex((b) => String(b._id) === String(it.batchId));
          if (targetIdx >= 0) {
            appliedBatch = currentBatches[targetIdx]; // capture before modification
            const working = currentBatches.map((b) => ({ ...b }));
            const target = working[targetIdx];
            const take = Math.min(target.quantity, rmQty);
            reduceBatchQuantity(target, target.quantity - take);
            const remaining = rmQty - take;
            if (remaining > 0) {
              // FIFO consume from the rest
              const others = working.filter((_, i) => i !== targetIdx);
              const consumed = consumeBatches(others, remaining);
              newBatches = [working[targetIdx], ...consumed.batches];
              delta = -(rmQty - consumed.remaining);
            } else {
              newBatches = working;
              delta = -take;
            }
          } else {
            // batchId not found — fall back to FIFO
            const consumed = consumeBatches(currentBatches, rmQty);
            newBatches = consumed.batches;
            delta = -(rmQty - consumed.remaining);
            // Capture first FIFO batch for movement tracking
            if (!appliedBatch && currentBatches.length > 0) appliedBatch = currentBatches[0];
          }
        } else {
          const consumed = consumeBatches(currentBatches, rmQty);
          newBatches = consumed.batches;
          delta = -(rmQty - consumed.remaining);
          // Capture first FIFO batch for movement tracking
          if (!appliedBatch && currentBatches.length > 0) appliedBatch = currentBatches[0];
        }
        if (delta === 0) continue;
      } else {
        // legacy "set" mode (no batch info) — keep behaviour for backward compat
        const newQty = Number(it.newQuantity);
        if (!Number.isFinite(newQty)) continue;
        delta = newQty - before;
        if (delta === 0 && !it.force) {
          adjustmentItems.push({
            productId: String(pid), productName: existing.name, unit: existing.unit ?? "",
            quantityBefore: before, newQuantity: newQty, quantityAdjusted: 0, mode: "set",
          });
          continue;
        }
        if (delta > 0) {
          // treat as new batch with optional shelf life
          const batch = normalizeBatch({
            quantity: delta,
            shelfLifeDays: it.shelfLifeDays,
            expiryDate: it.expiryDate,
            receivedDate: now,
            createdAt: now,
          });
          newBatches.push(batch);
          appliedBatch = batch;
        } else {
          const consumed = consumeBatches(currentBatches, -delta);
          newBatches = consumed.batches;
          if (consumed.remaining > 0 && currentBatches.length === 0) {
            // legacy product without batches: just set total directly
            newBatches = [];
          }
        }
      }

       const persisted = await persistBatches(
         products,
         pid,
         newBatches,
          mode === "add" && appliedBatch?.price != null ? { price: appliedBatch.price } : {},
         ctx.conn.db.collection("combos"),
       );

      adjustmentItems.push({
        productId: String(pid),
        productName: existing.name,
        unit: existing.unit ?? "",
        quantityBefore: before,
        newQuantity: persisted.quantity,
        quantityAdjusted: delta,
        mode,
        batch: appliedBatch ? {
          batchNumber: appliedBatch.batchNumber,
          quantity: appliedBatch.quantity,
           rawWeight: appliedBatch.rawWeight,
           cleanedWeight: appliedBatch.cleanedWeight,
           yieldPercentage: appliedBatch.yieldPercentage,
          shelfLifeDays: appliedBatch.shelfLifeDays,
          expiryDate: appliedBatch.expiryDate,
        } : undefined,
      });
      movementDocs.push({
        type: "adjustment",
        productId: String(pid),
        productName: existing.name,
        unit: existing.unit ?? "",
        change: delta,
        balance: persisted.quantity,
        reason: String(reason).trim(),
        notes: notes ? String(notes).trim() : "",
        batchNumber: appliedBatch?.batchNumber || undefined,
        batchObjectId: appliedBatch?._id ? String(appliedBatch._id) : undefined,
        rawWeight: appliedBatch?.rawWeight ?? undefined,
        cleanedWeight: appliedBatch?.cleanedWeight ?? undefined,
        yieldPercentage: appliedBatch?.yieldPercentage ?? undefined,
        expiryDate: appliedBatch?.expiryDate || undefined,
        receivedDate: appliedBatch?.receivedDate || undefined,
        createdAt: now,
      });
    }

    if (adjustmentItems.length === 0) {
      res.status(400).json({ error: "ValidationError", message: "No valid items to adjust" }); return;
    }

    if (movementDocs.length > 0) await movements.insertMany(movementDocs);

    const adjustmentDoc = {
      date: date ? new Date(date) : now,
      reason: String(reason).trim(),
      notes: notes ? String(notes).trim() : "",
      subHubId: String(ctx.sub._id),
      subHubName: ctx.sub.name,
      superHubId: superHub ? String(superHub._id) : "",
      superHubName: superHub?.name ?? "",
      items: adjustmentItems,
      createdAt: now,
    };
    const result = await ctx.conn.db.collection(ADJUSTMENTS_COLLECTION).insertOne(adjustmentDoc);
    res.status(201).json({ adjustment: { ...adjustmentDoc, _id: result.insertedId } });
  } catch (err) {
    req.log.error({ err }, "Failed to create inventory adjustment");
    res.status(500).json({ error: "InternalError", message: "Failed to save adjustment" });
  }
});

// ─── PER-PRODUCT BATCH ENDPOINTS ──────────────────────────────────────────────
router.get("/products/:productId/batches", async (req, res) => {
  try {
    const subHubId = String(req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const pid = toId(req.params.productId);
    if (!pid) { res.status(400).json({ error: "InvalidId", message: "Invalid product id" }); return; }
    const product = await ctx.conn.db.collection("products").findOne({ _id: pid });
    if (!product) { res.status(404).json({ error: "NotFound", message: "Product not found" }); return; }
    const batches: Batch[] = Array.isArray(product.batches) ? product.batches : [];
    res.json({
      productId: String(pid),
      name: product.name,
      unit: product.unit ?? "",
      quantity: batches.length > 0 ? activeBatchesTotal(batches) : (Number(product.quantity) || 0),
      batches: sortBatchesFIFO(batches),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch batches");
    res.status(500).json({ error: "InternalError", message: "Failed to fetch batches" });
  }
});

router.delete("/products/:productId/batches/:batchId", async (req, res) => {
  try {
    const subHubId = String(req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const pid = toId(req.params.productId);
    if (!pid) { res.status(400).json({ error: "InvalidId", message: "Invalid product id" }); return; }
    const product = await ctx.conn.db.collection("products").findOne({ _id: pid });
    if (!product) { res.status(404).json({ error: "NotFound", message: "Product not found" }); return; }
    const batches: Batch[] = Array.isArray(product.batches) ? product.batches.map((b: any) => normalizeBatch(b)) : [];
    const remaining = batches.filter((b) => String(b._id) !== String(req.params.batchId));
    const persisted = await persistBatches(ctx.conn.db.collection("products"), pid, remaining, {}, ctx.conn.db.collection("combos"));
    res.json({ productId: String(pid), quantity: persisted.quantity, batches: persisted.batches });
  } catch (err) {
    req.log.error({ err }, "Failed to delete batch");
    res.status(500).json({ error: "InternalError", message: "Failed to delete batch" });
  }
});

// PUT /api/inventory/products/:productId/batches — replace batches for a product
router.put("/products/:productId/batches", async (req, res) => {
  try {
    const subHubId = String(req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const pid = toId(req.params.productId);
    if (!pid) { res.status(400).json({ error: "InvalidId", message: "Invalid product id" }); return; }
    const product = await ctx.conn.db.collection("products").findOne({ _id: pid });
    if (!product) { res.status(404).json({ error: "NotFound", message: "Product not found" }); return; }
    const batches: Batch[] = Array.isArray(req.body.batches) ? req.body.batches : [];
    const persisted = await persistBatches(ctx.conn.db.collection("products"), pid, batches, {}, ctx.conn.db.collection("combos"));
    res.json({ productId: String(pid), quantity: persisted.quantity, batches: persisted.batches });
  } catch (err) {
    req.log.error({ err }, "Failed to update batches");
    res.status(500).json({ error: "InternalError", message: "Failed to update batches" });
  }
});

// POST /api/inventory/init-product-batches — one-time migration: add empty batch to products without any batch
router.post("/init-product-batches", async (req, res) => {
  try {
    const subHubId = String((req.body as any)?.subHubId || req.query.subHubId || "");
    if (!subHubId) { res.status(400).json({ error: "ValidationError", message: "subHubId is required" }); return; }
    const ctx = await getCtx(subHubId, res, req as ScopedRequest);
    if (!ctx) return;
    const productsCol = ctx.conn.db.collection("products");
    const allProducts = await productsCol.find({}).toArray();
    let initialized = 0;
    let skipped = 0;
    for (const p of allProducts) {
      const existingBatches: Batch[] = Array.isArray(p.batches) ? p.batches : [];
      if (existingBatches.length === 0) {
        const emptyBatch = normalizeBatch({ batchNumber: "BATCH-1", quantity: 0, receivedDate: new Date(), notes: "" });
        await persistBatches(productsCol, p._id, [emptyBatch]);
        initialized++;
      } else {
        skipped++;
      }
    }
    res.json({ message: `Done. Added initial batch to ${initialized} products; ${skipped} already had batches.`, initialized, skipped });
  } catch (err) {
    req.log.error({ err }, "Failed to init product batches");
    res.status(500).json({ error: "InternalError", message: "Failed to init batches" });
  }
});

// ─── ORDER SYNC HELPERS (used by orders.ts) ───────────────────────────────────
type OrderForSync = {
  _id: any;
  orderId?: string;
  subHubId?: string;
  subHubName?: string;
  status?: string;
  posWeightBuffer?: boolean;
  items?: Array<{ productId?: string; parentProductId?: string; partName?: BigFishPartName; name?: string; quantity?: number; unit?: string }>;
};

const ACTIVE_STATUSES = new Set(["pending", "confirmed", "out_for_delivery", "delivered", "takeaway"]);
const POS_WEIGHT_OVERAGE_LIMIT_KG = 1;
type OrderInventoryOptions = {
  allowFTW?: boolean;
};

export function isFTWOrder(order: { orderId?: unknown } | null | undefined): boolean {
  return /^#?FTW/i.test(String(order?.orderId ?? "").trim());
}

function orderShouldDeduct(order: OrderForSync, options: OrderInventoryOptions = {}) {
  if (!order || (!options.allowFTW && isFTWOrder(order)) || !order.subHubId) return false;
  const status = String(order.status ?? "").toLowerCase();
  return ACTIVE_STATUSES.has(status);
}

/** Expand raw order items so that any combo productId is replaced by its constituent products.
 * Quantities are aggregated per product so that two combos sharing a product get combined.
 * Each combo include may carry a `quantity` field specifying how many units of that product
 * are contained in one combo (defaults to 1). The final deduction is orderedQty × includeQty.
 *
 * Lookup strategy per item:
 *  1. If productId present → look up product by _id. Found? treat as normal product.
 *  2. If productId present but not a product → look up combo by _id. Found? expand its includes.
 *  3. If still not resolved (no productId, or ID lookup missed) → look up combo by name (case-insensitive).
 *  4. If name lookup finds a combo → expand its includes.
 *  5. If name lookup finds no combo → try to find a product by name and treat as direct product.
 */
async function expandOrderItems(
  productsCol: any,
  combosCol: any,
  rawItems: Array<{ productId?: string; parentProductId?: string; batchId?: string; partName?: BigFishPartName; name?: string; quantity?: number; unit?: string }>,
  forceFifoParts = false,
): Promise<Array<{ productId: string; parentProductId?: string; batchId?: string; partName?: BigFishPartName; name: string; quantity: number; unit: string }>> {
  const aggregated = new Map<string, { productId: string; parentProductId?: string; batchId?: string; partName?: BigFishPartName; name: string; quantity: number; unit: string }>();

  /** Helper: expand a resolved combo document into aggregated constituent products */
  async function expandCombo(combo: any, qty: number) {
    if (!combo || !Array.isArray(combo.includes) || combo.includes.length === 0) return false;
    logger.info({ comboId: String(combo._id), comboName: combo.name, includeCount: combo.includes.length }, "expandOrderItems: expanding combo into constituent products");
    for (const inc of combo.includes) {
      if (!inc.productId) continue;
      const incPid = toId(String(inc.productId));
      if (!incPid) continue;
      const incProduct = await productsCol.findOne({ _id: incPid }, { projection: { name: 1, unit: 1 } });
      if (!incProduct) {
        logger.warn({ comboId: String(combo._id), includeProductId: String(inc.productId) }, "expandOrderItems: included product not found in sub-hub products — skipping");
        continue;
      }
      const key = String(incPid);
      const entry = aggregated.get(key);
      const qtyPerCombo = Math.max(1, Number(inc.quantity) || 1);
      const totalDeduct = qty * qtyPerCombo;
      if (entry) entry.quantity += totalDeduct;
      else aggregated.set(key, { productId: key, name: incProduct.name ?? inc.label ?? "", quantity: totalDeduct, unit: incProduct.unit ?? "" });
    }
    return true;
  }

  // Log the raw item keys so we can see exactly what field names the customer app sends
  if (rawItems.length > 0) {
    logger.info(
      { sampleItem: rawItems[0], allKeys: Object.keys(rawItems[0] as any), totalItems: rawItems.length },
      "expandOrderItems: raw item sample"
    );
  }

  for (const it of rawItems) {
    const qty = Math.max(0, Number(it.quantity) || 0);
    if (qty <= 0) continue;

    let resolved = false;

    // Part labels remain on the order line for receipts and audit history;
    // Head, Body, and Tail all consume the same parent product stock.
    const requestedPart = isBigFishPartName(it.partName) ? it.partName.trim() : undefined;
    const requestedParentId = it.parentProductId ?? it.productId;
    if (requestedPart && requestedParentId) {
      const parentId = toId(String(requestedParentId));
      if (parentId) {
        const parent = await productsCol.findOne(
          { _id: parentId },
          { projection: { _id: 1, name: 1, unit: 1, demoKey: 1, isDemoBigFishSelector: 1, batches: 1 } },
        );
        // New part sales always use shared FIFO stock. Ignore any stale batchId
        // carried by an older POS client; retain it during restoration so older
        // already-saved orders can still be matched to their original movement.
        const effectiveBatchId = forceFifoParts ? undefined : it.batchId;
        const validPart = isSurmaiProduct(parent) || parent?.batches?.some((batch: any) =>
          batch.parts?.some((part: any) => String(part.name) === requestedPart)
        );
        if (!parent || !validPart) {
          throw new InsufficientStockError(parent?.name ?? it.name ?? "Configured part", 0, qty);
        }
        if (parent && validPart) {
          const key = `${String(parentId)}:${effectiveBatchId ?? ""}:${requestedPart}`;
          const entry = aggregated.get(key);
          if (entry) entry.quantity += qty;
          else aggregated.set(key, {
            productId: String(parentId),
            parentProductId: String(parentId),
            ...(effectiveBatchId ? { batchId: String(effectiveBatchId) } : {}),
            partName: requestedPart,
            name: it.name ?? `${parent.name ?? "Surmai"} - ${requestedPart}`,
            quantity: qty,
            unit: it.unit ?? parent.unit ?? "per kg",
          });
          resolved = true;
        }
      }
    }
    if (resolved) continue;

    // ── Path A: productId-based lookup (also accepts `id` field used by some customer apps) ──
    const rawId = (it as any).productId ?? (it as any).id ?? null;
    if (rawId) {
      const pid = toId(String(rawId));
      if (pid) {
        const isRealProduct = await productsCol.findOne({ _id: pid }, { projection: { _id: 1 } });
        if (isRealProduct) {
          const key = String(pid);
          const entry = aggregated.get(key);
          if (entry) entry.quantity += qty;
          else aggregated.set(key, { productId: key, name: it.name ?? "", quantity: qty, unit: it.unit ?? "" });
          resolved = true;
        } else {
          // Not a product — try combo by _id
          const comboById = await combosCol.findOne({ _id: pid });
          if (comboById) {
            resolved = await expandCombo(comboById, qty);
            if (!resolved) {
              logger.warn({ productId: String(pid), comboName: comboById.name }, "expandOrderItems: combo found by id but has no includes — skipping");
              resolved = true; // don't attempt name fallback for an explicitly matched combo
            }
          }
        }
      }
    }

    // ── Path B: name-based combo lookup (fallback when no productId or ID miss) ──
    if (!resolved && it.name) {
      const nameTrimmed = String(it.name).trim();
      const comboByName = await combosCol.findOne({ name: { $regex: `^${nameTrimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
      if (comboByName) {
        resolved = await expandCombo(comboByName, qty);
        if (!resolved) {
          logger.warn({ itemName: nameTrimmed, comboId: String(comboByName._id) }, "expandOrderItems: combo found by name but has no includes — skipping");
          resolved = true;
        }
      }
    }

    // ── Path C: name-based product lookup (last resort) ─────────────────────
    if (!resolved && it.name) {
      const nameTrimmed = String(it.name).trim();
      const productByName = await productsCol.findOne({ name: { $regex: `^${nameTrimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } });
      if (productByName) {
        const key = String(productByName._id);
        const entry = aggregated.get(key);
        if (entry) entry.quantity += qty;
        else aggregated.set(key, { productId: key, name: productByName.name ?? nameTrimmed, quantity: qty, unit: productByName.unit ?? it.unit ?? "" });
        resolved = true;
        logger.info({ itemName: nameTrimmed, productId: key }, "expandOrderItems: resolved item to product by name");
      }
    }

    if (!resolved) {
      logger.warn({ productId: it.productId, itemName: it.name }, "expandOrderItems: item could not be resolved to any product or combo — skipping");
    }
  }

  return Array.from(aggregated.values());
}

async function applyDelta(
  order: OrderForSync,
  direction: "deduct" | "restore",
  subReason?: string,
  options: OrderInventoryOptions = {},
): Promise<number> {
  if (!options.allowFTW && isFTWOrder(order)) {
    logger.info({ orderId: String(order._id), publicOrderId: order.orderId, direction }, "applyDelta: skipped FTW order — background/storefront flow owns inventory");
    return 0;
  }
  if (!order.subHubId) {
    logger.warn({ orderId: String(order._id) }, "applyDelta: skipped — no subHubId on order");
    return 0;
  }

  // Resolve sub-hub: first try by ObjectId (handles both string and BSON ObjectId),
  // then fall back to name match (handles customer-app orders that store the hub name instead of ID).
  let sub = await SubHub.findById(order.subHubId).catch(() => null);
  if (!sub) {
    const nameStr = String(order.subHubId).trim();
    sub = await SubHub.findOne({ name: { $regex: `^${nameStr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }).catch(() => null);
  }
  if (!sub) {
    logger.warn({ orderId: String(order._id), subHubId: order.subHubId }, "applyDelta: skipped — subHub not found by id or name");
    return 0;
  }
  if (!sub.dbName) {
    logger.warn({ orderId: String(order._id), subHubId: order.subHubId }, "applyDelta: skipped — subHub has no dbName");
    return 0;
  }
  const conn = await getSubHubDbConnection(sub.dbName);
  const products = conn.db.collection("products");
  const combos = conn.db.collection("combos");
  const movements = conn.db.collection(MOVEMENTS_COLLECTION);
  const now = new Date();
  const orderId = String(order._id);
  const orderRef = `#${orderId.slice(-6).toUpperCase()}`;

  // Expand combos into their constituent products before applying stock changes
  const items = await expandOrderItems(
    products,
    combos,
    Array.isArray(order.items) ? order.items : [],
    direction === "deduct",
  );
  if (items.length === 0) {
    logger.warn({ orderId, subHubId: order.subHubId, rawItemCount: (order.items ?? []).length }, "applyDelta: no items to process after expansion");
    return 0;
  }

  const itemKey = (item: { productId: string; partName?: BigFishPartName; batchId?: string }) =>
    `${item.productId}:${item.partName ? "" : item.batchId ?? ""}:${item.partName ?? ""}`;
  const deductionPlan = new Map<string, { quantity: number; requestedQuantity: number; overageKg: number }>();
  const restoreBatchDeductions = new Map<string, Array<{ batchObjectId: string; batchNumber?: string; quantity: number }>>();
  const restoreOrderAllocations = new Map<string, Array<{ batchObjectId: string; batchNumber?: string; quantity: number }>>();

  // ── Pre-flight stock check (deduct only) ────────────────────────────────────
  // This runs INSIDE withDeductionLock so only one request at a time reaches
  // this point. If two orders race for the last unit, the second request enters
  // the lock only after the first has already deducted — it then sees available=0
  // and throws InsufficientStockError before any mutation occurs.
  if (direction === "deduct") {
    if (subReason === "order_restored") {
      for (const it of items) {
        const movementFilter: any = {
          orderId,
          productId: String(it.productId),
          type: "order_restore",
          ...(it.batchId && !it.partName ? { batchObjectId: String(it.batchId) } : {}),
          ...(it.partName ? { partName: it.partName } : { partName: { $exists: false } }),
        };
        const [latestRestore] = await movements
          .find(movementFilter)
          .sort({ createdAt: -1, _id: -1 })
          .limit(1)
          .toArray();
        if (Array.isArray(latestRestore?.batchDeductions) && latestRestore.batchDeductions.length > 0) {
          restoreOrderAllocations.set(itemKey(it), latestRestore.batchDeductions);
        }
      }
    }

    const stockGroups = new Map<string, {
      productName: string;
      available: number;
      requestedQuantity: number;
      canUsePosBuffer: boolean;
      items: typeof items;
    }>();

    for (const it of items) {
      const pid = toId(it.productId);
      if (!pid || it.quantity <= 0) continue;
      const product = await products.findOne({ _id: pid });
      if (!product) continue; // missing product is a warning, not a stock block
      const currentBatches: Batch[] = Array.isArray(product.batches)
        ? product.batches.map((b: any) => normalizeBatch(b))
        : [];
      // Legacy fish part weights are ignored: every part draws from the same
      // active cleaned-weight batches on its parent product.
      const activeBatches = isSurmaiProduct(product) || it.partName || it.batchId
        ? currentBatches.filter((batch) => !batch.expiryDate || new Date(batch.expiryDate).getTime() >= now.getTime())
        : currentBatches;
      const selectedBatch = it.batchId
        ? activeBatches.find((batch) => String(batch._id) === String(it.batchId))
        : undefined;
      const available = it.batchId
        ? Math.max(0, Number(selectedBatch?.quantity) || 0)
        : currentBatches.length > 0
          ? batchesTotal(activeBatches)
        : Math.max(0, Number(product.quantity) || 0);
      const requestedQuantity = Math.max(0, Number(it.quantity) || 0);
      const isKgProduct = /kg/i.test(String(it.unit || product.unit || ""));
      const canUsePosBuffer = Boolean(order.posWeightBuffer) && isKgProduct && !it.partName;
      const groupKey = `${String(pid)}:${it.batchId ?? ""}`;
      const group = stockGroups.get(groupKey) ?? {
        productName: product.name ?? it.name ?? "Unknown product",
        available,
        requestedQuantity: 0,
        canUsePosBuffer,
        items: [] as typeof it[],
      };
      group.requestedQuantity += requestedQuantity;
      group.canUsePosBuffer = group.canUsePosBuffer && canUsePosBuffer;
      group.items.push(it);
      stockGroups.set(groupKey, group);
    }

    for (const [productId, group] of stockGroups) {
      const overageKg = Math.max(0, group.requestedQuantity - group.available);
      if (overageKg > 0 && (
        !group.canUsePosBuffer ||
        group.available <= 0 ||
        overageKg > POS_WEIGHT_OVERAGE_LIMIT_KG + 1e-9
      )) {
        logger.warn(
          { orderId, productId, productName: group.productName, available: group.available, requested: group.requestedQuantity },
          "applyDelta: pre-flight stock check FAILED — insufficient stock, rejecting order"
        );
        throw new InsufficientStockError(
          group.productName,
          group.available,
          group.requestedQuantity,
        );
      }

      // Allocate the actual on-hand stock across all cart lines for this SKU.
      // This prevents Head, Body, and Tail from each consuming the full shared
      // stock independently while keeping their separate order-line labels.
      let remainingAvailable = group.available;
      for (const it of group.items) {
        const requestedQuantity = Math.max(0, Number(it.quantity) || 0);
        const quantity = Math.min(requestedQuantity, remainingAvailable);
        remainingAvailable = Math.max(0, remainingAvailable - quantity);
        deductionPlan.set(itemKey(it), {
          quantity,
          requestedQuantity,
          overageKg: Math.max(0, requestedQuantity - quantity),
        });
      }
    }

    // Re-activating a deleted order must consume the same physical lots that
    // were returned when it was deleted. Fail instead of silently shifting
    // the sale to a different batch if the original lot has since changed.
    for (const it of items) {
      const allocations = restoreOrderAllocations.get(itemKey(it));
      if (!allocations?.length) continue; // Legacy movements without allocations retain FIFO behavior.
      const pid = toId(it.productId);
      const product = pid ? await products.findOne({ _id: pid }, { projection: { name: 1, batches: 1 } }) : null;
      const batches: Batch[] = Array.isArray(product?.batches)
        ? product.batches.map((batch: any) => normalizeBatch(batch))
        : [];
      for (const allocation of allocations) {
        const batch = batches.find((candidate) =>
          (allocation.batchObjectId && String(candidate._id) === String(allocation.batchObjectId)) ||
          (allocation.batchNumber && candidate.batchNumber === allocation.batchNumber)
        );
        if (!batch
          || batch.quantity + 1e-9 < allocation.quantity
          || (batch.expiryDate && new Date(batch.expiryDate).getTime() < now.getTime())) {
          throw new InsufficientStockError(
            product?.name ?? it.name ?? "Product",
            Number(batch?.quantity) || 0,
            allocation.quantity,
          );
        }
      }
    }

    logger.info({ orderId, itemCount: items.length }, "applyDelta: pre-flight stock check passed — all items have sufficient stock");
  } else {
    // A POS order's billed weight can be higher than the stock quantity that was
    // actually deducted. Restore only the amount recorded as deducted in the
    // latest movement, so cancelling/editing the order cannot add the overage
    // back into inventory.
    for (const it of items) {
      const movementFilter: any = {
        orderId,
        productId: String(it.productId),
        type: { $in: ["order_deduct", "order_restore"] },
        ...(it.batchId && !it.partName ? { batchObjectId: String(it.batchId) } : {}),
        ...(it.partName ? { partName: it.partName } : { partName: { $exists: false } }),
      };
      const [latestMovement] = await movements
        .find(movementFilter)
        .sort({ createdAt: -1, _id: -1 })
        .limit(1)
        .toArray();
      if (Array.isArray(latestMovement?.batchDeductions)) {
        restoreBatchDeductions.set(itemKey(it), latestMovement.batchDeductions);
      } else if (latestMovement?.batchObjectId && latestMovement?.type === "order_deduct") {
        restoreBatchDeductions.set(itemKey(it), [{
          batchObjectId: String(latestMovement.batchObjectId),
          batchNumber: latestMovement.batchNumber ?? latestMovement.batchNumbers,
          quantity: Math.abs(Number(latestMovement.change) || 0),
        }]);
      }
      if (latestMovement?.type === "order_deduct") {
        it.quantity = Math.min(
          Math.max(0, Number(it.quantity) || 0),
          Math.abs(Number(latestMovement.change) || 0),
        );
      } else if (latestMovement?.type === "order_restore") {
        it.quantity = 0;
      }
    }
  }

  if (direction === "restore") {
    for (const it of items) {
      if (it.quantity <= 0) continue;
      const pid = toId(it.productId);
      if (!pid) continue;
      const product = await products.findOne({ _id: pid }, { projection: { batches: 1, name: 1 } });
      if (!product) continue;
      const batches: Batch[] = Array.isArray(product.batches)
        ? product.batches.map((b: any) => normalizeBatch(b))
        : [];
      if (batches.length === 0) continue; // Legacy product-level stock has no batch allocation.

      const allocations = restoreBatchDeductions.get(itemKey(it)) ?? [];
      const allAllocationsMatch = allocations.length > 0 && allocations.every((allocation) =>
        batches.some((batch) =>
          (allocation.batchObjectId && String(batch._id) === String(allocation.batchObjectId)) ||
          (allocation.batchNumber && batch.batchNumber === allocation.batchNumber)
        )
      );
      const exactItemBatchExists = Boolean(it.batchId && batches.some((batch) => String(batch._id) === String(it.batchId)));
      if (!allAllocationsMatch && !exactItemBatchExists) {
        throw new Error(`Cannot restore ${product.name ?? it.name ?? "product"}: the original stock batch allocation is unavailable.`);
      }
    }
  }

  let deductedCount = 0;
  for (const it of items) {
    const pid = toId(it.productId);
    if (!pid) continue;
    const plan = direction === "deduct" ? deductionPlan.get(itemKey(it)) : undefined;
    const restoredOrderAllocations = direction === "deduct" && subReason === "order_restored"
      ? restoreOrderAllocations.get(itemKey(it))
      : undefined;
    let qty = plan?.quantity ?? it.quantity;
    const requestedQuantity = plan?.requestedQuantity ?? qty;
    if (restoredOrderAllocations?.length) {
      qty = restoredOrderAllocations.reduce((total, allocation) => total + (Number(allocation.quantity) || 0), 0);
    }
    const weightOverageKg = restoredOrderAllocations?.length
      ? Math.max(0, requestedQuantity - qty)
      : plan?.overageKg ?? 0;
    if (qty <= 0) {
      // Keep a zero-deduction marker for a line whose billed weight was fully
      // covered by the POS allowance. Cancellation uses it to avoid restoring
      // weight that was never removed from stock.
      if (direction === "deduct" && requestedQuantity > 0 && weightOverageKg > 0) {
        const existing = await products.findOne({ _id: pid });
        if (existing) {
          const currentBatches: Batch[] = Array.isArray(existing.batches)
            ? existing.batches.map((b: any) => normalizeBatch(b))
            : [];
          await movements.insertOne({
            type: "order_deduct",
            productId: String(pid),
            productName: existing.name ?? it.name ?? "",
            unit: existing.unit ?? it.unit ?? "",
            change: 0,
            balance: currentBatches.length > 0 ? batchesTotal(currentBatches) : Math.max(0, Number(existing.quantity) || 0),
            orderId,
            orderRef,
            ...(subReason ? { subReason } : {}),
            requestedQuantity,
            weightOverageKg,
            ...(it.partName ? { partName: it.partName } : {}),
            createdAt: now,
          });
        }
      }
      continue;
    }

    const existing = await products.findOne({ _id: pid });
    if (!existing) {
      logger.warn({ orderId, productId: String(pid) }, "applyDelta: product not found in sub-hub DB — skipping");
      continue;
    }
    const currentBatches: Batch[] = Array.isArray(existing.batches) ? existing.batches.map((b: any) => normalizeBatch(b)) : [];
    logger.info({ orderId, direction, productId: String(pid), productName: existing.name, qty, batchCount: currentBatches.length, batchTotal: batchesTotal(currentBatches), storedQuantity: existing.quantity }, "applyDelta: processing item");

    let newBatches = currentBatches;
    let appliedExpiry: Date | null = null;
    let appliedBatchNumbers: string | undefined;
    let appliedBatchDeductions: Array<{ batchObjectId: string; batchNumber?: string; quantity: number }> | undefined;
    if (direction === "deduct") {
      if (currentBatches.length > 0) {
        const now2 = new Date();
        const nowMs2 = now2.getTime();
        const selectedBatch = it.batchId
          ? currentBatches.find((batch) => String(batch._id) === String(it.batchId))
          : undefined;
        if (restoredOrderAllocations?.length) {
          const quantitiesById = new Map<string, number>();
          const quantitiesByNumber = new Map<string, number>();
          for (const allocation of restoredOrderAllocations) {
            if (allocation.batchObjectId) {
              const id = String(allocation.batchObjectId);
              quantitiesById.set(id, (quantitiesById.get(id) ?? 0) + allocation.quantity);
            }
            if (allocation.batchNumber) {
              quantitiesByNumber.set(allocation.batchNumber, (quantitiesByNumber.get(allocation.batchNumber) ?? 0) + allocation.quantity);
            }
          }
          newBatches = currentBatches.map((batch) => {
            const take = quantitiesById.get(String(batch._id))
              ?? quantitiesByNumber.get(batch.batchNumber ?? "")
              ?? 0;
            return take > 0 ? { ...batch, quantity: Math.max(0, batch.quantity - take) } : batch;
          });
          appliedBatchDeductions = restoredOrderAllocations;
          appliedBatchNumbers = restoredOrderAllocations.map((entry) => entry.batchNumber).filter(Boolean).join(", ");
        } else if (it.batchId) {
          if (!selectedBatch || selectedBatch.quantity + 1e-9 < qty || (selectedBatch.expiryDate && new Date(selectedBatch.expiryDate).getTime() < nowMs2)) {
            throw new InsufficientStockError(existing.name ?? it.name ?? "Product", Number(selectedBatch?.quantity) || 0, qty);
          }
          newBatches = currentBatches.map((batch) => {
            if (String(batch._id) !== String(it.batchId)) return batch;
            const updated = { ...batch };
            reduceBatchQuantity(updated, updated.quantity - qty);
            return updated;
          });
          appliedBatchNumbers = selectedBatch.batchNumber;
          appliedBatchDeductions = [{ batchObjectId: String(selectedBatch._id), batchNumber: selectedBatch.batchNumber, quantity: qty }];
        } else {
          const beforeQuantities = new Map(currentBatches.map((batch) => [String(batch._id), Number(batch.quantity) || 0]));
          const consumed = consumeBatches(currentBatches, qty, now2);
          newBatches = consumed.batches;
          appliedBatchDeductions = newBatches.flatMap((batch) => {
            const batchObjectId = String(batch._id ?? "");
            const deducted = Math.max(0, (beforeQuantities.get(batchObjectId) ?? 0) - (Number(batch.quantity) || 0));
            return batchObjectId && deducted > 0
              ? [{ batchObjectId, batchNumber: batch.batchNumber, quantity: deducted }]
              : [];
          });
        }
        logger.info({ orderId, productId: String(pid), batchesAfter: newBatches.length, totalAfter: batchesTotal(newBatches) }, "applyDelta: consumeBatches result");
        if (it.batchId) {
          appliedExpiry = selectedBatch?.expiryDate ?? null;
        } else if (restoredOrderAllocations?.length) {
          const firstAllocation = restoredOrderAllocations[0];
          const allocatedBatch = currentBatches.find((batch) =>
            (firstAllocation.batchObjectId && String(batch._id) === String(firstAllocation.batchObjectId)) ||
            (firstAllocation.batchNumber && batch.batchNumber === firstAllocation.batchNumber)
          );
          appliedExpiry = allocatedBatch?.expiryDate ?? null;
        } else {
          // Pick expiry and batches from the FIFO stock actually consumed.
          const activeSorted = sortBatchesFIFO(
            currentBatches.filter((b) => !b.expiryDate || new Date(b.expiryDate).getTime() >= nowMs2)
          );
          appliedExpiry = activeSorted[0]?.expiryDate ?? null;
          const consumedNames = (appliedBatchDeductions ?? [])
            .map((entry) => entry.batchNumber)
            .filter((name): name is string => Boolean(name));
          if (consumedNames.length > 0) appliedBatchNumbers = consumedNames.join(", ");
        }
      } else {
        // legacy product with no batches — just decrement quantity
        await products.updateOne(
          { _id: pid },
          { $inc: { quantity: -qty }, $set: { updatedAt: now } }
        );
        const after = await products.findOne({ _id: pid }, { projection: { quantity: 1, name: 1, unit: 1 } });
        await movements.insertOne({
          type: "order_deduct", productId: String(pid),
          productName: (after as any)?.name ?? it.name ?? "",
          unit: (after as any)?.unit ?? it.unit ?? "",
          change: -qty, balance: Number((after as any)?.quantity) || 0,
          orderId, orderRef, ...(subReason ? { subReason } : {}), createdAt: now,
          ...(direction === "deduct" ? {
            requestedQuantity,
            ...(weightOverageKg > 0 ? { weightOverageKg } : {}),
            ...(it.partName ? { partName: it.partName } : {}),
          } : {}),
        });
        deductedCount++;
        continue;
      }
    } else {
      const priorDeductions = restoreBatchDeductions.get(itemKey(it));
      const exactBatch = it.batchId
        ? currentBatches.find((batch) => String(batch._id) === String(it.batchId))
        : undefined;
      if (priorDeductions?.length) {
        const quantitiesById = new Map<string, number>();
        const quantitiesByNumber = new Map<string, number>();
        for (const entry of priorDeductions) {
          if (entry.batchObjectId) {
            const id = String(entry.batchObjectId);
            quantitiesById.set(id, (quantitiesById.get(id) ?? 0) + entry.quantity);
          }
          if (entry.batchNumber) {
            quantitiesByNumber.set(entry.batchNumber, (quantitiesByNumber.get(entry.batchNumber) ?? 0) + entry.quantity);
          }
        }
        newBatches = currentBatches.map((batch) => {
          const restoreQty = quantitiesById.get(String(batch._id))
            ?? quantitiesByNumber.get(batch.batchNumber ?? "")
            ?? 0;
          if (restoreQty <= 0) return batch;
          return { ...batch, quantity: batch.quantity + restoreQty };
        });
        appliedBatchDeductions = priorDeductions;
        appliedBatchNumbers = priorDeductions.map((entry) => entry.batchNumber).filter(Boolean).join(", ");
      } else if (exactBatch) {
        newBatches = currentBatches.map((batch) => String(batch._id) === String(it.batchId)
          ? { ...batch, quantity: batch.quantity + qty }
          : batch);
        appliedBatchNumbers = exactBatch.batchNumber;
      } else {
        // Legacy products without batch records have no original batch to target.
        newBatches = [...currentBatches, normalizeBatch({
          quantity: qty,
          receivedDate: now,
          createdAt: now,
        })];
      }
    }

    const persisted = await persistBatches(products, pid, newBatches, {}, combos);
    logger.info(
      { orderId, direction, productId: String(pid), productName: existing.name, newStockTotal: persisted.quantity },
      "applyDelta: stock persisted ✓"
    );
    await movements.insertOne({
      type: direction === "deduct" ? "order_deduct" : "order_restore",
      productId: String(pid),
      productName: existing.name ?? it.name ?? "",
      unit: existing.unit ?? it.unit ?? "",
      change: direction === "deduct" ? -qty : qty,
      balance: persisted.quantity,
      orderId,
      orderRef,
      ...(subReason ? { subReason } : {}),
      ...(direction === "deduct" ? {
        requestedQuantity,
        ...(weightOverageKg > 0 ? { weightOverageKg } : {}),
      } : {}),
      ...(it.partName ? { partName: it.partName } : {}),
      ...(appliedBatchDeductions?.length ? { batchDeductions: appliedBatchDeductions } : {}),
      ...(it.batchId ? { batchObjectId: String(it.batchId) } : {}),
      ...(appliedBatchNumbers ? { batchNumbers: appliedBatchNumbers } : {}),
      expiryDate: appliedExpiry || undefined,
      createdAt: now,
    });
    deductedCount++;
  }
  logger.info({ orderId, direction, deductedCount }, "applyDelta: completed");
  return deductedCount;
}

/**
 * Atomically claims and deducts inventory for orders that arrived without
 * going through applyOrderInventoryOnCreate (e.g. customer-app-created orders
 * inserted directly into MongoDB). Uses findOneAndUpdate with an inventoryDeducted
 * condition to prevent double-deduction if multiple requests run concurrently.
 */
export async function autoDeductUndedcutedOrders(
  ordersDb: any,
  orders: Array<{ _id: any; orderId?: string; status?: string; subHubId?: string; subHubName?: string; items?: any[]; inventoryDeducted?: boolean; isDeleted?: boolean }>
): Promise<void> {
  // Log a sample of raw order structure so we can see what customer-app orders look like
  if (orders.length > 0) {
    const sample = orders[0] as any;
    logger.info(
      {
        totalOrders: orders.length,
        sampleOrderId: String(sample._id),
        sampleStatus: sample.status,
        sampleSubHubId: sample.subHubId,
        sampleSubHubName: sample.subHubName,
        sampleInventoryDeducted: sample.inventoryDeducted,
        sampleItemCount: Array.isArray(sample.items) ? sample.items.length : "N/A",
        sampleItemFields: Array.isArray(sample.items) && sample.items.length > 0
          ? Object.keys(sample.items[0])
          : [],
        sampleItem0: Array.isArray(sample.items) && sample.items.length > 0
          ? sample.items[0]
          : null,
        allOrderIds: orders.map((o) => String(o._id)),
        allStatuses: orders.map((o) => o.status),
        allDeductedFlags: orders.map((o) => (o as any).inventoryDeducted),
      },
      "autoDeductUndedcutedOrders: called"
    );
  } else {
    logger.info({ totalOrders: 0 }, "autoDeductUndedcutedOrders: called with empty list");
    return;
  }

  const candidates = orders.filter(
    (o) =>
      !isFTWOrder(o) &&
      ACTIVE_STATUSES.has(String(o.status ?? "").toLowerCase()) &&
      o.inventoryDeducted !== true &&
      (o as any).isDeleted !== true
  );
  logger.info(
    { candidateCount: candidates.length, skippedCount: orders.length - candidates.length },
    "autoDeductUndedcutedOrders: candidate filter"
  );
  if (candidates.length === 0) return;

  for (const order of candidates) {
    try {
      // Atomically claim this order for deduction: only succeeds if inventoryDeducted is still not true
      const claimed = await ordersDb.collection("orders").findOneAndUpdate(
        { _id: order._id, inventoryDeducted: { $ne: true } },
        { $set: { inventoryDeducted: true } },
        { returnDocument: "before" }
      );
      if (!claimed) {
        logger.info({ orderId: String(order._id) }, "autoDeductUndedcutedOrders: already claimed — skipping");
        continue;
      }
      // Serialize stock mutations so two orders for the same product don't both
      // read stale qty and each write back qty-5 instead of the correct qty-10.
      const deducted = await withDeductionLock(() =>
        applyDelta(
          { _id: order._id, orderId: order.orderId, subHubId: order.subHubId, subHubName: order.subHubName, status: order.status, items: order.items },
          "deduct",
          "order_placed"
        )
      );
      if (deducted === 0) {
        logger.warn({ orderId: String(order._id) }, "autoDeductUndedcutedOrders: applyDelta returned 0 — reverting flag for retry");
        await ordersDb.collection("orders").updateOne(
          { _id: order._id },
          { $set: { inventoryDeducted: false } }
        );
      } else {
        logger.info({ orderId: String(order._id), deducted }, "autoDeductUndedcutedOrders: deduction successful ✓");
      }
    } catch (err) {
      logger.error({ err, orderId: String(order._id) }, "autoDeductUndedcutedOrders: failed to deduct inventory");
      try {
        await ordersDb.collection("orders").updateOne(
          { _id: order._id },
          { $set: { inventoryDeducted: false } }
        );
      } catch (e2) {
        logger.error({ err: e2, orderId: String(order._id) }, "autoDeductUndedcutedOrders: failed to revert inventoryDeducted flag");
      }
    }
  }
}

export async function applyOrderInventoryOnCreate(
  order: OrderForSync,
  subReason: string = "order_placed",
  options: OrderInventoryOptions = {},
) {
  if (!orderShouldDeduct(order, options)) return false;
  const deducted = await withDeductionLock(() => applyDelta(order, "deduct", subReason, options));
  return deducted > 0;
}

/**
 * Background job: independently fetches all active orders missing inventory
 * deduction and processes them. Safe to call on a recurring interval without
 * an HTTP request context — it owns its own DB connection.
 */
export async function runInventoryBackgroundDeduction(): Promise<void> {
  try {
    const conn = await getSubHubDbConnection("orders");
    // Fetch ALL non-deducted orders regardless of status case — autoDeductUndedcutedOrders
    // re-filters using .toLowerCase() so it handles "Pending", "pending", etc.
    const candidates = await conn.db.collection("orders")
      .find({ inventoryDeducted: { $ne: true }, isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();

    // Filter in JS so case differences in status ("Pending" vs "pending") don't cause misses
    const undeducted = candidates.filter((o: any) =>
      !isFTWOrder(o) && ACTIVE_STATUSES.has(String(o.status ?? "").toLowerCase())
    );

    logger.info(
      { candidateCount: candidates.length, undeductedCount: undeducted.length,
        statuses: [...new Set(candidates.map((o: any) => o.status))] },
      "runInventoryBackgroundDeduction: scan complete"
    );

    if (undeducted.length === 0) return;
    logger.info({ count: undeducted.length }, "runInventoryBackgroundDeduction: processing undeducted orders");
    await autoDeductUndedcutedOrders(conn.db, undeducted as any[]);
  } catch (err) {
    logger.error({ err }, "runInventoryBackgroundDeduction: failed");
  }
}

export async function applyOrderInventoryOnDelete(
  order: OrderForSync,
  wasDeducted: boolean,
  options: OrderInventoryOptions = {},
) {
  if (!options.allowFTW && isFTWOrder(order)) return false;
  if (!wasDeducted) return false;
  if (!order?.subHubId) return false;
  const restored = await withDeductionLock(() => applyDelta(order, "restore", "order_deleted", options));
  return restored > 0;
}

function itemsSignature(items: any): string {
  if (!Array.isArray(items)) return "";
  return items
    .map((i: any) => `${i?.productId ?? ""}:${i?.partName ?? ""}:${Number(i?.quantity) || 0}`)
    .filter((s: string) => !s.endsWith(":0"))
    .sort()
    .join("|");
}

export async function applyOrderInventoryOnUpdate(
  prev: OrderForSync,
  next: OrderForSync,
  wasDeducted: boolean,
  options: OrderInventoryOptions = {},
) {
  if (!options.allowFTW && (isFTWOrder(prev) || isFTWOrder(next))) {
    logger.info(
      { orderId: String(next?._id ?? prev?._id), publicOrderId: next?.orderId ?? prev?.orderId, wasDeducted },
      "applyOrderInventoryOnUpdate: skipped FTW order — background/storefront flow owns inventory",
    );
    return false;
  }
  const wantsDeducted = orderShouldDeduct(next, options);
  if (!wasDeducted && wantsDeducted) {
    await withDeductionLock(() => applyDelta(next, "deduct", "order_placed", options));
    return true;
  }
  if (wasDeducted && !wantsDeducted) {
    await withDeductionLock(() => applyDelta({ ...prev, _id: next._id }, "restore", "order_cancelled", options));
    return false;
  }
  if (wasDeducted && wantsDeducted) {
    const prevSig = `${prev?.subHubId ?? ""}::${itemsSignature((prev as any)?.items)}`;
    const nextSig = `${next?.subHubId ?? ""}::${itemsSignature((next as any)?.items)}`;
    if (prevSig !== nextSig) {
      await withDeductionLock(async () => {
        await applyDelta({ ...prev, _id: next._id }, "restore", "items_changed", options);
        await applyDelta(next, "deduct", "items_changed", options);
      });
    }
    return true;
  }
  return wasDeducted;
}

/**
 * POST /api/inventory/reset-deduction-flags
 * Admin-only debug endpoint. Resets inventoryDeducted=false for the given
 * order IDs (or all pending orders if no IDs given) so they get re-processed
 * by autoDeductUndedcutedOrders on the next poll or page load.
 * Body: { orderIds?: string[] }
 */
router.post("/reset-deduction-flags", async (req, res) => {
  try {
    const conn = await getSubHubDbConnection("orders");
    const { orderIds } = req.body as { orderIds?: string[] };

    let filter: any;
    if (Array.isArray(orderIds) && orderIds.length > 0) {
      const oids = orderIds.map((id) => {
        try { return new mongoose.Types.ObjectId(id); } catch { return null; }
      }).filter(Boolean);
      filter = { _id: { $in: oids } };
    } else {
      // Reset all active orders that aren't cancelled
      filter = { status: { $nin: ["cancelled"] }, inventoryDeducted: true };
    }

    const result = await conn.db.collection("orders").updateMany(
      filter,
      { $set: { inventoryDeducted: false } }
    );
    logger.info({ modifiedCount: result.modifiedCount, filter }, "reset-deduction-flags: flags reset");
    res.json({ message: `Reset inventoryDeducted flag on ${result.modifiedCount} order(s). They will be re-deducted on next poll.`, modifiedCount: result.modifiedCount });
  } catch (err: any) {
    logger.error({ err }, "reset-deduction-flags: failed");
    res.status(500).json({ error: "InternalError", message: err.message });
  }
});

/**
 * POST /api/inventory/migrate-unit-names
 * One-time migration: renames unit "per pack" → "pack" across all sub-hub product collections.
 */
router.post("/migrate-unit-names", async (_req, res) => {
  try {
    const subs = await SubHub.find({ dbName: { $exists: true, $ne: "" } }).lean();
    let totalUpdated = 0;
    const results: { subHub: string; updated: number }[] = [];
    for (const sub of subs) {
      if (!sub.dbName) continue;
      const conn = await getSubHubDbConnection(sub.dbName);
      const result = await conn.db.collection("products").updateMany(
        { unit: "per pack" },
        { $set: { unit: "pack" } }
      );
      totalUpdated += result.modifiedCount;
      if (result.modifiedCount > 0) {
        results.push({ subHub: sub.name ?? sub.dbName, updated: result.modifiedCount });
      }
    }
    logger.info({ totalUpdated, results }, "migrate-unit-names: complete");
    res.json({ message: `Renamed "per pack" → "pack" on ${totalUpdated} product(s).`, totalUpdated, results });
  } catch (err: any) {
    logger.error({ err }, "migrate-unit-names: failed");
    res.status(500).json({ error: "InternalError", message: err.message });
  }
});

export default router;
