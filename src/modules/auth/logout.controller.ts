import type { RequestHandler } from "express";
import type { ApiResponse } from "@/shared/types/api-response.js";

import {
  REFRESH_TOKEN_COOKIE_NAME,
  refreshTokenCookieClearOptions,
} from "./auth.cookies.js";

import { logoutService } from "./logout.service.js";

import { UnAuthorizedError } from "@/shared/errors/app.error.js";

export const logoutController: RequestHandler = async (req, res) => {
  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];

  if (typeof refreshToken === "string" && refreshToken.length > 0) {
    await logoutService.logout(refreshToken);
  }

  // Clear the browser's refresh-token cookie.

  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, refreshTokenCookieClearOptions);

  const response: ApiResponse<null> = {
    success: true,
    message: "Logout successful",
    data: null,
  };

  return res.status(200).json(response);
};

export const logoutAllController: RequestHandler = async (req, res) => {
  if (!req.auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  await logoutService.logoutAll(req.auth.userId);

  // Clear the refresh-token cookie on this browser.
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, refreshTokenCookieClearOptions);

  const response: ApiResponse<null> = {
    success: true,
    message: "Logged out from all devices successfully",
    data: null,
  };

  return res.status(200).json(response);
};
