import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { users, courses } from "../../../src/shared/db/schema/index.js";

async function createInstructor(suffix: string) {
  const credentials = {
    name: "Test Instructor",
    email: `instructor-${suffix}@example.com`,
    password: "StrongPassword123!",
  };

  await request(app)
    .post("/api/v1/auth/register")
    .send(credentials)
    .expect(201);

  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, credentials.email))
    .limit(1);

  if (!user) {
    throw new Error("Instructor was not created");
  }

  await db
    .update(users)
    .set({ role: "instructor" })
    .where(eq(users.id, user.id));

  const loginResponse = await request(app)
    .post("/api/v1/auth/login")
    .send({
      email: credentials.email,
      password: credentials.password,
    })
    .expect(200);

  return {
    id: user.id,
    token: loginResponse.body.data.accessToken,
  };
}

// Create a course through the API.
async function createCourse(token: string, suffix: string) {
  const title = `Archive Test Course ${suffix}`;

  await request(app)
    .post("/api/v1/courses")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "A course created for archive integration tests",
    })
    .expect(201);

  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.title, title))
    .limit(1);

  if (!course) {
    throw new Error("Course was not created");
  }

  return course;
}

// Publish a course through the API.
async function publishCourse(courseId: string, token: string) {
  await request(app)
    .patch(`/api/v1/courses/${courseId}/publish`)
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
}

describe("PATCH /api/v1/courses/:courseId/publish", () => {
  it("should publish a draft course", async () => {
    const instructor = await createInstructor("publish-success");
    const course = await createCourse(instructor.token, "publish-success");

    const response = await request(app)
      .patch(`/api/v1/courses/${course.id}/publish`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    const [publishedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(response.body.data.status).toBe("published");
    expect(publishedCourse.status).toBe("published");
    expect(publishedCourse.publishedAt).toBeInstanceOf(Date);
  });

  it("should reject publishing an already published course", async () => {
    const instructor = await createInstructor("publish-twice");
    const course = await createCourse(instructor.token, "publish-twice");

    await request(app)
      .patch(`/api/v1/courses/${course.id}/publish`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    const [firstPublishedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    const originalPublishedAt = firstPublishedCourse.publishedAt?.getTime();

    await request(app)
      .patch(`/api/v1/courses/${course.id}/publish`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(409);

    const [unchangedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(unchangedCourse.status).toBe("published");
    expect(unchangedCourse.publishedAt?.getTime()).toBe(originalPublishedAt);
  });

  it("should reject publishing an archived course", async () => {
    const instructor = await createInstructor("publish-archived");
    const course = await createCourse(instructor.token, "publish-archived");

    // Publish first, then archive directly to prepare the test state.
    await request(app)
      .patch(`/api/v1/courses/${course.id}/publish`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    await db
      .update(courses)
      .set({ status: "archived" })
      .where(eq(courses.id, course.id));

    await request(app)
      .patch(`/api/v1/courses/${course.id}/publish`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(409);

    const [unchangedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(unchangedCourse.status).toBe("archived");
  });

  it("should prevent another instructor from publishing the course", async () => {
    const owner = await createInstructor("publish-owner");
    const anotherInstructor = await createInstructor("publish-other");

    const course = await createCourse(owner.token, "publish-ownership");

    await request(app)
      .patch(`/api/v1/courses/${course.id}/publish`)
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .expect(403);

    const [unchangedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(unchangedCourse.status).toBe("draft");
    expect(unchangedCourse.publishedAt).toBeNull();
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("publish-missing");

    await request(app)
      .patch("/api/v1/courses/00000000-0000-4000-8000-000000000000/publish")
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);
  });

  it("should reject requests without authentication", async () => {
    await request(app)
      .patch("/api/v1/courses/00000000-0000-4000-8000-000000000000/publish")
      .expect(401);
  });
});
