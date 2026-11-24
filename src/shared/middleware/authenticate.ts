import type { RequestHandler } from "express";
import { jwtVerify, type JWTPayload } from "jose";
import { accessTokenKey } from "@/modules/auth/auth.constants.js";
import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
} from "../../modules/auth/auth.constants.js";
import { UnAuthorizedError } from "../errors/app.error.js";
import type { AuthUser } from "@/modules/auth/auth.types.js";

function isUserRole(value: unknown): value is AuthUser["role"] {
  return value === "student" || value === "instructor" || value === "admin";
}

export const authenticate: RequestHandler = async (req, _res, next) => {
  // 1. Extract the Bearer token from the Authorization header.
  const authorization = req.get("authorization");
  const match = authorization?.match(/^Bearer\s+(\S+)\s*$/i);
  const token = match?.[1];

  if (!token) {
    throw new UnAuthorizedError("Authentication required");
  }

  // 2. Verify the token's signature and standard claims.
  let payload: JWTPayload;
  try {
    const result = await jwtVerify(token, accessTokenKey, {
      algorithms: ["HS256"],
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      typ: "JWT",
      requiredClaims: ["sub", "iat", "exp", "role"],
    });

    payload = result.payload;
  } catch (error) {
    throw new UnAuthorizedError("Invalid or expired access token");
  }

  // 3. Validate the claims our application expects.
  if (
    typeof payload.sub !== "string" ||
    payload.sub.length === 0 ||
    !isUserRole(payload.role)
  ) {
    throw new UnAuthorizedError("Invalid or expired access token");
  }

  // 4. Attach verified identity information to the request.
  req.auth = {
    userId: payload.sub,
    role: payload.role,
  };

  return next();
};
