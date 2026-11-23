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

async function createReview(
  studentToken: string,
  courseId: string,
  rating: number,
  comment: string,
) {
  await enrollStudent(studentToken, courseId);

  const response = await request(app)
    .post(reviewsUrl(courseId))
    .set("Authorization", `Bearer ${studentToken}`)
    .send({ rating, comment });

  expect(response.status, JSON.stringify(response.body, null, 2)).toBe(201);

  return response.body.data;
}

describe("GET /api/v1/courses/:courseId/reviews", () => {
  it("should publicly return reviews for an existing course", async () => {
    const instructor = await createInstructor();
    const student = await createStudent();

    const course = await createPublishedCourse(instructor.token);

    const review = await createReview(
      student.token,
      course.id,
      5,
      "Excellent course!",
    );

    const response = await request(app).get(reviewsUrl(course.id));

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.data.reviews).toHaveLength(1);
    expect(response.body.data.reviews[0].id).toBe(review.id);
    expect(response.body.data.reviews[0].rating).toBe(5);
    expect(response.body.data.reviews[0].comment).toBe("Excellent course!");
  });

  it("should return an empty list when the course has no reviews", async () => {
    const instructor = await createInstructor();

    const course = await createPublishedCourse(instructor.token);

    const response = await request(app).get(reviewsUrl(course.id));

    expect(response.status).toBe(200);
    expect(response.body.data.reviews).toEqual([]);

    expect(response.body.data.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it("should return reviews in newest-first order", async () => {
    const instructor = await createInstructor();
    const studentOne = await createStudent();
    const studentTwo = await createStudent();
    const studentThree = await createStudent();

    const course = await createPublishedCourse(instructor.token);

    const reviewOne = await createReview(
      studentOne.token,
      course.id,
      5,
      "First review",
    );

    const reviewTwo = await createReview(
      studentTwo.token,
      course.id,
      4,
      "Second review",
    );

    const reviewThree = await createReview(
      studentThree.token,
      course.id,
      3,
      "Third review",
    );

    const response = await request(app).get(reviewsUrl(course.id));

    expect(response.status).toBe(200);

    const returnedReviews = response.body.data.reviews;

    const expectedOrder = [reviewOne, reviewTwo, reviewThree].sort((a, b) => {
      const timestampDifference =
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

      if (timestampDifference !== 0) {
        return timestampDifference;
      }

      return b.id > a.id ? 1 : b.id < a.id ? -1 : 0;
    });

    expect(returnedReviews.map((review: { id: string }) => review.id)).toEqual(
      expectedOrder.map((review) => review.id),
    );
  });

  it("should return paginated reviews with correct metadata", async () => {
    const instructor = await createInstructor();
    const studentOne = await createStudent();
    const studentTwo = await createStudent();
    const studentThree = await createStudent();

    const course = await createPublishedCourse(instructor.token);

    const reviewOne = await createReview(
      studentOne.token,
      course.id,
      5,
      "First review",
    );

    const reviewTwo = await createReview(
      studentTwo.token,
      course.id,
      4,
      "Second review",
    );

    const reviewThree = await createReview(
      studentThree.token,
      course.id,
      3,
      "Third review",
    );

    const pageOneResponse = await request(app).get(
      `${reviewsUrl(course.id)}?page=1&limit=2`,
    );

    expect(pageOneResponse.status).toBe(200);
    expect(pageOneResponse.body.data.reviews).toHaveLength(2);

    expect(pageOneResponse.body.data.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    const pageTwoResponse = await request(app).get(
      `${reviewsUrl(course.id)}?page=2&limit=2`,
    );

    expect(pageTwoResponse.status).toBe(200);
    expect(pageTwoResponse.body.data.reviews).toHaveLength(1);

    expect(pageTwoResponse.body.data.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true,
    });

    const pageOneIds = pageOneResponse.body.data.reviews.map(
      (review: { id: string }) => review.id,
    );

    const pageTwoIds = pageTwoResponse.body.data.reviews.map(
      (review: { id: string }) => review.id,
    );

    const allIds = [...pageOneIds, ...pageTwoIds];

    expect(new Set(allIds).size).toBe(3);

    expect(allIds).toEqual(
      expect.arrayContaining([reviewOne.id, reviewTwo.id, reviewThree.id]),
    );
  });

  it("should return 404 when the course does not exist", async () => {
    const response = await request(app).get(reviewsUrl(randomUUID()));

    expect(response.status).toBe(404);
  });

  it.each(["abc", "1.5", "0", "-1"])(
    "should reject an invalid page value: %s",
    async (page) => {
      const instructor = await createInstructor();
      const course = await createPublishedCourse(instructor.token);

      const response = await request(app).get(
        `${reviewsUrl(course.id)}?page=${page}`,
      );

      expect(response.status).toBe(400);
    },
  );

  it.each(["abc", "1.5", "0", "51"])(
    "should reject an invalid limit value: %s",
    async (limit) => {
      const instructor = await createInstructor();
      const course = await createPublishedCourse(instructor.token);

      const response = await request(app).get(
        `${reviewsUrl(course.id)}?limit=${limit}`,
      );

      expect(response.status).toBe(400);
    },
  );

  it("should reject unexpected query parameters", async () => {
    const instructor = await createInstructor();
    const course = await createPublishedCourse(instructor.token);

    const response = await request(app).get(
      `${reviewsUrl(course.id)}?page=1&limit=10&rating=5`,
    );

    expect(response.status).toBe(400);
  });
});
