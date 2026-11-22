import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { users, courses } from "../../../src/shared/db/schema/index.js";

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";
const coursesEndpoint = "/api/v1/courses";

async function createInstructor(email: string) {
  const credentials = {
    name: "Test Instructor",
    email,
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(credentials).expect(201);

  const [user] = await db.select().from(users).where(eq(users.email, email));

  await db
    .update(users)
    .set({ role: "instructor" })
    .where(eq(users.id, user.id));

  const loginResponse = await request(app)
    .post(loginEndpoint)
    .send({
      email,
      password: credentials.password,
    })
    .expect(200);

  return {
    userId: user.id,
    accessToken: loginResponse.body.data.accessToken as string,
  };
}

async function createCourse(accessToken: string, title: string) {
  await request(app)
    .post(coursesEndpoint)
    .set("Authorization", `Bearer ${accessToken}`)
    .send({
      title,
      description: "Integration testing course.",
    })
    .expect(201);

  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.title, title));

  return course.id;
}

async function publishCourse(accessToken: string, courseId: string) {
  await request(app)
    .patch(`${coursesEndpoint}/${courseId}/publish`)
    .set("Authorization", `Bearer ${accessToken}`)
    .expect(200);
}

describe("GET /api/v1/courses/:courseId", () => {
  it("should return a published course", async () => {
    const instructor = await createInstructor("published@example.com");

    const courseId = await createCourse(
      instructor.accessToken,
      "Published Course",
    );

    await publishCourse(instructor.accessToken, courseId);

    const response = await request(app)
      .get(`${coursesEndpoint}/${courseId}`)
      .expect(200);

    expect(response.body.success).toBe(true);
    expect(response.body.data.id).toBe(courseId);
    expect(response.body.data.title).toBe("Published Course");
    expect(response.body.data.status).toBe("published");
  });

  it("should not return a draft course", async () => {
    const instructor = await createInstructor("draft@example.com");

    const courseId = await createCourse(instructor.accessToken, "Draft Course");

    const response = await request(app)
      .get(`${coursesEndpoint}/${courseId}`)
      .expect(404);

    expect(response.body.success).toBe(false);
  });

  it("should not return an archived course", async () => {
    const instructor = await createInstructor("archived@example.com");

    const courseId = await createCourse(
      instructor.accessToken,
      "Archived Course",
    );

    await publishCourse(instructor.accessToken, courseId);

    // Prepare the archived state directly for this visibility test.
    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, courseId));

    const response = await request(app)
      .get(`${coursesEndpoint}/${courseId}`)
      .expect(404);

    expect(response.body.success).toBe(false);
  });

  it("should return 404 when the course does not exist", async () => {
    const nonexistentCourseId = "00000000-0000-4000-8000-000000000000";

    const response = await request(app)
      .get(`${coursesEndpoint}/${nonexistentCourseId}`)
      .expect(404);

    expect(response.body.success).toBe(false);
  });

  it("should reject an invalid course UUID", async () => {
    const response = await request(app)
      .get(`${coursesEndpoint}/invalid-id`)
      .expect(400);

    expect(response.body.success).toBe(false);
  });
});
