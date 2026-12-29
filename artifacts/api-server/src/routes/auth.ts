import { Router, type IRouter } from "express";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import nodemailer from "nodemailer";
import multer from "multer";
import path from "node:path";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { z } from "zod";
import { HubUser } from "../db/models/hub-user.js";
import { PasswordResetRequest } from "../db/models/password-reset-request.js";
import { MasterAdminSettings } from "../db/models/master-admin-settings.js";
import { MasterAdminPasswordReset } from "../db/models/master-admin-password-reset.js";
import { SubHub } from "../db/models/sub-hub.js";
import { SuperHub } from "../db/models/super-hub.js";
import { getAuthenticatedAdmin, requireAuth, requireMasterAdmin, SESSION_COOKIE, type AuthenticatedRequest } from "../middlewares/auth.js";

const router: IRouter = Router();
const paymentQrUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (["image/png", "image/jpeg", "image/webp"].includes(file.mimetype)) cb(null, true);
    else cb(new Error("Upload a PNG, JPG, or WebP QR image."));
  },
});

const LEGACY_ADMIN_EMAIL = "admin@fishtokri.com";
const JWT_SECRET = process.env.SESSION_SECRET;
const DEFAULT_INVOICE_HEADER = {
  companyName: "FISHTOKRI (ATHA FOODS Pvt Ltd)",
  address: "Thane",
  phone: "9220200100",
  gstNumber: "27AAOCA7628P1ZT",
  fssaiNumber: "21521066000481",
};

if (!JWT_SECRET) {
  throw new Error("SESSION_SECRET must be set.");
}

const loginSchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
  loginRole: z.enum(["master_admin", "super_hub", "sub_hub", "delivery_person"]).optional(),
  rememberMe: z.boolean().optional().default(true),
});

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api",
};

function setSessionCookie(res: any, token: string, rememberMe: boolean) {
  res.cookie(SESSION_COOKIE, token, {
    ...sessionCookieOptions,
    ...(rememberMe ? { maxAge: SESSION_MAX_AGE_MS } : {}),
  });
}

function clearSessionCookie(res: any) {
  res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
}

async function getMasterAdminSettings() {
  let settings = await MasterAdminSettings.findOne({ key: "primary" });
  if (!settings) {
    const email = (process.env.MASTER_ADMIN_EMAIL || LEGACY_ADMIN_EMAIL).trim().toLowerCase();
    const password = process.env.MASTER_ADMIN_PASSWORD;
    if (!password) {
      throw new Error("Set MASTER_ADMIN_PASSWORD before initializing the first master admin.");
    }
    settings = await MasterAdminSettings.create({
      key: "primary",
      name: "Master Admin",
      email,
      recoveryEmail: (process.env.MASTER_ADMIN_RECOVERY_EMAIL || email).trim().toLowerCase(),
      passwordHash: await bcrypt.hash(password, 12),
    });
  }
  return settings;
}

function publicSettings(settings: any) {
  const paymentQr = settings.paymentQr?.objectName
    ? {
        configured: true,
        cropZoom: Number(settings.paymentQr.cropZoom) || 1.48,
        cropPositionY: Number.isFinite(Number(settings.paymentQr.cropPositionY))
          ? Number(settings.paymentQr.cropPositionY)
          : 25,
        version: Number(settings.paymentQr.version) || 0,
      }
    : { configured: false, cropZoom: 1.48, cropPositionY: 25, version: 0 };
  return {
    name: settings.name,
    email: settings.email,
    recoveryEmail: settings.recoveryEmail,
    mailConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM),
    invoiceHeader: {
      ...DEFAULT_INVOICE_HEADER,
      ...(settings.invoiceHeader?.toObject?.() ?? settings.invoiceHeader ?? {}),
    },
    weighingMode: settings.weighingMode === "automated" ? "automated" : "manual",
    paymentQr,
  };
}

