import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { refreshTokens } from "../../../src/shared/db/schema/refresh-tokens.schema.js";
import { sessions } from "../../../src/shared/db/schema/sessions.schema.js";
import { REFRESH_TOKEN_COOKIE_NAME } from "../../../src/modules/auth/auth.cookies.js";
import { hashRefreshToken } from "../../../src/modules/auth/refresh-token.utils.js";

const AUTH_URL = "/api/v1/auth";
const TEST_PASSWORD = "StrongPassword123!";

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

function findRefreshCookieHeader(
  setCookieHeader: string[] | string | undefined,
): string | undefined {
  const cookies = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];

  return cookies.find((value) =>
    value.startsWith(`${REFRESH_TOKEN_COOKIE_NAME}=`),
  );
}

async function createLoginCookie(): Promise<string> {
  const email = `logout-${randomUUID()}@example.com`;

  const registerResponse = await request(app)
    .post(`${AUTH_URL}/register`)
    .send({
      name: "Logout Test User",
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

describe("POST /api/v1/auth/logout", () => {
  it("should revoke the session associated with the refresh-token cookie", async () => {
    const cookie = await createLoginCookie();
    const refreshToken = getRawRefreshToken(cookie);

    // No Authorization header is sent.
    const response = await request(app)
      .post(`${AUTH_URL}/logout`)
      .set("Cookie", cookie);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Logout successful",
      data: null,
    });

    const [tokenRecord] = await db
      .select({
        sessionId: refreshTokens.sessionId,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashRefreshToken(refreshToken)))
      .limit(1);

    expect(tokenRecord).toBeDefined();

    const [sessionRecord] = await db
      .select({
        revokedAt: sessions.revokedAt,
      })
      .from(sessions)
      .where(eq(sessions.id, tokenRecord!.sessionId))
      .limit(1);

    expect(sessionRecord?.revokedAt).toBeInstanceOf(Date);
  });

  it("should clear the refresh-token cookie after logout", async () => {
    const cookie = await createLoginCookie();

    const response = await request(app)
      .post(`${AUTH_URL}/logout`)
      .set("Cookie", cookie);

    const clearedCookie = findRefreshCookieHeader(
      response.headers["set-cookie"],
    );

    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toContain(`${REFRESH_TOKEN_COOKIE_NAME}=;`);
    expect(clearedCookie).toContain("Path=/api/v1/auth");
    expect(clearedCookie?.toLowerCase()).toContain("expires=");
  });

  it("should succeed when the refresh-token cookie is missing", async () => {
    const response = await request(app).post(`${AUTH_URL}/logout`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const clearedCookie = findRefreshCookieHeader(
      response.headers["set-cookie"],
    );

    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toContain(`${REFRESH_TOKEN_COOKIE_NAME}=;`);
  });

  it("should succeed when the refresh token is unknown", async () => {
    const response = await request(app)
      .post(`${AUTH_URL}/logout`)
      .set("Cookie", `${REFRESH_TOKEN_COOKIE_NAME}=unknown-token`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
  });

  it("should be idempotent when the same session is logged out twice", async () => {
    const cookie = await createLoginCookie();
    const refreshToken = getRawRefreshToken(cookie);

    const firstResponse = await request(app)
      .post(`${AUTH_URL}/logout`)
      .set("Cookie", cookie);

    expect(firstResponse.status).toBe(200);

    const [tokenRecord] = await db
      .select({
        sessionId: refreshTokens.sessionId,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashRefreshToken(refreshToken)))
      .limit(1);

    expect(tokenRecord).toBeDefined();

    const [firstSessionRecord] = await db
      .select({
        revokedAt: sessions.revokedAt,
      })
      .from(sessions)
      .where(eq(sessions.id, tokenRecord!.sessionId))
      .limit(1);

    const secondResponse = await request(app)
      .post(`${AUTH_URL}/logout`)
      .set("Cookie", cookie);

    expect(secondResponse.status).toBe(200);

    const [secondSessionRecord] = await db
      .select({
        revokedAt: sessions.revokedAt,
      })
      .from(sessions)
      .where(eq(sessions.id, tokenRecord!.sessionId))
      .limit(1);

    expect(secondSessionRecord?.revokedAt?.getTime()).toBe(
      firstSessionRecord?.revokedAt?.getTime(),
    );
  });

  it("should reject refresh attempts after logout", async () => {
    const cookie = await createLoginCookie();

    const logoutResponse = await request(app)
      .post(`${AUTH_URL}/logout`)
      .set("Cookie", cookie);

    expect(logoutResponse.status).toBe(200);

    const refreshResponse = await request(app)
      .post(`${AUTH_URL}/refresh`)
      .set("Cookie", cookie);

    expect(refreshResponse.status).toBe(401);
  });
});
