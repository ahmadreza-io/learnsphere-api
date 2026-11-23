import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";

const TEST_PASSWORD = "StrongPassword123!";

const enrollmentUrl = (courseId: string) =>
  `/api/v1/courses/${courseId}/enrollments`;

async function createTestUser(role: "student" | "instructor") {
  const email = `${role}-${randomUUID()}@example.com`;

  const registerResponse = await request(app)
    .post("/api/v1/auth/register")
    .send({
      name: `Test ${role}`,
      email,
      password: TEST_PASSWORD,
    });

  expect(registerResponse.status).toBe(201);

  if (role === "instructor") {
    await db.execute(sql`
      UPDATE users
      SET role = 'instructor'
      WHERE email = ${email}
    `);
  }

  const loginResponse = await request(app).post("/api/v1/auth/login").send({
    email,
    password: TEST_PASSWORD,
  });

  expect(loginResponse.status).toBe(200);

  return {
    email,
    token: loginResponse.body.data.accessToken as string,
  };
}

async function createStudent() {
  return createTestUser("student");
}

async function createInstructor() {
  return createTestUser("instructor");
}

async function createCourse(instructorToken: string) {
  const response = await request(app)
    .post("/api/v1/courses")
    .set("Authorization", `Bearer ${instructorToken}`)
    .send({
      title: `Test Course ${randomUUID()}`,
      description: "Course created for integration testing.",
    });

  expect(response.status, JSON.stringify(response.body, null, 2)).toBe(201);

  return response.body.data;
}

async function publishCourse(instructorToken: string, courseId: string) {
  const response = await request(app)
    .patch(`/api/v1/courses/${courseId}/publish`)
    .set("Authorization", `Bearer ${instructorToken}`);

  expect(response.status).toBe(200);

  return response.body.data;
}

async function createPublishedCourse(instructorToken: string) {
  const course = await createCourse(instructorToken);

  await publishCourse(instructorToken, course.id);

  return course;
}

describe("POST /api/v1/courses/:courseId/enrollments", () => {
  it("should allow a student to enroll in a published course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    const response = await request(app)
      .post(enrollmentUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.courseId).toBe(course.id);
  });

  it("should reject unauthenticated requests", async () => {
    const instructor = await createInstructor();
    const course = await createPublishedCourse(instructor.token);

    const response = await request(app).post(enrollmentUrl(course.id));

    expect(response.status).toBe(401);
  });

  it("should reject instructors attempting to enroll", async () => {
    const instructor = await createInstructor();
    const course = await createPublishedCourse(instructor.token);

    const response = await request(app)
      .post(enrollmentUrl(course.id))
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(403);
  });

  it("should reject enrollment in a draft course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createCourse(instructor.token);

    const response = await request(app)
      .post(enrollmentUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject enrollment in an archived course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await db.execute(sql`
      UPDATE courses
      SET status = 'archived', published_at = NOW()
      WHERE id = ${course.id}
    `);

    const response = await request(app)
      .post(enrollmentUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should return 404 when the course does not exist", async () => {
    const student = await createStudent();
    const nonexistentCourseId = randomUUID();

    const response = await request(app)
      .post(enrollmentUrl(nonexistentCourseId))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject duplicate enrollment", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    const firstResponse = await request(app)
      .post(enrollmentUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(firstResponse.status).toBe(201);

    const secondResponse = await request(app)
      .post(enrollmentUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(secondResponse.status).toBe(409);
  });
});
