import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  casing: "snake_case",
  // Only for migrations. This login can change tables and read every customer.
  dbCredentials: { url: process.env.DATABASE_ADMIN_URL ?? "" },
});
