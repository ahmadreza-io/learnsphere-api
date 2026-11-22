import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { users, courses } from "../../../src/shared/db/schema/index.js";
const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";
const coursesEndpoint = "/api/v1/courses";

async function createUser(email: string) {
  const credentials = {
    name: "Test User",
    email,
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(credentials).expect(201);

  const [user] = await db.select().from(users).where(eq(users.email, email));

  return {
    userId: user.id,
    email,
    password: credentials.password,
  };
}

async function createInstructor(email: string) {
  const user = await createUser(email);

  await db
    .update(users)
    .set({ role: "instructor" })
    .where(eq(users.id, user.userId));

  const loginResponse = await request(app)
    .post(loginEndpoint)
    .send({
      email: user.email,
      password: user.password,
    })
    .expect(200);

  return {
    ...user,
    accessToken: loginResponse.body.data.accessToken as string,
  };
}

async function createStudent(email: string) {
  const user = await createUser(email);

  const loginResponse = await request(app)
    .post(loginEndpoint)
    .send({
      email: user.email,
      password: user.password,
    })
    .expect(200);

  return {
    ...user,
    accessToken: loginResponse.body.data.accessToken as string,
  };
}

async function createCourse(accessToken: string, title: string) {
  await request(app)
    .post(coursesEndpoint)
    .set("Authorization", `Bearer ${accessToken}`)
    .send({
      title,
      description: "Original course description.",
    })
    .expect(201);

  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.title, title));

  return course.id;
}

describe("PATCH /api/v1/courses/:courseId", () => {
  it("should allow the course owner to update their course", async () => {
    const instructor = await createInstructor("owner@example.com");

    const courseId = await createCourse(
      instructor.accessToken,
      "Original Course",
    );

    const response = await request(app)
      .patch(`${coursesEndpoint}/${courseId}`)
      .set("Authorization", `Bearer ${instructor.accessToken}`)
      .send({
        title: "Updated Course",
        description: "Updated course description.",
      })
      .expect(200);

    expect(response.body.success).toBe(true);

    const [updatedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, courseId));

    expect(updatedCourse.title).toBe("Updated Course");
    expect(updatedCourse.description).toBe("Updated course description.");
    expect(updatedCourse.status).toBe("draft");
  });

  it("should reject an unauthenticated request", async () => {
    const instructor = await createInstructor("unauth-owner@example.com");

    const courseId = await createCourse(
      instructor.accessToken,
      "Unauthenticated Test Course",
    );

    const response = await request(app)
      .patch(`${coursesEndpoint}/${courseId}`)
      .send({ title: "Unauthorized Update" })
      .expect(401);

    expect(response.body.success).toBe(false);
  });

  it("should reject a student attempting to update a course", async () => {
    const instructor = await createInstructor("student-test-owner@example.com");

    const student = await createStudent("course-student@example.com");

    const courseId = await createCourse(
      instructor.accessToken,
      "Student Access Test Course",
    );

    const response = await request(app)
      .patch(`${coursesEndpoint}/${courseId}`)
      .set("Authorization", `Bearer ${student.accessToken}`)
      .send({ title: "Student Update" })
      .expect(403);

    expect(response.body.success).toBe(false);
  });

  it("should reject an instructor who does not own the course", async () => {
    const owner = await createInstructor("course-owner@example.com");

    const anotherInstructor = await createInstructor(
      "another-instructor@example.com",
    );

    const courseId = await createCourse(
      owner.accessToken,
      "Ownership Test Course",
    );

    const response = await request(app)
      .patch(`${coursesEndpoint}/${courseId}`)
      .set("Authorization", `Bearer ${anotherInstructor.accessToken}`)
      .send({ title: "Unauthorized Ownership Update" })
      .expect(403);

    expect(response.body.success).toBe(false);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("missing-course@example.com");

    const nonexistentCourseId = "00000000-0000-4000-8000-000000000000";

    const response = await request(app)
      .patch(`${coursesEndpoint}/${nonexistentCourseId}`)
      .set("Authorization", `Bearer ${instructor.accessToken}`)
      .send({ title: "Updated Course" })
      .expect(404);

    expect(response.body.success).toBe(false);
  });

  it("should reject an empty update body", async () => {
    const instructor = await createInstructor("empty-update@example.com");

    const courseId = await createCourse(
      instructor.accessToken,
      "Empty Update Test Course",
    );

    const response = await request(app)
      .patch(`${coursesEndpoint}/${courseId}`)
      .set("Authorization", `Bearer ${instructor.accessToken}`)
      .send({})
      .expect(400);

    expect(response.body.success).toBe(false);
  });
});
