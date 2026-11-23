import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";

const TEST_PASSWORD = "StrongPassword123!";

function reviewsUrl(courseId: string) {
  return `/api/v1/courses/${courseId}/reviews`;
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

describe("POST /api/v1/courses/:courseId/reviews", () => {
  it("should allow an enrolled student to submit a review", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
        comment: "Excellent course!",
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.data.courseId).toBe(course.id);
    expect(response.body.data.reviewerId).toBeDefined();
    expect(response.body.data.rating).toBe(5);
    expect(response.body.data.comment).toBe("Excellent course!");
  });

  it("should allow a review with a null comment", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 4,
        comment: null,
      });

    expect(response.status).toBe(201);
    expect(response.body.data.rating).toBe(4);
    expect(response.body.data.comment).toBeNull();
  });

  it("should trim whitespace from the review comment", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
        comment: "  Very useful course!  ",
      });

    expect(response.status).toBe(201);
    expect(response.body.data.comment).toBe("Very useful course!");
  });

  it("should reject unauthenticated requests", async () => {
    const response = await request(app).post(reviewsUrl(randomUUID())).send({
      rating: 5,
      comment: "Good course",
    });

    expect(response.status).toBe(401);
  });

  it("should reject instructors attempting to submit reviews", async () => {
    const instructor = await createInstructor();

    const response = await request(app)
      .post(reviewsUrl(randomUUID()))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        rating: 5,
        comment: "Good course",
      });

    expect(response.status).toBe(403);
  });

  it("should reject students who are not enrolled in the course", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    const response = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
        comment: "Good course",
      });

    expect(response.status).toBe(403);
  });

  it("should reject duplicate reviews from the same student", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const firstResponse = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
        comment: "First review",
      });

    expect(firstResponse.status).toBe(201);

    const secondResponse = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 3,
        comment: "Second review",
      });

    expect(secondResponse.status).toBe(409);
  });

  it("should return 404 when the course does not exist", async () => {
    const student = await createStudent();

    const response = await request(app)
      .post(reviewsUrl(randomUUID()))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
        comment: "Good course",
      });

    expect(response.status).toBe(404);
  });

  it.each([0, 6, -1, 1.5])(
    "should reject an invalid rating: %s",
    async (rating) => {
      const student = await createStudent();
      const instructor = await createInstructor();

      const course = await createPublishedCourse(instructor.token);

      await enrollStudent(student.token, course.id);

      const response = await request(app)
        .post(reviewsUrl(course.id))
        .set("Authorization", `Bearer ${student.token}`)
        .send({
          rating,
          comment: "Good course",
        });

      expect(response.status).toBe(400);
    },
  );

  it.each(["", "   ", "a".repeat(2001)])(
    "should reject an invalid review comment",
    async (comment) => {
      const student = await createStudent();
      const instructor = await createInstructor();

      const course = await createPublishedCourse(instructor.token);

      await enrollStudent(student.token, course.id);

      const response = await request(app)
        .post(reviewsUrl(course.id))
        .set("Authorization", `Bearer ${student.token}`)
        .send({
          rating: 5,
          comment,
        });

      expect(response.status).toBe(400);
    },
  );

  it("should reject requests that omit the comment property", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
      });

    expect(response.status).toBe(400);
  });

  it("should reject unexpected properties in the request body", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    await enrollStudent(student.token, course.id);

    const response = await request(app)
      .post(reviewsUrl(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        rating: 5,
        comment: "Good course",
        reviewerId: randomUUID(),
      });

    expect(response.status).toBe(400);
  });
});