function detectPaymentQrType(buffer: Buffer): { contentType: "image/png" | "image/jpeg" | "image/webp"; extension: string } | null {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { contentType: "image/png", extension: "png" };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

function paymentQrCrop(body: any) {
  const cropZoom = Number(body?.cropZoom);
  const cropPositionY = Number(body?.cropPositionY);
  if (!Number.isFinite(cropZoom) || cropZoom < 1 || cropZoom > 2.5) return null;
  if (!Number.isFinite(cropPositionY) || cropPositionY < 0 || cropPositionY > 100) return null;
  return { cropZoom, cropPositionY };
}

async function getPrimaryHub() {
  const hub = await SubHub.findOne({ status: "Active" }).sort({ createdAt: 1 });
  if (!hub) return null;
  const parent = await SuperHub.findById(hub.superHubId);
  return { hub, parent };
}

function hashResetToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getMailTransport() {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  if (!host || !from) return null;
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    from,
    transporter: nodemailer.createTransport({
      host,
      port,
      secure: String(process.env.SMTP_SECURE || "").toLowerCase() === "true" || port === 465,
      auth: process.env.SMTP_USER && process.env.SMTP_PASS
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    }),
  };
}

function getAppBaseUrl(req: any) {
  return String(process.env.PUBLIC_APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
}

async function sendMasterAdminResetEmail(req: any, settings: any) {
  const mail = getMailTransport();
  if (!mail) throw new Error("SMTP is not configured. Add SMTP_HOST and SMTP_FROM in Replit Secrets.");

  const token = crypto.randomBytes(32).toString("hex");
  await MasterAdminPasswordReset.deleteMany({
    $or: [{ expiresAt: { $lte: new Date() } }, { usedAt: { $ne: null } }],
  });
  await MasterAdminPasswordReset.create({
    tokenHash: hashResetToken(token),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });

  const resetUrl = `${getAppBaseUrl(req)}/reset-admin-password?token=${encodeURIComponent(token)}`;
  await mail.transporter.sendMail({
    from: mail.from,
    to: settings.recoveryEmail,
    subject: "FishTokri Master Admin password reset",
    text: [
      `Hello ${settings.name || "Master Admin"},`,
      "",
      "A password reset was requested for your FishTokri Master Admin account.",
      `Reset your password within 30 minutes: ${resetUrl}`,
      "",
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
    html: `<p>Hello ${settings.name || "Master Admin"},</p><p>A password reset was requested for your FishTokri Master Admin account.</p><p><a href="${resetUrl}">Reset your password</a> (valid for 30 minutes)</p><p>If you did not request this, you can ignore this email.</p>`,
  });
}

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ValidationError", message: "Email and password are required" });
    return;
  }

  const { email, password, loginRole } = parsed.data;

  if (loginRole && loginRole !== "master_admin") {
    res.status(403).json({ error: "Forbidden", message: "Only Master Admin login is available." });
    return;
  }

  if (!loginRole || loginRole === "master_admin") {
    try {
      const settings = await getMasterAdminSettings();
      const validPassword = await bcrypt.compare(password, settings.passwordHash);
      if (email.trim().toLowerCase() !== settings.email || !validPassword) {
        res.status(401).json({ error: "Unauthorized", message: "Invalid email or password" });
        return;
      }
      const admin = { id: "master-admin-1", email: settings.email, name: settings.name, role: "master_admin" };
      const token = jwt.sign(
        { adminId: admin.id, email: admin.email, name: admin.name, role: admin.role, rememberMe: parsed.data.rememberMe },
        JWT_SECRET,
        { expiresIn: "7d" },
      );
      setSessionCookie(res, token, parsed.data.rememberMe);
      res.json({ admin });
    } catch {
      res.status(500).json({ error: "InternalError", message: "Could not load master admin account" });
    }
    return;
  }

  res.status(403).json({ error: "Forbidden", message: "Only Master Admin login is available." });
});

router.get("/session", (req, res) => {
  const admin = getAuthenticatedAdmin(req);
  res.json({
    admin: admin
      ? {
          id: admin.adminId,
          email: admin.email,
          name: admin.name || admin.email,
          role: admin.role || "",
        }
      : null,
  });
});

router.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

