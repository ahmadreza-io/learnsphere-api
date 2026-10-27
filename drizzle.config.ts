/// <reference types="node" />

import "dotenv/config";
import { defineConfig } from "drizzle-kit";

import { databaseUrlSchema } from "./src/config/database-url.schema.js";

const databaseUrl = databaseUrlSchema.parse(process.env.DATABASE_URL);

export default defineConfig({
  schema: "./src/shared/db/schema/*.schema.ts",
  out: "./drizzle/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: databaseUrl,
  },
  verbose: true,
  strict: true,
});
