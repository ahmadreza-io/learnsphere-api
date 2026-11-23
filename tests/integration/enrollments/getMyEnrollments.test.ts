import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import request from "supertest";
import { describe, expect, it } from "vitest";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";

const TEST_PASSWORD = "StrongPassword123!";
const MY_ENROLLMENTS_URL = "/api/v1/enrollments/me";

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

describe("GET /api/v1/enrollments/me", () => {
  it("should return only the authenticated student's enrollments", async () => {
    const student = await createStudent();
    const anotherStudent = await createStudent();
    const instructor = await createInstructor();

    const courseOne = await createPublishedCourse(instructor.token);
    const courseTwo = await createPublishedCourse(instructor.token);

    const enrollmentOne = await enrollStudent(student.token, courseOne.id);
    const enrollmentTwo = await enrollStudent(student.token, courseTwo.id);

    // Another student enrolls in the first course.
    const otherEnrollment = await enrollStudent(
      anotherStudent.token,
      courseOne.id,
    );

    const response = await request(app)
      .get(`${MY_ENROLLMENTS_URL}?page=1&limit=10`)
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    const returnedEnrollments = response.body.data.enrollments;
    const returnedIds = returnedEnrollments.map(
      (enrollment: { id: string }) => enrollment.id,
    );

    expect(returnedEnrollments).toHaveLength(2);
    expect(returnedIds).toEqual(
      expect.arrayContaining([enrollmentOne.id, enrollmentTwo.id]),
    );
    expect(returnedIds).not.toContain(otherEnrollment.id);

    // Verify that course information is included in each enrollment.
    expect(returnedEnrollments[0]).toHaveProperty("course.id");
    expect(returnedEnrollments[0]).toHaveProperty("course.title");
    expect(returnedEnrollments[0]).toHaveProperty("course.slug");
    expect(returnedEnrollments[0]).toHaveProperty("course.status");
  });

  it("should return an empty list when the student has no enrollments", async () => {
    const student = await createStudent();

    const response = await request(app)
      .get(`${MY_ENROLLMENTS_URL}?page=1&limit=10`)
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.data.enrollments).toEqual([]);

    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it("should return paginated enrollments with correct metadata", async () => {
    const student = await createStudent();
    const instructor = await createInstructor();

    const courseOne = await createPublishedCourse(instructor.token);
    const courseTwo = await createPublishedCourse(instructor.token);
    const courseThree = await createPublishedCourse(instructor.token);

    const enrollmentOne = await enrollStudent(student.token, courseOne.id);
    const enrollmentTwo = await enrollStudent(student.token, courseTwo.id);
    const enrollmentThree = await enrollStudent(student.token, courseThree.id);

    const pageOneResponse = await request(app)
      .get(`${MY_ENROLLMENTS_URL}?page=1&limit=2`)
      .set("Authorization", `Bearer ${student.token}`);

    expect(pageOneResponse.status).toBe(200);

    expect(pageOneResponse.body.data.enrollments).toHaveLength(2);
    expect(pageOneResponse.body.data.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    const pageTwoResponse = await request(app)
      .get(`${MY_ENROLLMENTS_URL}?page=2&limit=2`)
      .set("Authorization", `Bearer ${student.token}`);

    expect(pageTwoResponse.status).toBe(200);

    expect(pageTwoResponse.body.data.enrollments).toHaveLength(1);
    expect(pageTwoResponse.body.data.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });

    const firstPageIds = pageOneResponse.body.data.enrollments.map(
      (enrollment: { id: string }) => enrollment.id,
    );

    const secondPageIds = pageTwoResponse.body.data.enrollments.map(
      (enrollment: { id: string }) => enrollment.id,
    );

    const allReturnedIds = [...firstPageIds, ...secondPageIds];

    expect(new Set(allReturnedIds).size).toBe(3);
    expect(allReturnedIds).toEqual(
      expect.arrayContaining([
        enrollmentOne.id,
        enrollmentTwo.id,
        enrollmentThree.id,
      ]),
    );
  });

  it("should reject unauthenticated requests", async () => {
    const response = await request(app).get(
      `${MY_ENROLLMENTS_URL}?page=1&limit=10`,
    );

    expect(response.status).toBe(401);
  });

  it("should reject instructors attempting to access student enrollments", async () => {
    const instructor = await createInstructor();

    const response = await request(app)
      .get(`${MY_ENROLLMENTS_URL}?page=1&limit=10`)
      .set("Authorization", `Bearer ${instructor.token}`);

    expect(response.status).toBe(403);
  });

  it("should use default pagination values when no query parameters are provided", async () => {
    const student = await createStudent();

    const response = await request(app)
      .get(MY_ENROLLMENTS_URL)
      .set("Authorization", `Bearer ${student.token}`);

    expect(response.status).toBe(200);

    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it.each(["abc", "1.5", "0", "-1"])(
    "should reject an invalid page value: %s",
    async (page) => {
      const student = await createStudent();

      const response = await request(app)
        .get(`${MY_ENROLLMENTS_URL}?page=${page}`)
        .set("Authorization", `Bearer ${student.token}`);

      expect(response.status).toBe(400);
    },
  );

  it.each(["abc", "1.5", "0", "51"])(
    "should reject an invalid limit value: %s",
    async (limit) => {
      const student = await createStudent();

      const response = await request(app)
        .get(`${MY_ENROLLMENTS_URL}?limit=${limit}`)
        .set("Authorization", `Bearer ${student.token}`);

      expect(response.status).toBe(400);
    },
  );
});
