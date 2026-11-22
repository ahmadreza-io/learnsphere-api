import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { users, courses } from "../../../src/shared/db/schema/index.js";

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";
const createCourseEndpoint = "/api/v1/courses";

const validCourse = {
  title: "Introduction to TypeScript",
  description: "Learn TypeScript fundamentals.",
};

async function createRegisteredUser(email: string) {
  const user = {
    name: "Test User",
    email,
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(user).expect(201);

  const [createdUser] = await db
    .select()
    .from(users)
    .where(eq(users.email, email));

  return {
    userId: createdUser.id,
    email,
    password: user.password,
  };
}

async function getAccessToken(email: string, password: string) {
  const response = await request(app)
    .post(loginEndpoint)
    .send({ email, password })
    .expect(200);

  return response.body.data.accessToken as string;
}

async function createInstructor() {
  const user = await createRegisteredUser("instructor@example.com");

  await db
    .update(users)
    .set({ role: "instructor" })
    .where(eq(users.id, user.userId));

  const accessToken = await getAccessToken(user.email, user.password);

  return { ...user, accessToken };
}

async function createStudent() {
  const user = await createRegisteredUser("student@example.com");

  const accessToken = await getAccessToken(user.email, user.password);

  return { ...user, accessToken };
}

describe("POST /api/v1/courses", () => {
  it("should allow an authenticated instructor to create a course", async () => {
    const instructor = await createInstructor();

    const response = await request(app)
      .post(createCourseEndpoint)
      .set("Authorization", `Bearer ${instructor.accessToken}`)
      .send(validCourse)
      .expect(201);

    expect(response.body.success).toBe(true);

    const [createdCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.title, validCourse.title));

    expect(createdCourse).toBeDefined();
    expect(createdCourse.instructorId).toBe(instructor.userId);
    expect(createdCourse.status).toBe("draft");
  });

  it("should reject a request without an access token", async () => {
    const response = await request(app)
      .post(createCourseEndpoint)
      .send(validCourse)
      .expect(401);

    expect(response.body.success).toBe(false);
  });

  it("should reject a student attempting to create a course", async () => {
    const student = await createStudent();

    const response = await request(app)
      .post(createCourseEndpoint)
      .set("Authorization", `Bearer ${student.accessToken}`)
      .send(validCourse)
      .expect(403);

    expect(response.body.success).toBe(false);
  });

  it("should reject an instructor who no longer exists in the database", async () => {
    const instructor = await createInstructor();

    // Keep the valid JWT, but remove its user from PostgreSQL.
    await db.delete(users).where(eq(users.id, instructor.userId));

    const response = await request(app)
      .post(createCourseEndpoint)
      .set("Authorization", `Bearer ${instructor.accessToken}`)
      .send(validCourse)
      .expect(404);

    expect(response.body.success).toBe(false);

    const createdCourses = await db
      .select()
      .from(courses)
      .where(eq(courses.title, validCourse.title));

    expect(createdCourses).toHaveLength(0);
  });
});
