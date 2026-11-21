import { describe, expect, it } from "vitest";
import request from "supertest";

import { app } from "../../../src/app.js";

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";
const protectedEndpoint = "/api/v1/enrollments/me";

const validUser = {
  name: "Test Student",
  email: "student@example.com",
  password: "StrongPassword123!",
};

async function getAccessToken() {
  await request(app).post(registerEndpoint).send(validUser).expect(201);

  const loginResponse = await request(app)
    .post(loginEndpoint)
    .send({
      email: validUser.email,
      password: validUser.password,
    })
    .expect(200);

  return loginResponse.body.data.accessToken as string;
}

describe("Authentication middleware", () => {
  it("should authenticate a request with a valid access token", async () => {
    const accessToken = await getAccessToken();

    const response = await request(app)
      .get(protectedEndpoint)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    expect(response.body.success).toBe(true);
  });

  it("should reject a request without an access token", async () => {
    const response = await request(app).get(protectedEndpoint).expect(401);

    expect(response.body.success).toBe(false);
  });

  it("should reject a request with an invalid access token", async () => {
    const response = await request(app)
      .get(protectedEndpoint)
      .set("Authorization", "Bearer invalid.token.value")
      .expect(401);

    expect(response.body.success).toBe(false);
  });
});
