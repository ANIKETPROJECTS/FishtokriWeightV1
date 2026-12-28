import { Router } from "express";
import { randomBytes } from "node:crypto";
import { Client as AppStorageClient } from "@replit/object-storage";
import { requireAuth } from "../middlewares/auth.js";
import { MasterAdminSettings } from "../db/models/master-admin-settings.js";

const router = Router();
const appStorage = new AppStorageClient();
const RZP = "https://api.razorpay.com/v1";
const STALE_MS = 10_000;

type Payment = {
  status: "none" | "pending" | "paid" | "failed";
  kind?: "qr" | "link" | "manual";
  rzpId?: string;
  amount: number;
  qrUrl?: string;
  qrLink?: string;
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
};
const sessions = new Map<string, Session>();
const NO_PAY = (): Payment => ({ status: "none", amount: 0, lastCheck: 0 });

function authHeader() {
  const id = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) return null;
  return "Basic " + Buffer.from(`${id}:${secret}`).toString("base64");
}

async function rzp(path: string, init?: RequestInit): Promise<{ ok: boolean; data: any }> {
  const auth = authHeader();
  if (!auth) return { ok: false, data: { error: { description: "Razorpay is not configured" } } };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10_000);
  try {
    const r = await fetch(`${RZP}${path}`, {
      ...init,
      headers: { Authorization: auth, "Content-Type": "application/json" },
      signal: ctl.signal,
    });
    return { ok: r.ok, data: await r.json().catch(() => ({})) };
  } catch (e: any) {
    return { ok: false, data: { error: { description: e?.message ?? "Razorpay request failed" } } };
  } finally {
    clearTimeout(t);
  }
}

function getOrCreate(token: string): Session {
  let s = sessions.get(token);
  if (!s) {
    s = { cart: { items: [], subtotal: 0, total: 0, offers: [], suggestions: [] }, lastPush: 0, payment: NO_PAY() };
    sessions.set(token, s);
  }
  return s;
}

const validToken = (t: unknown): t is string => typeof t === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(t);

// Housekeeping: drop idle sessions after 12h
setInterval(() => {
  const cutoff = Date.now() - 12 * 3600_000;
  for (const [k, s] of sessions) if (s.lastPush < cutoff) sessions.delete(k);
}, 600_000).unref();

// POS: push cart state (heartbeat)
router.post("/:token/push", requireAuth, (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const b = req.body ?? {};
  const s = getOrCreate(token);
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
  const p = s.payment;
  if (p.status === "pending" && Math.round(Number(s.cart.amountDue ?? total) * 100) !== Math.round(p.amount * 100)) {
    s.payment = NO_PAY(); // bill changed; QR no longer valid
  }
  if (p.status === "paid") {
    // reset after the order is saved (cart emptied) once the thank-you has been visible
    if (items.length === 0 && p.paidAt && Date.now() - p.paidAt > 8000) s.payment = NO_PAY();
    else if (p.paidAt && Date.now() - p.paidAt > 180_000) s.payment = NO_PAY();
  }
  res.json({ ok: true, payment: publicPay(s.payment) });
});

function publicPay(p: Payment) {
  return {
    status: p.status,
    kind: p.kind,
    amount: p.amount,
    qrUrl: p.qrUrl,
    qrLink: p.qrLink,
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
    qrUrl: "/api/customer-display/payment-qr-image",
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
    const p = s.payment;
    if (p.status === "pending" && p.rzpId) {
      void rzp(p.kind === "qr" ? `/payments/qr_codes/${p.rzpId}/close` : `/payment_links/${p.rzpId}/cancel`, { method: "POST" });
    }
    s.payment = NO_PAY();
  }
  res.json({ ok: true });
});

async function verify(s: Session) {
  const p = s.payment;
  if (p.status !== "pending" || !p.rzpId) return;
  if (Date.now() - p.lastCheck < 2000) return;
  p.lastCheck = Date.now();
  if (p.kind === "qr") {
    const r = await rzp(`/payments/qr_codes/${p.rzpId}/payments?count=5`);
    const items: any[] = r.ok ? r.data?.items ?? [] : [];
    const hit = items.find((x) => ["captured", "authorized"].includes(x.status) && Number(x.amount) === Math.round(p.amount * 100));
    if (hit) { p.status = "paid"; p.paymentId = hit.id; p.paidAt = Date.now(); }
  } else {
    const r = await rzp(`/payment_links/${p.rzpId}`);
    if (r.ok && r.data?.status === "paid") {
      p.status = "paid";
      p.paymentId = r.data?.payments?.[0]?.payment_id;
      p.paidAt = Date.now();
    }
  }
}

// Public (token is the secret): read state for the customer screen / POS polling
router.get("/:token/state", async (req, res) => {
  const { token } = req.params;
  if (!validToken(token)) return void res.status(400).json({ message: "Invalid token" });
  const s = getOrCreate(token);
  try { await verify(s); } catch { /* retry next poll */ }
  res.set("Cache-Control", "no-store");
  res.json({ ...s.cart, payment: publicPay(s.payment), connected: Date.now() - s.lastPush < STALE_MS });
});

// Public image endpoint: the QR is intentionally shown to customers on the counter display.
router.get("/payment-qr-image", async (_req, res) => {
  try {
    const settings = await MasterAdminSettings.findOne({ key: "primary" }).select("paymentQr").lean();
    const paymentQr = (settings as any)?.paymentQr;
    if (!paymentQr?.objectName) return void res.status(404).json({ message: "No payment QR is configured." });
    const downloaded = await appStorage.downloadAsBytes(paymentQr.objectName);
    if (!downloaded.ok) {
      return void res.status(503).json({ message: "Could not load the saved payment QR." });
    }
    res.set("Cache-Control", "no-store");
    res.set("Content-Type", paymentQr.contentType || "image/png");
    res.send(downloaded.value[0]);
  } catch {
    res.status(503).json({ message: "Could not load the saved payment QR." });
  }
});

router.get("/new-token", requireAuth, (_req, res) => {
  res.json({ token: randomBytes(18).toString("base64url") });
});

export default router;
