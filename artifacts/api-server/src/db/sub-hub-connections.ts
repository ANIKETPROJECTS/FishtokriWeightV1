import mongoose from "mongoose";
import { logger } from "../lib/logger.js";

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI must be set.");
}

const BASE_URI = process.env.MONGODB_URI;
type ConnectedConnection = mongoose.Connection & {
  db: NonNullable<mongoose.Connection["db"]>;
};

const connectionCache = new Map<string, ConnectedConnection>();

function buildUri(dbName: string): string {
  const url = new URL(BASE_URI);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export async function getSubHubDbConnection(dbName: string): Promise<ConnectedConnection> {
  if (connectionCache.has(dbName)) {
    const conn = connectionCache.get(dbName)!;
    if (conn.readyState === 1) return conn;
    connectionCache.delete(dbName);
  }
  const uri = buildUri(dbName);
  const conn = await mongoose.createConnection(uri).asPromise();
  if (!conn.db) {
    await conn.close();
    throw new Error(`MongoDB connection for "${dbName}" opened without a database handle.`);
  }
  const connectedConn = conn as ConnectedConnection;
  connectionCache.set(dbName, connectedConn);
  return connectedConn;
}

export function generateDbName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9_]/g, "");
}

export async function dropSubHubDb(dbName: string): Promise<void> {
  if (!dbName) return;
  try {
    const conn = await getSubHubDbConnection(dbName);
    await conn.dropDatabase();
    await conn.close();
    connectionCache.delete(dbName);
  } catch (err) {
    logger.error({ err, dbName }, "Failed to drop sub hub DB");
    throw err;
  }
}
