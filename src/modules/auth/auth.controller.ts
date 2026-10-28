import type { RequestHandler } from "express";
import { registerSchema } from "./auth.schema.js";
import { authService } from "./auth.service.js";
import type { ApiResponse } from "@/shared/types/api-response.js";
import type { AuthUser } from "./auth.types.js";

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
