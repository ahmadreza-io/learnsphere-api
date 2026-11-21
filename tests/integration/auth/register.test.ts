import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client";
import { users } from "../../../src/shared/db/schema/index.js";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";

const registerEndpoint = "/api/v1/auth/register";

const validUser = {
  name: "Test Student",
  email: "student@example.com",
  password: "StrongPassword123",
};

describe("POST /api/v1/auth/register", () => {
  it("should register a user successfully", async () => {
    const response = await request(app).post(registerEndpoint).send(validUser);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    const [createdUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, validUser.email));

    expect(createdUser).toBeDefined();
    expect(createdUser.name).toBe(validUser.name);
    expect(createdUser.email).toBe(validUser.email);
    expect(createdUser.passwordHash).not.toBe(validUser.password);
    expect(createdUser.role).toBe("student");

    expect(createdUser.passwordHash).toBeDefined();
    expect(createdUser.passwordHash).not.toBe(validUser.password);

    const passwordMatches = await bcrypt.compare(
      validUser.password,
      createdUser.passwordHash,
    );

    expect(passwordMatches).toBe(true);
  });

  it("should return 409 when registering with an existing email", async () => {
    await request(app).post(registerEndpoint).send(validUser).expect(201);

    const response = await request(app).post(registerEndpoint).send(validUser);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);

    const existingUser = await db
      .select()
      .from(users)
      .where(eq(users.email, validUser.email));

    expect(existingUser).toHaveLength(1);
  });

  it("should return 400 when registering with invalid email", async () => {
    const invalidUser = {
      ...validUser,
      email: "no-an-email",
    };

    const response = await request(app)
      .post(registerEndpoint)
      .send(invalidUser);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);

    const existingUsers = await db
      .select()
      .from(users)
      .where(eq(users.email, invalidUser.email));

    expect(existingUsers).toHaveLength(0);
  });

  it("should reject an invalid password", async () => {
    const invalidUser = {
      ...validUser,
      password: "123",
    };

    const response = await request(app)
      .post(registerEndpoint)
      .send(invalidUser)
      .expect(400);

    expect(response.body.success).toBe(false);

    const [createdUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, invalidUser.email));

    expect(createdUser).toBeUndefined();
  });

  it("should reject registration with empty fields", async () => {
    const emptyUser = {
      name: "",
      email: "",
      password: "",
    };

    const response = await request(app)
      .post(registerEndpoint)
      .send(emptyUser)
      .expect(400);

    expect(response.body.success).toBe(false);
  });

  it("should reject registration when password is missing", async () => {
    const { password, ...userWithoutPassword } = validUser;

    const response = await request(app)
      .post(registerEndpoint)
      .send(userWithoutPassword)
      .expect(400);

    expect(response.body.success).toBe(false);
  });
});
