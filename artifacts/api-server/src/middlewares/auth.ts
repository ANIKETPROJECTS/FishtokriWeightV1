import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = (() => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET must be set.");
  return secret;
})();

export interface AuthenticatedRequest extends Request<Record<string, string>> {
  admin?: {
    adminId: string;
    email: string;
    name?: string;
    role?: string;
    rememberMe?: boolean;
  };
}

const SESSION_COOKIE = "fishtokri_session";

function cookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

export function getAuthenticatedAdmin(req: Request): AuthenticatedRequest["admin"] | null {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const token = bearerToken || cookieValue(req.headers.cookie, SESSION_COOKIE);
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (
      typeof decoded === "string" ||
      typeof decoded.adminId !== "string" ||
      typeof decoded.email !== "string" ||
      typeof decoded.rememberMe !== "boolean"
    ) return null;
    return {
      adminId: decoded.adminId,
      email: decoded.email,
      name: typeof decoded.name === "string" ? decoded.name : undefined,
      role: typeof decoded.role === "string" ? decoded.role : undefined,
      rememberMe: decoded.rememberMe === true,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    res.status(401).json({ error: "Unauthorized", message: "Authentication required" });
    return;
  }
  req.admin = admin;
  next();
}

export { SESSION_COOKIE };

export function requireMasterAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.admin?.role !== "master_admin") {
    res.status(403).json({ error: "Forbidden", message: "Master Admin access required" });
    return;
  }
  next();
}
