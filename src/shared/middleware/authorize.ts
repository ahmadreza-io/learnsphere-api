import type { RequestHandler } from "express";
import type { AuthUser } from "@/modules/auth/auth.types.js";
import { ForbiddenError, UnAuthorizedError } from "../errors/app.error.js";

type UserRole = AuthUser["role"];

export function authorizeRoles(...allowedRoles: UserRole[]): RequestHandler {
  if (allowedRoles.length === 0) {
    throw new Error("authorizeRoles requires at least one allowed role.");
  }

  return (req, _res, next) => {
    // Authentication must have populated req.auth first.
    if (!req.auth) {
      return next(new UnAuthorizedError("Authentication required"));
    }

    // The user is authenticated, but their role is not permitted.
    if (!allowedRoles.includes(req.auth.role)) {
      return next(
        new ForbiddenError("You do not have permission to perform this action"),
      );
    }

    return next();
  };
}
