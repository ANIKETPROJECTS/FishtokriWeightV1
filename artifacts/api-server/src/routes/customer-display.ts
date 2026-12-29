import { Router } from "express";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { requireAuth } from "../middlewares/auth.js";
import { loadScope, type ScopedRequest } from "../middlewares/scope.js";
import { MasterAdminSettings } from "../db/models/master-admin-settings.js";
import { SubHub } from "../db/models/sub-hub.js";
import { getSubHubDbConnection } from "../db/sub-hub-connections.js";

const router = Router();
const STALE_MS = 10_000;
const PAID_DISPLAY_MS = 5_000;
const DISPLAY_CATALOG_TTL_MS = 3_000;

type Payment = {
  status: "none" | "pending" | "paid" | "failed";
  kind?: "manual";
  amount: number;
  qrUrl?: string;
  paymentId?: string;
  message?: string;
  cropZoom?: number;
  cropPositionY?: number;
  paidAt?: number;
  lastCheck: number;
};
type Session = {
  cart: any;
  lastPush: number;
  payment: Payment;
  subHubId?: string;
};
type DisplayCatalog = {
  offers: { title: string; detail: string }[];
  suggestions: { name: string; price: number; unit?: string; imageUrl?: string }[];
};
const sessions = new Map<string, Session>();
const displayCatalogCache = new Map<string, { value: DisplayCatalog | null; expiresAt: number }>();
const displayCatalogLoads = new Map<string, Promise<DisplayCatalog>>();
const NO_PAY = (): Payment => ({ status: "none", amount: 0, lastCheck: 0 });

function getOrCreate(token: string): Session {
  let s = sessions.get(token);
  if (!s) {
    s = { cart: { items: [], subtotal: 0, total: 0, offers: [], suggestions: [] }, lastPush: 0, payment: NO_PAY() };
    sessions.set(token, s);
  }
  return s;
}

const validToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(t);
const validSubHubId = (id: unknown): id is string => typeof id === "string" && mongoose.isValidObjectId(id);

function isPreorderOnly(product: any): boolean {
  const rawMode = product?.preorderMode ??
    product?.preOrderMode ??
    product?.preorderType ??
    product?.salesMode ??
    product?.sales_mode ??
    product?.productType ??
    "";
  const mode = String(rawMode).trim().toLowerCase().replace(/[\s-]+/g, "_");
  return product?.preorderOnly === true ||
    product?.isPreorder === true ||
    product?.preorder === true ||
    ["preorder_only", "preorderonly", "preorder", "pre_order", "pre_order_only", "preorder_product"].includes(mode);
}

function couponOffer(coupon: any) {
  const discountValue = Number(coupon.discountValue) || 0;
  const discount = coupon.type === "percentage"
    ? `${discountValue}% off`
    : `₹${discountValue.toLocaleString("en-IN")} off`;
  const minimum = Number(coupon.minOrderAmount) || 0;
  const details = [
    discount,
    minimum > 0 ? `Minimum order ₹${minimum.toLocaleString("en-IN")}` : "",
    coupon.code ? `Code ${String(coupon.code).trim()}` : "",
    String(coupon.description || "").trim(),
  ].filter(Boolean);
  return {
    title: String(coupon.title || coupon.code || "Offer").slice(0, 100),
    detail: details.join(" · ").slice(0, 200),
  };
}

async function getDisplayCatalog(subHubId: string): Promise<DisplayCatalog | null> {
  if (!validSubHubId(subHubId)) return null;
  const cached = displayCatalogCache.get(subHubId);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const pending = displayCatalogLoads.get(subHubId);
  if (pending) return pending;

  const load = (async () => {
    const subHub = await SubHub.findById(subHubId).select("dbName").lean();
    if (!subHub?.dbName) throw new Error("Customer display sub-hub database is unavailable");
    const connection = await getSubHubDbConnection(subHub.dbName);
    const [products, coupons] = await Promise.all([
      connection.db.collection("products").find({}).sort({ sortOrder: 1, name: 1 }).toArray(),
      connection.db.collection("coupons").find({}).sort({ createdAt: -1 }).toArray(),
    ]);
    const now = Date.now();
    const publicCoupons = coupons.filter((coupon: any) => {
      if (coupon.isActive === false || coupon.visibleOnWebsite === false) return false;
      if (Array.isArray(coupon.applicableCustomers) && coupon.applicableCustomers.length > 0) return false;
      if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() < now) return false;
      return true;
    });
    const offers = publicCoupons.slice(0, 5).map(couponOffer);
    const activeProducts = products
      .filter((product: any) =>
        product.isActive !== false &&
        product.isArchived !== true &&
        product.status !== "inactive" &&
        !isPreorderOnly(product),
      )
      .map((product: any) => {
        const batches: any[] = Array.isArray(product.batches) ? product.batches : [];
        const available = batches
          .filter((batch: any) => !batch?.expiryDate || new Date(batch.expiryDate).getTime() >= now)
          .reduce((sum: number, batch: any) => sum + Math.max(0, Number(batch?.quantity) || 0), 0);
        const name = String(product.name || "").trim();
        return {
          name,
          price: Number(product.price) || 0,
          unit: product.unit ? String(product.unit).slice(0, 12) : undefined,
          imageUrl: typeof product.imageUrl === "string" ? product.imageUrl : undefined,
          available,
        };
      })
      .filter((product: any) => product.name && product.price > 0 && product.available > 0)
      .map(({ available: _available, ...product }: any) => product);
    const value = { offers, suggestions: activeProducts };
    displayCatalogCache.set(subHubId, { value, expiresAt: Date.now() + DISPLAY_CATALOG_TTL_MS });
    return value;
  })();

  displayCatalogLoads.set(subHubId, load);
  try {
    return await load;
  } catch {
    const fallbackValue = cached?.value ?? null;
    displayCatalogCache.set(subHubId, { value: fallbackValue, expiresAt: Date.now() + 10_000 });
    return fallbackValue;
  } finally {
    if (displayCatalogLoads.get(subHubId) === load) displayCatalogLoads.delete(subHubId);
  }
}

