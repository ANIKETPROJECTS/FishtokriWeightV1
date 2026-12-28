import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./auth.js";

// Change the six-digit PIN here and redeploy. No PIN management UI is provided.
const ANALYTICS_PIN = "132231";
const secret = process.env.SESSION_SECRET;
if (!secret) throw new Error("SESSION_SECRET must be set.");

const ATTEMPT_LIMIT = 5;
const LOCK_MS = 15 * 60 * 1000;
const ACCESS_MS = 30 * 60 * 1000;
const attempts = new Map<string, { count: number; until: number }>();
const signature = (value: string) => createHmac("sha256", secret).update(`analytics-pin:${value}`).digest("base64url");
const sessionHash = (req: AuthenticatedRequest) => createHash("sha256").update(req.headers.authorization || "").digest("hex");
const pinVersion = () => signature(ANALYTICS_PIN);

export function unlockAnalytics(req: AuthenticatedRequest, res: Response) {
  const now = Date.now();
  const key = String(req.admin?.adminId || "");
  if (!key) { res.status(401).json({ message: "Authentication required" }); return; }
  const existing = attempts.get(key);
  if (existing && existing.until > now && existing.count >= ATTEMPT_LIMIT) {
    res.status(429).json({ message: "Too many attempts. Try again in 15 minutes." }); return;
  }
  const pin = typeof req.body?.pin === "string" ? req.body.pin : "";
  const actual = createHash("sha256").update(pin).digest();
  const expected = createHash("sha256").update(ANALYTICS_PIN).digest();
  if (!/^\d{6}$/.test(pin) || !timingSafeEqual(actual, expected)) {
    const entry = existing && existing.until > now ? existing : { count: 0, until: now + LOCK_MS };
    entry.count++;
    if (entry.count >= ATTEMPT_LIMIT) entry.until = now + LOCK_MS;
    attempts.set(key, entry);
    res.status(entry.count >= ATTEMPT_LIMIT ? 429 : 403).json({ message: entry.count >= ATTEMPT_LIMIT ? "Too many attempts. Try again in 15 minutes." : "Incorrect PIN." });
    return;
  }
  attempts.delete(key);
  const payload = Buffer.from(JSON.stringify({ adminId: key, session: sessionHash(req), expires: now + ACCESS_MS, version: pinVersion() })).toString("base64url");
  res.setHeader("Cache-Control", "no-store");
  res.json({ accessToken: `${payload}.${signature(payload)}` });
}

export function requireAnalyticsPin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = req.header("X-Analytics-Access") || "";
  const [payload, supplied, extra] = token.split(".");
  try {
    if (!payload || !supplied || extra) throw new Error("Invalid access");
    const expected = Buffer.from(signature(payload));
    const actual = Buffer.from(supplied);
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new Error("Invalid access");
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!req.admin?.adminId || data.adminId !== req.admin.adminId || data.session !== sessionHash(req) || data.version !== pinVersion() || data.expires <= Date.now()) throw new Error("Expired access");
    next();
  } catch {
    res.status(403).json({ error: "AnalyticsLocked", message: "Enter the Business Analytics PIN to continue." });
  }
}
