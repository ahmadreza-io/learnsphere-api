import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { sessions } from "../../../src/shared/db/schema/sessions.schema.js";
import { REFRESH_TOKEN_COOKIE_NAME } from "../../../src/modules/auth/auth.cookies.js";

const AUTH_URL = "/api/v1/auth";
const TEST_PASSWORD = "StrongPassword123!";

type TestUser = {
  id: string;
  email: string;
};

type TestLogin = {
  accessToken: string;
  refreshCookie: string;
};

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

async function createUser(label: string): Promise<TestUser> {
  const email = `logout-all-${label}-${randomUUID()}@example.com`;

  const response = await request(app)
    .post(`${AUTH_URL}/register`)
    .send({
      name: `Logout All ${label}`,
      email,
      password: TEST_PASSWORD,
    });

  expect(response.status).toBe(201);

  return {
    id: response.body.data.user.id,
    email,
  };
}

async function loginUser(email: string): Promise<TestLogin> {
  const response = await request(app).post(`${AUTH_URL}/login`).send({
    email,
    password: TEST_PASSWORD,
  });

  expect(response.status).toBe(200);

  return {
    accessToken: response.body.data.accessToken,
    refreshCookie: getRefreshCookie(response.headers["set-cookie"]),
  };
}

describe("POST /api/v1/auth/logout-all", () => {
  it("should revoke all sessions belonging to the authenticated user only", async () => {
    // User A logs in from two different devices.
    const userA = await createUser("user-a");

    const userADevice1 = await loginUser(userA.email);
    const userADevice2 = await loginUser(userA.email);

    // User B has a separate active session.
    const userB = await createUser("user-b");
    const userBDevice = await loginUser(userB.email);

    // User A requests logout from all devices.
    const response = await request(app)
      .post(`${AUTH_URL}/logout-all`)
      .set("Authorization", `Bearer ${userADevice1.accessToken}`)
      .set("Cookie", userADevice1.refreshCookie);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      message: "Logged out from all devices successfully",
      data: null,
    });

    // The current browser's refresh-token cookie must be cleared.
    const clearedCookie = findRefreshCookieHeader(
      response.headers["set-cookie"],
    );

    expect(clearedCookie).toBeDefined();
    expect(clearedCookie).toContain(`${REFRESH_TOKEN_COOKIE_NAME}=;`);
    expect(clearedCookie).toContain("Path=/api/v1/auth");

    // Both of User A's sessions must be revoked.
    const userASessions = await db
      .select({
        revokedAt: sessions.revokedAt,
      })
      .from(sessions)
      .where(eq(sessions.userId, userA.id));

    expect(userASessions).toHaveLength(2);
    expect(
      userASessions.every((session) => session.revokedAt instanceof Date),
    ).toBe(true);

    // User B's session must remain active.
    const userBSessions = await db
      .select({
        revokedAt: sessions.revokedAt,
      })
      .from(sessions)
      .where(eq(sessions.userId, userB.id));

    expect(userBSessions).toHaveLength(1);
    expect(userBSessions[0]?.revokedAt).toBeNull();

    // Both of User A's old refresh tokens must now be rejected.
    const userADevice1Refresh = await request(app)
      .post(`${AUTH_URL}/refresh`)
      .set("Cookie", userADevice1.refreshCookie);

    const userADevice2Refresh = await request(app)
      .post(`${AUTH_URL}/refresh`)
      .set("Cookie", userADevice2.refreshCookie);

    expect(userADevice1Refresh.status).toBe(401);
    expect(userADevice2Refresh.status).toBe(401);

    // User B must still be able to refresh their session.
    const userBRefresh = await request(app)
      .post(`${AUTH_URL}/refresh`)
      .set("Cookie", userBDevice.refreshCookie);

    expect(userBRefresh.status).toBe(200);
  });

  it("should reject requests without a valid access token", async () => {
    const response = await request(app).post(`${AUTH_URL}/logout-all`);

    expect(response.status).toBe(401);
  });
});
