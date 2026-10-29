import { env } from "../../config/env.js";

export const ACCESS_TOKEN_ISSUER = "learnsphere-api";
export const ACCESS_TOKEN_AUDIENCE = "learnsphere-client";
export const ACCESS_TOKEN_TTL = "15m";

export const accessTokenKey = new TextEncoder().encode(env.ACCESS_TOKEN_SECRET);
