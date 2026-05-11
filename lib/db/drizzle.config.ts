import { defineConfig } from "drizzle-kit";
import path from "path";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL, ensure the database is provisioned");
}

function getConnectionUrl(): string {
  const base = process.env.DATABASE_URL!;
  const override = process.env.APP_DATABASE;
  if (!override) return base;
  const url = new URL(base);
  url.pathname = "/" + override;
  return url.toString();
}

export default defineConfig({
  schema: path.join(__dirname, "./src/schema/index.ts"),
  dialect: "postgresql",
  dbCredentials: {
    url: getConnectionUrl(),
  },
});
