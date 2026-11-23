import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";

const TEST_PASSWORD = "StrongPassword123!";

function completeLessonUrl(courseId: string, lessonId: string) {
  return `/api/v1/courses/${courseId}/lessons/${lessonId}/progress`;
}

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

async function createSection(instructorToken: string, courseId: string) {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set("Authorization", `Bearer ${instructorToken}`)
    .send({
      title: `Test Section ${randomUUID()}`,
      description: "Section created for integration testing.",
    });

  expect(response.status, JSON.stringify(response.body, null, 2)).toBe(201);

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

async function createPublishedCourse(instructorToken: string) {
  const course = await createCourse(instructorToken);

  await publishCourse(instructorToken, course.id);

  return course;
}

async function enrollStudent(studentToken: string, courseId: string) {
  const response = await request(app)
    .post(`/api/v1/courses/${courseId}/enrollments`)
    .set("Authorization", `Bearer ${studentToken}`);

  expect(response.status, JSON.stringify(response.body, null, 2)).toBe(201);

  return response.body.data;
}

describe("POST /api/v1/courses/:courseId/lessons/:lessonId/progress", () => {
  it("should allow an enrolled student to complete a lesson", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.lessonId).toBe(lesson.id);
    expect(response.body.data.completedAt).not.toBeNull();
  });

  it("should preserve the original completion timestamp on repeated requests", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    await enrollStudent(student.token, course.id);

    const firstResponse = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(firstResponse.status).toBe(200);

    const secondResponse = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(secondResponse.status).toBe(200);

    expect(secondResponse.body.data.lessonId).toBe(lesson.id);
    expect(secondResponse.body.data.completedAt).toBe(
      firstResponse.body.data.completedAt,
    );
  });

  it("should reject unauthenticated requests", async () => {
    const instructor = await createInstructor();

    const course = await createCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    const response = await request(app).post(
      completeLessonUrl(course.id, lesson.id),
    );

    expect(response.status).toBe(401);
  });

  it("should reject instructors attempting to complete lessons", async () => {
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    const response = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(403);
  });

  it("should reject students who are not enrolled in the course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    const response = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(403);
  });

  it("should reject completion in a draft course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    const response = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject completion in an archived course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);
    const lesson = await createLesson(instructor.token, course.id, section.id);

    await enrollStudent(student.token, course.id);

    await db.execute(sql`
      UPDATE courses
      SET status = 'archived', published_at = NOW()
      WHERE id = ${course.id}
    `);

    const response = await request(app)
      .post(completeLessonUrl(course.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject a lesson that does not belong to the specified course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const courseOne = await createPublishedCourse(instructor.token);
    const courseTwo = await createCourse(instructor.token);

    const sectionTwo = await createSection(instructor.token, courseTwo.id);
    const lessonFromAnotherCourse = await createLesson(
      instructor.token,
      courseTwo.id,
      sectionTwo.id,
    );

    await enrollStudent(student.token, courseOne.id);

    const response = await request(app)
      .post(completeLessonUrl(courseOne.id, lessonFromAnotherCourse.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should return 404 when the course does not exist", async () => {
    const student = await createStudent();

    const response = await request(app)
      .post(completeLessonUrl(randomUUID(), randomUUID()))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject invalid course and lesson IDs", async () => {
    const student = await createStudent();

    const response = await request(app)
      .post(completeLessonUrl("invalid-course-id", "invalid-lesson-id"))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(400);
  });
});
