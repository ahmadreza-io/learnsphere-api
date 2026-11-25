import type { RequestHandler } from "express";
import { registerSchema } from "./auth.schema.js";
import { authService } from "./auth.service.js";
import type { ApiResponse } from "@/shared/types/api-response.js";
import type { AuthContext, AuthUser } from "./auth.types.js";
import { loginSchema } from "./auth.schema.js";
import { UnAuthorizedError } from "@/shared/errors/app.error.js";
import {
  REFRESH_TOKEN_COOKIE_NAME,
  refreshTokenCookieOptions,
} from "./auth.cookies.js";

export const registerController: RequestHandler = async (req, res) => {
  // 1. Validate and normalize the incoming request.

  const input = registerSchema.parse(req.body);

  // 2. Delegate business logic to the service.
  const user = await authService.register(input);

  // 3. Construct the successful response.
  const response: ApiResponse<{ user: AuthUser }> = {
    success: true,
    message: "Registration successful",
    data: { user },
  };

  return res.status(201).json(response);
};

export const loginController: RequestHandler = async (req, res) => {
  const input = loginSchema.parse(req.body);

  const result = await authService.login(input);

  // Send the refresh token through an HttpOnly cookie.

  res.cookie(
    REFRESH_TOKEN_COOKIE_NAME,
    result.refreshToken,
    refreshTokenCookieOptions,
  );

  const response: ApiResponse<{
    user: AuthUser;
    accessToken: string;
  }> = {
    success: true,
    message: "Login successful",
    data: {
      user: result.user,
      accessToken: result.accessToken,
    },
  };

  //  Return only the public login data.

  return res.status(200).json(response);
};

export const meController: RequestHandler = (req, res) => {
  const auth = req.auth;

  if (!auth) {
    throw new UnAuthorizedError("Authentication required");
  }

  const response: ApiResponse<AuthContext> = {
    success: true,
    message: "Authenticated user retrieved successfully",
    data: auth,
  };

  return res.status(200).json(response);
};
