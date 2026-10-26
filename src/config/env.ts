import "dotenv/config";
import { z } from "zod";

const secretSchema = z
  .string()
  .min(32, "Secret must contain at least 32 characters");

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce.number().int().max(65535).default(3000),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine((value) => {
      try {
        const url = new URL(value);
        return url.protocol === "postgres" || url.protocol === "postgresql";
      } catch {
        return false;
      }
    }, "DATABASE_URL must be a valid PostgreSQL connection URL"),

  ACCESS_TOKEN_SECRET: secretSchema,
  REFRESH_TOKEN_SECRET: secretSchema,
  ACCESS_TOKEN_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_EXPIRES_IN: z.string().default("7d"),
});

export const env = envSchema.parse(process.env);
