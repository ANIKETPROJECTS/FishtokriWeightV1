import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import path from "node:path";
import fs from "node:fs";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
const MAX_JSON_ARRAY_ITEMS = 1_000;
const MAX_JSON_DEPTH = 32;

function containsOversizedStructure(value: unknown, depth = 0): boolean {
  if (depth > MAX_JSON_DEPTH) return true;
  if (Array.isArray(value)) {
    return value.length > MAX_JSON_ARRAY_ITEMS ||
      value.some((item) => containsOversizedStructure(item, depth + 1));
  }
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>)
      .some((item) => containsOversizedStructure(item, depth + 1));
  }
  return false;
}

app.use(
  pinoHttp({
    logger,
    // Request/access logs are intentionally disabled. Route-level error
    // handling still uses req.log.error when a request fails.
    autoLogging: false,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb", parameterLimit: 1_000 }));
app.use(express.text());
app.use((req, res, next) => {
  if (containsOversizedStructure(req.body)) {
    res.status(413).json({ error: "PayloadTooLarge", message: "Request arrays or nesting exceed the supported limits." });
    return;
  }
  next();
});

app.use("/api", router);

// Serve locally uploaded images from <project-root>/Images/
// Works in both dev (Replit) and production (VPS) since cwd is the project root in both.
const imagesDir = path.join(process.cwd(), "Images");
fs.mkdirSync(imagesDir, { recursive: true });
app.use("/images", express.static(imagesDir));

// In production, serve the React frontend from the built dist folder.
// The path is resolved relative to the process working directory (cwd in ecosystem.config.cjs).
if (process.env["NODE_ENV"] === "production") {
  const frontendDist = path.resolve(process.cwd(), "artifacts/fishtokri-admin/dist/public");
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    // All non-API routes fall through to React's index.html for client-side routing.
    // Express 5 requires explicit wildcard syntax — "/*" is invalid, use a catch-all middleware instead.
    app.use((_req, res) => {
      res.sendFile(path.join(frontendDist, "index.html"));
    });
  }
}

export default app;
