import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { refreshTokens } from "../../../src/shared/db/schema/refresh-tokens.schema.js";
import { sessions } from "../../../src/shared/db/schema/sessions.schema.js";
import { hashRefreshToken } from "../../../src/modules/auth/refresh-token.utils.js";
import { REFRESH_TOKEN_COOKIE_NAME } from "../../../src/modules/auth/auth.cookies.js";

const AUTH_URL = "/api/v1/auth";
const TEST_PASSWORD = "StrongPassword123!";

/**
 * Extracts the refresh-token cookie from a Set-Cookie response header.
 * Returns only the name=value pair, which is suitable for a Cookie request header.
 */
function getRefreshCookie(
  setCookieHeader: string[] | string | undefined,
): string {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];

  const cookie = cookies.find((value) =>
    value.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`),
  );

  const cookiePair = cookie?.split(";")[0];

  if (!cookiePair) {
    throw new Error("Refresh-token cookie was not returned");
  }

  return cookiePair;
}

function getRawRefreshToken(cookiePair: string): string {
  const prefix = `${REFRESH_TOKEN_COOKIE_NAME}=`;

  if (!cookiePair.startsWith(prefix)) {
    throw new Error("Invalid refresh-token cookie");
  }

  return cookiePair.slice(prefix.length);
}

/**
 * Creates a user and logs in.
 * Returns the refresh-token cookie issued by the login endpoint.
 */
async function createLoginCookie(): Promise<string> {
  const email = `refresh-${randomUUID()}@example.com`;

  const registerResponse = await request(app)
    .post(`${AUTH_URL}/register`)
    .send({
      name: "Refresh Test User",
      email,
      password: TEST_PASSWORD,
    });

  expect(registerResponse.status).toBe(201);

  const loginResponse = await request(app).post(`${AUTH_URL}/login`).send({
    email,
    password: TEST_PASSWORD,
  });

  expect(loginResponse.status).toBe(200);

  return getRefreshCookie(loginResponse.headers["set-cookie"]);
}

async function refreshWithCookie(cookie: string) {
  return request(app).post(`${AUTH_URL}/refresh`).set("Cookie", cookie);
}

describe("POST /api/v1/auth/refresh", () => {
  it("should rotate the refresh token and return a new access token", async () => {
    const oldCookie = await createLoginCookie();
    const oldRefreshToken = getRawRefreshToken(oldCookie);

    const response = await refreshWithCookie(oldCookie);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(typeof response.body.data.accessToken).toBe("string");

    const newCookie = getRefreshCookie(response.headers["set-cookie"]);
    const newRefreshToken = getRawRefreshToken(newCookie);

    expect(newRefreshToken).not.toBe(oldRefreshToken);

    // The previous token must be marked as used.
    const [oldTokenRecord] = await db
      .select({ usedAt: refreshTokens.usedAt })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashRefreshToken(oldRefreshToken)))
      .limit(1);

    expect(oldTokenRecord?.usedAt).toBeInstanceOf(Date);

    // The new token must be stored as a hash.
    const [newTokenRecord] = await db
      .select({ id: refreshTokens.id })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashRefreshToken(newRefreshToken)))
      .limit(1);

    expect(newTokenRecord).toBeDefined();

    // Verify the cookie security attributes.
    const setCookieHeader = response.headers["set-cookie"];
    const cookies = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : [setCookieHeader];

    const newSetCookie = cookies.find((value) =>
      value.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`),
    );

    expect(newSetCookie).toContain("HttpOnly");
    expect(newSetCookie).toContain("SameSite=Lax");
    expect(newSetCookie).toContain("Path=/api/v1/auth");
  });

  it("should reject a request without a refresh-token cookie", async () => {
    const response = await request(app).post(`${AUTH_URL}/refresh`);

    expect(response.status).toBe(401);
  });

  it("should reject an invalid refresh token", async () => {
    const response = await request(app)
      .post(`${AUTH_URL}/refresh`)
      .set("Cookie", `${REFRESH_TOKEN_COOKIE_NAME}=invalid-token`);

    expect(response.status).toBe(401);
  });

  it("should revoke the session when an already-used refresh token is reused", async () => {
    const oldCookie = await createLoginCookie();
    const oldRefreshToken = getRawRefreshToken(oldCookie);

    // First use: valid rotation.
    const firstRefreshResponse = await refreshWithCookie(oldCookie);

    expect(firstRefreshResponse.status).toBe(200);

    // Second use: replay of the old refresh token.
    const replayResponse = await refreshWithCookie(oldCookie);

    expect(replayResponse.status).toBe(401);

    // Find the session associated with the reused token.
    const [tokenRecord] = await db
      .select({ sessionId: refreshTokens.sessionId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashRefreshToken(oldRefreshToken)))
      .limit(1);

    expect(tokenRecord).toBeDefined();

    const [sessionRecord] = await db
      .select({ revokedAt: sessions.revokedAt })
      .from(sessions)
      .where(eq(sessions.id, tokenRecord!.sessionId))
      .limit(1);

    expect(sessionRecord?.revokedAt).toBeInstanceOf(Date);
  });

  it("should reject the new refresh token after its session has been revoked", async () => {
    const oldCookie = await createLoginCookie();

    // Rotate A into B.
    const firstRefreshResponse = await refreshWithCookie(oldCookie);

    expect(firstRefreshResponse.status).toBe(200);

    const newCookie = getRefreshCookie(
      firstRefreshResponse.headers["set-cookie"],
    );

    // Reuse A. This should revoke the entire session.
    const replayResponse = await refreshWithCookie(oldCookie);

    expect(replayResponse.status).toBe(401);

    // B belongs to the revoked session, so it must also fail.
    const newTokenResponse = await refreshWithCookie(newCookie);

    expect(newTokenResponse.status).toBe(401);
  });
});
