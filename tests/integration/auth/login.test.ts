import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";

const validUser = {
  name: "Test Student",
  email: "student@example.com",
  password: "StrongPassword123!",
};

// Creates a real user before login tests that require one.
async function createRegisteredUser() {
  await request(app).post(registerEndpoint).send(validUser).expect(201);
}

describe("POST /api/v1/auth/login", () => {
  it("should login successfully with valid credentials", async () => {
    await createRegisteredUser();

    const response = await request(app)
      .post(loginEndpoint)
      .send({ email: validUser.email, password: validUser.password })
      .expect(200);

    // Verify that an access token was returned.
    expect(response.body.data.accessToken).toEqual(expect.any(String));

    // Ensure sensitive user information is not exposed.
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
  });

  it("should reject login when a required field is missing", async () => {
    const response = await request(app)
      .post(loginEndpoint)
      .send({
        email: validUser.email,
      })
      .expect(400);

    expect(response.body.success).toBe(false);
  });

  it("should reject login with invalid input", async () => {
    const response = await request(app)
      .post(loginEndpoint)
      .send({
        email: "invalid-email",
        password: validUser.password,
      })
      .expect(400);

    expect(response.body.success).toBe(false);
  });

  it("should reject login when the email does not exist", async () => {
    const response = await request(app)
      .post(loginEndpoint)
      .send({
        email: "unknown@example.com",
        password: validUser.password,
      })
      .expect(401);

    expect(response.body.success).toBe(false);
  });

  it("should reject login with an incorrect password", async () => {
    await createRegisteredUser();

    const response = await request(app)
      .post(loginEndpoint)
      .send({
        email: validUser.email,
        password: "WrongPassword123!",
      })
      .expect(401);

    expect(response.body.success).toBe(false);
  });
});
