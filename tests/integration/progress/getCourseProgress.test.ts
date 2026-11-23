import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";

const TEST_PASSWORD = "StrongPassword123!";

function courseProgressUrl(courseId: string) {
  return `/api/v1/courses/${courseId}/progress/me`;
}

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

async function completeLesson(
  studentToken: string,
  courseId: string,
  lessonId: string,
) {
  const response = await request(app)
    .post(completeLessonUrl(courseId, lessonId))
    .set("Authorization", `Bearer ${studentToken}`);

  expect(response.status, JSON.stringify(response.body, null, 2)).toBe(200);

  return response.body.data;
}

describe("GET /api/v1/courses/:courseId/progress/me", () => {
  it("should return the student's course progress with correct totals and ordering", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    const sectionOne = await createSection(instructor.token, course.id);

    const sectionTwo = await createSection(instructor.token, course.id);

    const lessonOne = await createLesson(
      instructor.token,
      course.id,
      sectionOne.id,
    );

    const lessonTwo = await createLesson(
      instructor.token,
      course.id,
      sectionOne.id,
    );

    const lessonThree = await createLesson(
      instructor.token,
      course.id,
      sectionTwo.id,
    );

    await enrollStudent(student.token, course.id);

    await completeLesson(student.token, course.id, lessonOne.id);
    await completeLesson(student.token, course.id, lessonThree.id);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const progress = response.body.data;

    expect(progress.courseId).toBe(course.id);
    expect(progress.totalLessons).toBe(3);
    expect(progress.completedLessons).toBe(2);
    expect(progress.progressPercentage).toBe(67);

    expect(progress.lessons.map((lesson: { id: string }) => lesson.id)).toEqual(
      [lessonOne.id, lessonTwo.id, lessonThree.id],
    );

    expect(
      progress.lessons.find(
        (lesson: { id: string }) => lesson.id === lessonOne.id,
      ).completedAt,
    ).not.toBeNull();

    expect(
      progress.lessons.find(
        (lesson: { id: string }) => lesson.id === lessonTwo.id,
      ).completedAt,
    ).toBeNull();

    expect(
      progress.lessons.find(
        (lesson: { id: string }) => lesson.id === lessonThree.id,
      ).completedAt,
    ).not.toBeNull();
  });

  it("should return zero progress when the course has no lessons", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);

    expect(response.body.data).toEqual({
      courseId: course.id,
      totalLessons: 0,
      completedLessons: 0,
      progressPercentage: 0,
      lessons: [],
    });
  });

  it("should return progress belonging only to the authenticated student", async () => {
    const studentOne = await createStudent();
    const studentTwo = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);
    const section = await createSection(instructor.token, course.id);

    const lessonOne = await createLesson(
      instructor.token,
      course.id,
      section.id,
    );

    const lessonTwo = await createLesson(
      instructor.token,
      course.id,
      section.id,
    );

    await enrollStudent(studentOne.token, course.id);
    await enrollStudent(studentTwo.token, course.id);

    await completeLesson(studentTwo.token, course.id, lessonOne.id);
    await completeLesson(studentOne.token, course.id, lessonTwo.id);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${studentOne.token}`);

    expect(response.status).toBe(200);

    const progress = response.body.data;

    expect(progress.totalLessons).toBe(2);
    expect(progress.completedLessons).toBe(1);
    expect(progress.progressPercentage).toBe(50);

    const firstLesson = progress.lessons.find(
      (lesson: { id: string }) => lesson.id === lessonOne.id,
    );

    const secondLesson = progress.lessons.find(
      (lesson: { id: string }) => lesson.id === lessonTwo.id,
    );

    expect(firstLesson.completedAt).toBeNull();
    expect(secondLesson.completedAt).not.toBeNull();
  });

  it("should reject students who are not enrolled in the course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(403);
  });

  it("should reject progress requests for draft courses", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createCourse(instructor.token);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject progress requests for archived courses", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    await db.execute(sql`
      UPDATE courses
      SET status = 'archived', published_at = NOW()
      WHERE id = ${course.id}
    `);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should return 404 when the course does not exist", async () => {
    const student = await createStudent();

    const response = await request(app)
      .get(courseProgressUrl(randomUUID()))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(404);
  });

  it("should reject unauthenticated requests", async () => {
    const instructor = await createInstructor();
    const course = await createPublishedCourse(instructor.token);

    const response = await request(app).get(courseProgressUrl(course.id));

    expect(response.status).toBe(401);
  });

  it("should reject instructors attempting to access student progress", async () => {
    const instructor = await createInstructor();
    const course = await createPublishedCourse(instructor.token);

    const response = await request(app)
      .get(courseProgressUrl(course.id))
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(403);
  });

  it("should reject invalid course IDs", async () => {
    const student = await createStudent();

    const response = await request(app)
      .get(courseProgressUrl("invalid-course-id"))
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(400);
  });
});
