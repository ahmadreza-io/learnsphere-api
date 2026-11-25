import { SignJWT } from "jose";

import type { AuthUser } from "./auth.types.js";

import {
  ACCESS_TOKEN_TTL,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_AUDIENCE,
  accessTokenKey,
} from "./auth.constants.js";

type AccessTokenPayload = Pick<AuthUser, "id" | "role">;

export async function generateAccessToken(
  user: AccessTokenPayload,
): Promise<string> {
  return new SignJWT({ role: user.role })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(user.id)
    .setIssuer(ACCESS_TOKEN_ISSUER)
    .setAudience(ACCESS_TOKEN_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(accessTokenKey);
}
