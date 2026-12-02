import "dotenv/config";
import { z } from "zod";
import { databaseUrlSchema } from "./database-url.schema.js";


const secretSchema = z
  .string()
  .min(32, "Secret must contain at least 32 characters");

const corsOriginsSchema = z
  .string()
  .default("http://localhost:5173")
  .transform((value) =>
    value
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .refine(
    (origins) =>
      origins.length > 0 &&
      origins.every((origin) => {
        try {
          const url = new URL(origin);

          return (
            (url.protocol === "http:" || url.protocol === "https:") &&
            url.origin === origin
          );
        } catch {
          return false;
        }
      }),
    "CORS_ORIGINS must contain valid origins without paths or trailing slashes",
  );


const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number().int().max(65535).default(3000),

  DATABASE_URL: databaseUrlSchema,

  ACCESS_TOKEN_SECRET: secretSchema,

  ACCESS_TOKEN_EXPIRES_IN: z.string().default("15m"),

  CORS_ORIGIN: corsOriginsSchema,
});

export const env = envSchema.parse(process.env);