// ─── Master Admin Settings ──────────────────────────────────────────
router.get("/master-admin/settings", requireAuth as any, requireMasterAdmin as any, async (_req, res) => {
  try {
    const settings = await getMasterAdminSettings();
    const primaryHub = await getPrimaryHub();
    res.json({
      settings: {
        ...publicSettings(settings),
        hub: primaryHub
          ? {
              id: String(primaryHub.hub._id),
              name: primaryHub.hub.name,
              location: primaryHub.hub.location || "",
              superHubId: String(primaryHub.hub.superHubId),
              superHubName: primaryHub.parent?.name || "",
            }
          : null,
      },
    });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not load settings" });
  }
});

router.get("/invoice-header", requireAuth as any, async (_req, res) => {
  try {
    const settings = await getMasterAdminSettings();
    res.json({ invoiceHeader: publicSettings(settings).invoiceHeader });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not load invoice details" });
  }
});

router.get("/pos-settings", requireAuth as any, async (_req, res) => {
  try {
    const settings = await getMasterAdminSettings();
    res.json({ weighingMode: publicSettings(settings).weighingMode });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not load POS settings" });
  }
});

const settingsSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(200),
  recoveryEmail: z.string().trim().email().max(200).optional(),
  hubName: z.string().trim().min(1).max(100),
  invoiceHeader: z.object({
    companyName: z.string().trim().min(1).max(160),
    address: z.string().trim().max(300),
    phone: z.string().trim().max(40),
    gstNumber: z.string().trim().max(40),
    fssaiNumber: z.string().trim().max(40),
  }).optional(),
  weighingMode: z.enum(["manual", "automated"]).optional(),
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().max(200).optional(),
});

router.put("/master-admin/settings", requireAuth as any, requireMasterAdmin as any, async (req: AuthenticatedRequest, res) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ValidationError", message: "Name, login email, recovery email, and current password are required." });
    return;
  }
  try {
    const settings = await getMasterAdminSettings();
    if (!(await bcrypt.compare(parsed.data.currentPassword, settings.passwordHash))) {
      res.status(401).json({ error: "Unauthorized", message: "Current password is incorrect." });
      return;
    }
    settings.name = parsed.data.name;
    settings.email = parsed.data.email.toLowerCase();
    if (parsed.data.recoveryEmail) settings.recoveryEmail = parsed.data.recoveryEmail.toLowerCase();
    if (parsed.data.newPassword) settings.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    if (parsed.data.invoiceHeader) settings.invoiceHeader = parsed.data.invoiceHeader;
    if (parsed.data.weighingMode) settings.weighingMode = parsed.data.weighingMode;
    await settings.save();
    const primaryHub = await getPrimaryHub();
    if (primaryHub) {
      primaryHub.hub.name = parsed.data.hubName;
      await primaryHub.hub.save();
      if (primaryHub.parent) {
        primaryHub.parent.name = parsed.data.hubName;
        await primaryHub.parent.save();
      }
    }
    const admin = { id: "master-admin-1", email: settings.email, name: settings.name, role: "master_admin" };
    const rememberMe = req.admin?.rememberMe === true;
    const token = jwt.sign(
      { adminId: admin.id, email: admin.email, name: admin.name, role: admin.role, rememberMe },
      JWT_SECRET,
      { expiresIn: "7d" },
    );
    setSessionCookie(res, token, rememberMe);
    res.json({
      settings: {
        ...publicSettings(settings),
        hub: primaryHub
          ? {
              id: String(primaryHub.hub._id),
              name: primaryHub.hub.name,
              location: primaryHub.hub.location || "",
              superHubId: String(primaryHub.hub.superHubId),
              superHubName: primaryHub.parent?.name || "",
            }
          : null,
      },
      admin,
    });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not save settings" });
  }
});

