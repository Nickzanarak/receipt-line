import { defineConfig } from "drizzle-kit";
import { adminLogin } from "./scripts/online/settings";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  casing: "snake_case",
  // Only for migrations. This login can change tables and read every customer.
  dbCredentials: adminLogin(process.env.DATABASE_ADMIN_URL ?? ""),
});
