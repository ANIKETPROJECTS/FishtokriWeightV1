import { Router, type IRouter } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs";
import { requireAuth } from "../middlewares/auth.js";

const router: IRouter = Router();
router.use(requireAuth as any);

const uploadFolders = {
  uploads: path.resolve(process.cwd(), "Images", "uploads"),
  "fishtokri/recipes": path.resolve(process.cwd(), "Images", "fishtokri", "recipes"),
  "fishtokri/products": path.resolve(process.cwd(), "Images", "fishtokri", "products"),
  "fishtokri/categories": path.resolve(process.cwd(), "Images", "fishtokri", "categories"),
  "fishtokri/combos": path.resolve(process.cwd(), "Images", "fishtokri", "combos"),
  "fishtokri/banners": path.resolve(process.cwd(), "Images", "fishtokri", "banners"),
  "fishtokri/super-hubs": path.resolve(process.cwd(), "Images", "fishtokri", "super-hubs"),
  "fishtokri/sub-hubs": path.resolve(process.cwd(), "Images", "fishtokri", "sub-hubs"),
  "fishtokri/vendors": path.resolve(process.cwd(), "Images", "fishtokri", "vendors"),
} as const;
type UploadFolder = keyof typeof uploadFolders;
const imageExtensions: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

function requestedFolder(value: unknown): UploadFolder | null {
  const folder = value === undefined ? "uploads" : value;
  return typeof folder === "string" && Object.hasOwn(uploadFolders, folder)
    ? folder as UploadFolder
    : null;
}

/**
 * Images are stored at <project-root>/Images/<folder>/<timestamp>-<random>.<ext>
 * and served statically at /images/<folder>/... by app.ts
 */
const storage = multer.diskStorage({
  destination(req, _file, cb) {
    const folder = requestedFolder(req.query.folder);
    if (!folder) {
      cb(new Error("Invalid upload folder"), "");
      return;
    }
    const dest = uploadFolders[folder];
    fs.mkdirSync(dest, { recursive: true });
    cb(null, dest);
  },
  filename(_req, file, cb) {
    const ext = imageExtensions[file.mimetype] || ".jpg";
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    cb(null, name);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (Object.hasOwn(imageExtensions, file.mimetype)) cb(null, true);
    else cb(new Error("Only PNG, JPEG, and WebP images are allowed"));
  },
});

router.post("/", (req, res, next) => {
  if (!requestedFolder(req.query.folder)) {
    res.status(400).json({ error: "ValidationError", message: "Invalid upload folder" });
    return;
  }
  next();
}, upload.single("image"), (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: "ValidationError", message: "No image file provided" });
      return;
    }

    const folder = requestedFolder(req.query.folder)!;
    const relativePath = `/images/${folder}/${req.file.filename}`;

    // If BASE_URL is set (e.g. on VPS: "http://187.127.174.48:3015"), return an
    // absolute URL so other apps can use it directly without any proxy/nginx config.
    const baseUrl = (process.env.BASE_URL || "").replace(/\/$/, "");
    const url = baseUrl ? `${baseUrl}${relativePath}` : relativePath;

    req.log.info({ url, size: req.file.size }, "Image saved to local storage");
    res.json({ url });
  } catch (err: any) {
    req.log.error({ err }, "Failed to save image");
    res.status(500).json({ error: "UploadError", message: err.message || "Failed to save image" });
  }
});

export default router;