router.post(
  "/master-admin/payment-qr",
  requireAuth as any,
  requireMasterAdmin as any,
  paymentQrUpload.single("image"),
  async (req, res) => {
    try {
      const crop = paymentQrCrop(req.body);
      if (!crop) {
        res.status(400).json({ error: "ValidationError", message: "Adjust the QR crop and try again." });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "ValidationError", message: "Choose a QR image to upload." });
        return;
      }
      const imageType = detectPaymentQrType(req.file.buffer);
      if (!imageType) {
        res.status(400).json({ error: "ValidationError", message: "The file must be a valid PNG, JPG, or WebP image." });
        return;
      }

      const settings = await getMasterAdminSettings();
      const qrDirectory = path.join(process.cwd(), "Images", "fishtokri");
      const qrFilePath = path.join(qrDirectory, "qr");
      const temporaryPath = `${qrFilePath}.${Date.now()}-${crypto.randomBytes(5).toString("hex")}.upload`;
      await mkdir(qrDirectory, { recursive: true });
      try {
        await writeFile(temporaryPath, req.file.buffer, { flag: "wx" });
        await rename(temporaryPath, qrFilePath);
      } catch (err) {
        await unlink(temporaryPath).catch(() => {});
        throw err;
      }

      settings.paymentQr = {
        objectName: "/images/fishtokri/qr",
        contentType: imageType.contentType,
        ...crop,
        version: Date.now(),
      } as any;
      await settings.save();
      res.json({ paymentQr: publicSettings(settings).paymentQr });
    } catch (err: any) {
      req.log.error({ err }, "Could not save payment QR");
      res.status(500).json({ error: "UploadError", message: "Could not save the QR image. Try again." });
    }
  },
);

router.put("/master-admin/payment-qr", requireAuth as any, requireMasterAdmin as any, async (req, res) => {
  const crop = paymentQrCrop(req.body);
  if (!crop) {
    res.status(400).json({ error: "ValidationError", message: "Adjust the QR crop and try again." });
    return;
  }
  try {
    const settings = await getMasterAdminSettings();
    if (!settings.paymentQr?.objectName) {
      res.status(409).json({ error: "NotConfigured", message: "Upload a QR image first." });
      return;
    }
    settings.paymentQr.cropZoom = crop.cropZoom;
    settings.paymentQr.cropPositionY = crop.cropPositionY;
    settings.paymentQr.version = Date.now();
    await settings.save();
    res.json({ paymentQr: publicSettings(settings).paymentQr });
  } catch (err: any) {
    req.log.error({ err }, "Could not save payment QR crop");
    res.status(500).json({ error: "InternalError", message: "Could not save the QR crop settings." });
  }
});

router.delete("/master-admin/payment-qr", requireAuth as any, requireMasterAdmin as any, async (req, res) => {
  try {
    const settings = await getMasterAdminSettings();
    const objectName = settings.paymentQr?.objectName;
    if (objectName) {
      const qrFilePath = path.join(process.cwd(), "Images", "fishtokri", "qr");
      try {
        await unlink(qrFilePath);
      } catch (err: any) {
        if (err?.code !== "ENOENT") throw err;
      }
    }
    settings.paymentQr = undefined as any;
    await settings.save();
    res.json({ paymentQr: publicSettings(settings).paymentQr });
  } catch (err: any) {
    req.log.error({ err }, "Could not remove payment QR");
    res.status(500).json({ error: "InternalError", message: "Could not remove the saved QR image." });
  }
});

router.post("/master-admin/send-password-reset", requireAuth as any, requireMasterAdmin as any, async (req, res) => {
  try {
    const settings = await getMasterAdminSettings();
    await sendMasterAdminResetEmail(req, settings);
    res.json({ ok: true, recoveryEmail: settings.recoveryEmail });
  } catch (err: any) {
    const message = err?.message || "Could not send reset email";
    res.status(message.startsWith("SMTP") ? 503 : 500).json({ error: "EmailError", message });
  }
});

const masterResetSchema = z.object({
  token: z.string().min(40).max(200),
  newPassword: z.string().min(8).max(200),
});

router.post("/master-admin/reset-password", async (req, res) => {
  const parsed = masterResetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ValidationError", message: "The reset link or new password is invalid." });
    return;
  }
  try {
    const reset = await MasterAdminPasswordReset.findOne({
      tokenHash: hashResetToken(parsed.data.token),
      usedAt: null,
      expiresAt: { $gt: new Date() },
    });
    if (!reset) {
      res.status(400).json({ error: "InvalidToken", message: "This reset link is invalid or has expired." });
      return;
    }
    const settings = await getMasterAdminSettings();
    settings.passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await settings.save();
    reset.usedAt = new Date();
    await reset.save();
    await MasterAdminPasswordReset.deleteMany({ _id: { $ne: reset._id } });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not reset password" });
  }
});

