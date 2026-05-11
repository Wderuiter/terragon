import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

function getConnectionUrl(): string {
  const base = process.env.DATABASE_URL!;
  const override = process.env.APP_DATABASE;
  if (!override) return base;
  const url = new URL(base);
  url.pathname = "/" + override;
  return url.toString();
}

const connectionUrl = getConnectionUrl();
export const pool = new Pool({ connectionString: connectionUrl });
export const db = drizzle(pool, { schema });

export * from "./schema";
