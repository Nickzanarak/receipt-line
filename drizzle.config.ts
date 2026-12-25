import { defineConfig } from "drizzle-kit";
import { withTls } from "./scripts/online/settings";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  casing: "snake_case",
  // Only for migrations. This login can change tables and read every customer.
  dbCredentials: { url: withTls(process.env.DATABASE_ADMIN_URL ?? "") },
});
