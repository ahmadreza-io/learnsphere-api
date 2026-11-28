import { env } from "../../config/env.js";

export const ACCESS_TOKEN_ISSUER = "learnsphere-api";
export const ACCESS_TOKEN_AUDIENCE = "learnsphere-client";
export const ACCESS_TOKEN_TTL = env.ACCESS_TOKEN_EXPIRES_IN;

export const accessTokenKey = new TextEncoder().encode(env.ACCESS_TOKEN_SECRET);

// This represents 15 days in milliseconds.
export const SESSION_TTL_MS = 15 * 24 * 60 * 60 * 1000;
