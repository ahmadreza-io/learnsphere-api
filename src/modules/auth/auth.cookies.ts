import type { CookieOptions } from "express";

import { SESSION_TTL_MS } from "./auth.constants.js";

export const REFRESH_TOKEN_COOKIE_NAME = "refresh_token";
export const REFRESH_TOKEN_COOKIE_PATH = "/api/v1/auth";

export const refreshTokenCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: REFRESH_TOKEN_COOKIE_PATH,
  maxAge: SESSION_TTL_MS,
};
