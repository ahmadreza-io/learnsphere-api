import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { users, courses } from "../../../src/shared/db/schema/index.js";

// Create an instructor and return an access token.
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

describe("PATCH /api/v1/courses/:courseId/archive", () => {
  it("should archive a published course and preserve its publishedAt timestamp", async () => {
    const instructor = await createInstructor("archive-owner");
    const course = await createCourse(instructor.token, "success");

    await publishCourse(course.id, instructor.token);

    const [publishedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    if (!publishedCourse?.publishedAt) {
      throw new Error("Course was not published");
    }

    const originalPublishedAt = publishedCourse.publishedAt.getTime();

    await request(app)
      .patch(`/api/v1/courses/${course.id}/archive`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    const [archivedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(archivedCourse.status).toBe("archived");
    expect(archivedCourse.publishedAt?.getTime()).toBe(originalPublishedAt);
  });

  it("should allow repeated archive requests without changing the result", async () => {
    const instructor = await createInstructor("archive-repeat");
    const course = await createCourse(instructor.token, "repeat");

    await publishCourse(course.id, instructor.token);

    const firstResponse = await request(app)
      .patch(`/api/v1/courses/${course.id}/archive`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    const secondResponse = await request(app)
      .patch(`/api/v1/courses/${course.id}/archive`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    expect(firstResponse.body.data.status).toBe("archived");
    expect(secondResponse.body.data.status).toBe("archived");

    const [archivedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(archivedCourse.status).toBe("archived");
  });

  it("should reject archiving a draft course", async () => {
    const instructor = await createInstructor("archive-draft");
    const course = await createCourse(instructor.token, "draft");

    await request(app)
      .patch(`/api/v1/courses/${course.id}/archive`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(409);

    const [unchangedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(unchangedCourse.status).toBe("draft");
    expect(unchangedCourse.publishedAt).toBeNull();
  });

  it("should prevent another instructor from archiving the course", async () => {
    const owner = await createInstructor("archive-owner");
    const anotherInstructor = await createInstructor("archive-other");

    const course = await createCourse(owner.token, "ownership");

    await publishCourse(course.id, owner.token);

    await request(app)
      .patch(`/api/v1/courses/${course.id}/archive`)
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .expect(403);

    const [unchangedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    expect(unchangedCourse.status).toBe("published");
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("archive-missing");

    await request(app)
      .patch("/api/v1/courses/00000000-0000-4000-8000-000000000000/archive")
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);
  });

  it("should reject requests without authentication", async () => {
    await request(app)
      .patch("/api/v1/courses/00000000-0000-4000-8000-000000000000/archive")
      .expect(401);
  });
});