// Housekeeping: drop idle sessions after 12h
setInterval(() => {
  const cutoff = Date.now() - 12 * 3600_000;
  for (const [k, s] of sessions) if (s.lastPush < cutoff) sessions.delete(k);
}, 600_000).unref();

// POS: push cart state (heartbeat)
router.post("/:token/push", requireAuth, loadScope as any, (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const b = req.body ?? {};
  const s = getOrCreate(token);
  const requestedSubHubId = String(b.subHubId ?? "").trim();
  if (requestedSubHubId) {
    if (!validSubHubId(requestedSubHubId)) {
      return void res.status(400).json({ message: "Invalid customer display sub-hub" });
    }
    const scope = (req as ScopedRequest).scope;
    if (scope && !scope.isMaster && !scope.subHubIds.includes(requestedSubHubId)) {
      return void res.status(404).json({ message: "Sub hub not found" });
    }
    s.subHubId = requestedSubHubId;
  }
  const num = (x: any) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 100).map((i: any) => ({
    name: String(i.name ?? "").slice(0, 120),
    quantity: num(i.quantity),
    price: num(i.price),
    unit: i.unit ? String(i.unit).slice(0, 12) : undefined,
  }));
  const total = Math.max(0, num(b.total));
  const c = b.customer ?? {};
  s.cart = {
    customer: {
      name: String(c.name ?? "").slice(0, 80),
      phone: String(c.phone ?? "").replace(/[^\d+ ]/g, "").slice(0, 16),
      orderId: String(c.orderId ?? "").slice(0, 32),
    },
    items,
    subtotal: num(b.subtotal),
    total,
    amountDue: b.amountDue === undefined ? total : Math.max(0, num(b.amountDue)),
    offers: (Array.isArray(b.offers) ? b.offers : []).slice(0, 5).map((o: any) => ({
      title: String(o.title ?? "").slice(0, 100), detail: String(o.detail ?? "").slice(0, 200),
    })),
    suggestions: (Array.isArray(b.suggestions) ? b.suggestions : []).slice(0, 4).map((x: any) => ({
      name: String(x.name ?? "").slice(0, 100), price: num(x.price),
      unit: x.unit ? String(x.unit).slice(0, 12) : undefined,
      imageUrl: typeof x.imageUrl === "string" && /^https?:\/\//.test(x.imageUrl) ? x.imageUrl : undefined,
    })),
  };
  s.lastPush = Date.now();
  if (b.checkoutComplete === true) {
    s.payment = {
      status: "paid",
      kind: "manual",
      amount: Math.max(0, num(b.paidAmount)),
      message: "Payment received. Thank you for shopping at FishKaata.",
      paidAt: Date.now(),
      lastCheck: 0,
    };
  } else if (b.clearDisplay === true) {
    s.payment = NO_PAY();
  } else {
    const p = s.payment;
    if (p.status === "pending" && Math.round(Number(s.cart.amountDue ?? total) * 100) !== Math.round(p.amount * 100)) {
      s.payment = NO_PAY(); // bill changed; QR no longer valid
    }
    if (p.status === "paid") {
      // A new sale starts clean; otherwise show the thank-you briefly.
      if (items.length > 0 || (p.paidAt && Date.now() - p.paidAt >= PAID_DISPLAY_MS)) {
        s.payment = NO_PAY();
      }
    }
  }
  res.json({ ok: true, payment: publicPay(s.payment) });
});

function publicPay(p: Payment) {
  return {
    status: p.status,
    kind: p.kind,
    amount: p.amount,
    qrUrl: p.qrUrl,
    paymentId: p.paymentId,
    message: p.message,
    cropZoom: p.cropZoom,
    cropPositionY: p.cropPositionY,
  };
}

