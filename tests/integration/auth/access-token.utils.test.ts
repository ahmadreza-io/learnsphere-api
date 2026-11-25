import { describe, expect, it } from "vitest";
import { jwtVerify } from "jose";

import { generateAccessToken } from "../../../src/modules/auth/access-token.utils";

import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  accessTokenKey,
} from "../../../src/modules/auth/auth.constants.js";

describe("generateAccessToken", () => {
  it("generates a valid JWT with the expected claims", async () => {
    const user = {
      id: "550e8400-e29b-41d4-a716-446655440000",
      role: "student" as const,
    };

    const token = await generateAccessToken(user);

    const { payload, protectedHeader } = await jwtVerify(
      token,
      accessTokenKey,
      {
        algorithms: ["HS256"],
        issuer: ACCESS_TOKEN_ISSUER,
        audience: ACCESS_TOKEN_AUDIENCE,
      },
    );

    expect(protectedHeader.alg).toBe("HS256");
    expect(protectedHeader.typ).toBe("JWT");

    expect(payload.sub).toBe(user.id);
    expect(payload.role).toBe(user.role);
    expect(payload.iss).toBe(ACCESS_TOKEN_ISSUER);
    expect(payload.aud).toBe(ACCESS_TOKEN_AUDIENCE);
  });

  it("sets an expiration approximately 15 minutes after issuance", async () => {
    const token = await generateAccessToken({
      id: "550e8400-e29b-41d4-a716-446655440000",
      role: "student",
    });

    const { payload } = await jwtVerify(token, accessTokenKey);

    expect(payload.iat).toBeDefined();
    expect(payload.exp).toBeDefined();

    const tokenLifetime = payload.exp! - payload.iat!;

    // Allow a one-second difference due to timestamp rounding.
    expect(tokenLifetime).toBeGreaterThanOrEqual(899);
    expect(tokenLifetime).toBeLessThanOrEqual(901);
  });
});
