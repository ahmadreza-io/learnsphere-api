import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, it, expect } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../../../src/shared/db/client.js";
import { app } from "../../../src/app.js";

const getSectionLessonsUrl = (courseId: string, sectionId: string) =>
  `/api/v1/courses/${courseId}/sections/${sectionId}/lessons`;

const TEST_PASSWORD = "StrongPassword123!";

async function createTestUser(role: "student" | "instructor") {
  const email = `${role}-${randomUUID()}@example.com`;

  // Register through the API. New accounts default to the student role.
  const registerResponse = await request(app)
    .post("/api/v1/auth/register")
    .send({
      name: `Test ${role}`,
      email,
      password: TEST_PASSWORD,
    });

  expect([200, 201]).toContain(registerResponse.status);

  // Promote the account when an instructor is needed.
  if (role === "instructor") {
    await db.execute(sql`
      UPDATE users
      SET role = 'instructor'
      WHERE email = ${email}
    `);
  }

  // Log in after promotion so the JWT contains the correct role.
  const loginResponse = await request(app).post("/api/v1/auth/login").send({
    email,
    password: TEST_PASSWORD,
  });

  expect(loginResponse.status).toBe(200);

  return {
    email,
    password: TEST_PASSWORD,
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

async function createSection(instructorToken: string, courseId: string) {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set("Authorization", `Bearer ${instructorToken}`)
    .send({
      title: `Test Section ${randomUUID()}`,
      description: "Section created for integration testing.",
    });

  expect(response.status).toBe(201);

  return response.body.data;
}

async function createLesson(
  instructorToken: string,
  courseId: string,
  sectionId: string,
) {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/sections/${sectionId}/lessons`)
    .set("Authorization", `Bearer ${instructorToken}`)
    .send({
      title: `Test Lesson ${randomUUID()}`,
      content: "Lesson content for integration testing.",
      resourceUrl: "https://example.com/test-resource",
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

async function enrollStudent(studentToken: string, courseId: string) {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/enrollments`)
    .set("Authorization", `Bearer ${studentToken}`);

  expect(response.status).toBe(201);

  return response.body.data;
}

describe("GET /api/v1/courses/:courseId/sections/:sectionId/lessons - instructor", () => {
  it("should return lessons for the course owner", async () => {
    const instructor = await createInstructor();

    const course = await createCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);

    const firstLesson = await createLesson(
      instructor.token,
      course.id,
      section.id,
    );

    const secondLesson = await createLesson(
      instructor.token,
      course.id,
      section.id,
    );

    const response = await request(app)
      .get(getSectionLessonsUrl(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toHaveLength(2);

    expect(
      response.body.data.map((lesson: { id: string }) => lesson.id),
    ).toEqual([firstLesson.id, secondLesson.id]);
  });

  it("should return an empty array when the section has no lessons", async () => {
    const instructor = await createInstructor();

    const course = await createCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);

    const response = await request(app)
      .get(getSectionLessonsUrl(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toEqual([]);
  });

  it("should reject unauthenticated requests", async () => {
    const response = await request(app).get(
      getSectionLessonsUrl(
        "00000000-0000-4000-8000-000000000000",
        "00000000-0000-4000-8000-000000000001",
      ),
    );

    expect(response.status).toBe(401);
  });

  it("should allow students through the student service, not the instructor service", async () => {
    const instructor = await createInstructor();
    const student = await createStudent();

    const course = await createCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);

    await createLesson(instructor.token, course.id, section.id);
    await publishCourse(instructor.token, course.id);
    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .get(getSectionLessonsUrl(course.id, section.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);
  });

  it("should reject a different instructor", async () => {
    const instructor = await createInstructor();
    const anotherInstructor = await createInstructor();

    const course = await createCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);

    const response = await request(app)
      .get(getSectionLessonsUrl(course.id, section.id))
      .set("Authorization", `Bearer ${anotherInstructor.token}`);

    expect(response.status).toBe(403);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor();

    const response = await request(app)
      .get(
        getSectionLessonsUrl(
          "00000000-0000-4000-8000-000000000000",
          "00000000-0000-4000-8000-000000000001",
        ),
      )
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(404);
  });

  it("should return 404 when the section does not belong to the course", async () => {
    const instructor = await createInstructor();

    const firstCourse = await createCourse(instructor.token);
    const secondCourse = await createCourse(instructor.token);

    const section = await createSection(instructor.token, secondCourse.id);

    const response = await request(app)
      .get(getSectionLessonsUrl(firstCourse.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(404);
  });
});
