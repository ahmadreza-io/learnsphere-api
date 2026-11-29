import type { RequestHandler } from "express";
import type { ApiResponse } from "@/shared/types/api-response.js";

import {
  REFRESH_TOKEN_COOKIE_NAME,
  refreshTokenCookieClearOptions,
} from "./auth.cookies.js";

import { logoutService } from "./logout.service.js";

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
