import type { RequestHandler } from "express";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";
import { refreshService } from "./refresh.service.js";
import {
  REFRESH_TOKEN_COOKIE_NAME,
  refreshTokenCookieOptions,
} from "./auth.cookies.js";

export const refreshController: RequestHandler = async (req, res) => {
  const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];

  if (typeof refreshToken !== "string" || !refreshToken) {
    throw new UnAuthorizedError("Invalid or expired refresh token");
  }

  const result = await refreshService.refresh(refreshToken);

  const remainingSessionLifetime =
    result.sessionExpiresAt.getTime() - Date.now();

  res.cookie(REFRESH_TOKEN_COOKIE_NAME, result.refreshToken, {
    ...refreshTokenCookieOptions,
    maxAge: Math.max(0, remainingSessionLifetime),
  });

  return res.status(200).json({
    success: true,
    message: "Access token refreshed successfully",
    data: {
      accessToken: result.accessToken,
    },
  });
};