// POS: show the saved UPI QR for the current total; cashier confirms receipt manually.
router.post("/:token/qr", requireAuth, async (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const s = getOrCreate(token);
  const total = Math.round(Number(s.cart.amountDue ?? s.cart.total) * 100) / 100;
  if (!(total >= 1)) return void res.status(400).json({ message: "Add items to the bill first (minimum ₹1)." });
  const settings = await MasterAdminSettings.findOne({ key: "primary" }).select("paymentQr").lean();
  const paymentQr = (settings as any)?.paymentQr;
  if (!paymentQr?.objectName) {
    return void res.status(409).json({ message: "Upload a UPI QR in Hub Settings before accepting UPI payments." });
  }
  if (s.payment.status === "pending" && Math.round(s.payment.amount * 100) === Math.round(total * 100)) {
    return void res.json(publicPay(s.payment));
  }
  s.payment = {
    status: "pending",
    kind: "manual",
    amount: total,
    qrUrl: `/api/customer-display/payment-qr-image?v=${Number(paymentQr.version) || 0}`,
    message: "Enter the amount shown in your UPI app, then show the success screen to the cashier.",
    cropZoom: Number(paymentQr.cropZoom) || 1.48,
    cropPositionY: Number.isFinite(Number(paymentQr.cropPositionY)) ? Number(paymentQr.cropPositionY) : 25,
    lastCheck: 0,
  };
  return void res.json(publicPay(s.payment));
});

router.post("/:token/confirm", requireAuth, (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const s = sessions.get(token);
  if (!s || s.payment.status !== "pending" || s.payment.kind !== "manual") {
    return void res.status(409).json({ message: "There is no pending uploaded-QR payment to confirm." });
  }
  s.payment.status = "paid";
  s.payment.paidAt = Date.now();
  s.payment.message = "Payment received. Thank you for shopping at FishKaata.";
  res.json(publicPay(s.payment));
});

// POS: cancel the pending payment / reset
router.post("/:token/cancel", requireAuth, async (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const s = sessions.get(token);
  if (s) {
    s.payment = NO_PAY();
  }
  res.json({ ok: true });
});

// Public (token is the secret): read state for the customer screen / POS polling
router.get("/:token/state", async (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const s = getOrCreate(token);
  if (s.payment.status === "paid" && s.payment.paidAt && Date.now() - s.payment.paidAt >= PAID_DISPLAY_MS) {
    s.payment = NO_PAY();
  }
  res.set("Cache-Control", "no-store");
  const posFresh = Date.now() - s.lastPush < STALE_MS;
  const connected = s.cart.items.length === 0 || posFresh;
  let catalog: DisplayCatalog | null = null;
  if (s.subHubId) {
    catalog = await getDisplayCatalog(s.subHubId);
  }
  const catalogOffers = catalog?.offers ?? [];
  const offers = posFresh
    ? [
        ...catalogOffers,
        ...s.cart.offers.filter((offer: any) =>
          !catalogOffers.some((catalogOffer) =>
            catalogOffer.title.trim().toLowerCase() === String(offer.title || "").trim().toLowerCase(),
          ),
        ),
      ].slice(0, 5)
    : catalogOffers;
  const cartNames: string[] = (s.cart.items ?? [])
    .map((item: any) => String(item?.name || "").trim().toLowerCase())
    .filter((name: string) => Boolean(name));
  const suggestions = catalog
    ? catalog.suggestions
        .filter((product) => {
          const normalizedName = product.name.trim().toLowerCase();
          return !cartNames.some((cartName: string) =>
            cartName === normalizedName || cartName.startsWith(`${normalizedName} (`),
          );
        })
        .slice(0, 4)
    : posFresh
      ? s.cart.suggestions
      : [];
  res.json({ ...s.cart, offers, suggestions, payment: publicPay(s.payment), connected });
});

// Public image endpoint: the QR is intentionally shown to customers on the counter display.
router.get("/payment-qr-image", async (req, res) => {
  try {
    const settings = await MasterAdminSettings.findOne({ key: "primary" }).select("paymentQr").lean();
    const paymentQr = (settings as any)?.paymentQr;
    if (!paymentQr?.objectName) return void res.status(404).json({ message: "No payment QR is configured." });
    const version = Number(paymentQr.version) || 0;
    const etag = `"payment-qr-${version}"`;
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.set("ETag", etag);
    if (req.headers["if-none-match"] === etag) return void res.status(304).end();
    const qrFilePath = path.join(process.cwd(), "Images", "fishtokri", "qr");
    if (!existsSync(qrFilePath)) return void res.status(404).json({ message: "The saved payment QR file is missing." });
    const imageBytes = await readFile(qrFilePath);
    res.set("Content-Type", paymentQr.contentType || "image/png");
    res.send(imageBytes);
  } catch {
    res.status(503).json({ message: "Could not load the saved payment QR." });
  }
});

router.get("/new-token", requireAuth, (_req, res) => {
  res.json({ token: randomBytes(18).toString("base64url") });
});

export default router;