// ─── Forgot Password ────────────────────────────────────────────────
const forgotSchema = z.object({
  email: z.string().email().max(200),
  note: z.string().max(500).optional(),
});

router.post("/forgot-password", async (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "ValidationError", message: "A valid email is required" });
    return;
  }
  const email = parsed.data.email.toLowerCase().trim();
  const note = parsed.data.note?.trim() || "";

  try {
    const masterSettings = await getMasterAdminSettings();
    if (email === masterSettings.email) {
      try {
        await sendMasterAdminResetEmail(req, masterSettings);
      } catch {
        // Keep this response generic so the endpoint does not reveal account state.
      }
      res.json({ ok: true, message: "If the account exists, reset instructions have been sent." });
      return;
    }

    const user = await HubUser.findOne({ email });

    // Always return generic success (no email enumeration), but only create
    // a request when a real user exists.
    if (user) {
      // Avoid duplicating an existing pending request for the same email.
      const existing = await PasswordResetRequest.findOne({ email, status: "pending" });
      if (!existing) {
        await PasswordResetRequest.create({
          email,
          hubUserId: user._id,
          name: user.name || "",
          role: user.role || "",
          note,
          status: "pending",
        });
      } else if (note) {
        existing.note = note;
        await existing.save();
      }
    }

    res.json({ ok: true, message: "If the account exists, your administrator has been notified." });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not submit request" });
  }
});

// ─── Master-Admin Password Reset Inbox ─────────────────────────────
router.get("/password-reset-requests", requireAuth as any, requireMasterAdmin as any, async (_req, res) => {
  try {
    const requests = await PasswordResetRequest.find({}).sort({ createdAt: -1 }).limit(200).lean();
    res.json({
      requests: requests.map((r: any) => ({
        id: String(r._id),
        email: r.email,
        name: r.name || "",
        role: r.role || "",
        note: r.note || "",
        status: r.status,
        createdAt: r.createdAt,
        resolvedAt: r.resolvedAt,
        resolvedByEmail: r.resolvedByEmail || "",
      })),
    });
  } catch {
    res.status(500).json({ error: "InternalError", message: "Could not load requests" });
  }
});

const resolveSchema = z.object({
  newPassword: z.string().min(6).max(200),
});

router.post(
  "/password-reset-requests/:id/resolve",
  requireAuth as any,
  requireMasterAdmin as any,
  async (req: AuthenticatedRequest, res) => {
    const parsed = resolveSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "ValidationError", message: "Password must be at least 6 characters" });
      return;
    }
    try {
      const request = await PasswordResetRequest.findById(req.params.id);
      if (!request) {
        res.status(404).json({ error: "NotFound", message: "Request not found" });
        return;
      }
      const user = await HubUser.findOne({ email: request.email });
      if (!user) {
        res.status(404).json({ error: "NotFound", message: "User no longer exists" });
        return;
      }
      user.password = await bcrypt.hash(parsed.data.newPassword, 10);
      await user.save();
      request.status = "resolved";
      request.resolvedAt = new Date();
      request.resolvedByEmail = req.admin?.email || "";
      await request.save();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "InternalError", message: "Could not reset password" });
    }
  }
);

router.post(
  "/password-reset-requests/:id/reject",
  requireAuth as any,
  requireMasterAdmin as any,
  async (req: AuthenticatedRequest, res) => {
    try {
      const request = await PasswordResetRequest.findById(req.params.id);
      if (!request) {
        res.status(404).json({ error: "NotFound", message: "Request not found" });
        return;
      }
      request.status = "rejected";
      request.resolvedAt = new Date();
      request.resolvedByEmail = req.admin?.email || "";
      await request.save();
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "InternalError", message: "Could not update request" });
    }
  }
);

router.delete(
  "/password-reset-requests/:id",
  requireAuth as any,
  requireMasterAdmin as any,
  async (req, res) => {
    try {
      await PasswordResetRequest.findByIdAndDelete(req.params.id);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "InternalError", message: "Could not delete request" });
    }
  }
);

export default router;
