import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../../../src/app.js";

const AUTH_URL = "/api/v1/auth";
const TEST_PASSWORD = "StrongPassword123!";

// Use different IPs to isolate each test's rate-limit counter.
function createTestIp(): string {
  return `192.0.2.${randomInt(1, 255)}`;
}

// Allow Supertest's forwarded IP header in this test file only.
const originalTrustProxy = app.get("trust proxy");

beforeAll(() => {
  app.set("trust proxy", "loopback");
});

afterAll(() => {
  app.set("trust proxy", originalTrustProxy);
});

describe("Authentication rate limits", () => {
  it("should limit registration after 5 requests per hour", async () => {
    const ip = createTestIp();

    // The empty body produces validation errors, but still counts.
    for (let i = 0; i < 5; i++) {
      const response = await request(app)
        .post(`${AUTH_URL}/register`)
        .set("X-Forwarded-For", ip)
        .send({});

      expect(response.status).toBe(400);
    }

    const response = await request(app)
      .post(`${AUTH_URL}/register`)
      .set("X-Forwarded-For", ip)
      .send({});

    expect(response.status).toBe(429);
    expect(response.body.message).toBe(
      "Too many requests. Please try again later.",
    );
  });

  it("should count failed logins but not successful logins", async () => {
    const email = `rate-limit-${randomUUID()}@example.com`;

    const registerResponse = await request(app)
      .post(`${AUTH_URL}/register`)
      .set("X-Forwarded-For", createTestIp())
      .send({
        name: "Rate Limit Test",
        email,
        password: TEST_PASSWORD,
      });

    expect(registerResponse.status).toBe(201);

    const ip = createTestIp();

    // A successful login must not consume the limit.
    const successfulLogin = await request(app)
      .post(`${AUTH_URL}/login`)
      .set("X-Forwarded-For", ip)
      .send({
        email,
        password: TEST_PASSWORD,
      });

    expect(successfulLogin.status).toBe(200);

    // Ten failed attempts should still be allowed.
    for (let i = 0; i < 10; i++) {
      const response = await request(app)
        .post(`${AUTH_URL}/login`)
        .set("X-Forwarded-For", ip)
        .send({
          email,
          password: "WrongPassword123!",
        });

      expect(response.status).toBe(401);
    }

    // The eleventh failed attempt should be blocked.
    const response = await request(app)
      .post(`${AUTH_URL}/login`)
      .set("X-Forwarded-For", ip)
      .send({
        email,
        password: "WrongPassword123!",
      });

    expect(response.status).toBe(429);
  }, 15000);

  it("should limit refresh requests after 30 attempts", async () => {
    const ip = createTestIp();

    // Missing refresh cookies produce 401 responses,
    // but every request still counts toward the limit.
    for (let i = 0; i < 30; i++) {
      const response = await request(app)
        .post(`${AUTH_URL}/refresh`)
        .set("X-Forwarded-For", ip);

      expect(response.status).toBe(401);
    }

    const response = await request(app)
      .post(`${AUTH_URL}/refresh`)
      .set("X-Forwarded-For", ip);

    expect(response.status).toBe(429);
  });
});
