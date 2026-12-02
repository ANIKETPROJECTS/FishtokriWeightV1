import mongoose from "mongoose";

if (!process.env.MONGODB_URI) {
  throw new Error("MONGODB_URI must be set.");
}

const BASE_URI = process.env.MONGODB_URI;

type ConnectedCustomersConnection = mongoose.Connection & {
  db: NonNullable<mongoose.Connection["db"]>;
};

let customersConn: ConnectedCustomersConnection | null = null;

function buildUri(dbName: string): string {
  const url = new URL(BASE_URI);
  url.pathname = `/${dbName}`;
  return url.toString();
}

export async function getCustomersConnection(): Promise<ConnectedCustomersConnection> {
  if (customersConn && customersConn.readyState === 1) return customersConn;
  const uri = buildUri("customers");
  const conn = await mongoose.createConnection(uri).asPromise();
  if (!conn.db) {
    await conn.close();
    throw new Error('MongoDB connection for "customers" opened without a database handle.');
  }
  customersConn = conn as ConnectedCustomersConnection;
  return customersConn;
}
