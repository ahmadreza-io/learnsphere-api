import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import {
  sections,
  courses,
  users,
} from "../../../src/shared/db/schema/index.js";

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
    token: loginResponse.body.data.accessToken as string,
  };
}

async function createCourse(token: string, suffix: string) {
  const title = `Section Listing Course ${suffix}`;

  await request(app)
    .post("/api/v1/courses")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "A course created for section integration tests",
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

async function createSection(courseId: string, token: string, suffix: string) {
  const sectionData = {
    title: `Section ${suffix}`,
    description: "A section created for integration tests",
  };

  await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set("Authorization", `Bearer ${token}`)
    .send(sectionData)
    .expect(201);

  const [section] = await db
    .select()
    .from(sections)
    .where(
      and(
        eq(sections.courseId, courseId),
        eq(sections.title, sectionData.title),
      ),
    )
    .limit(1);

  if (!section) {
    throw new Error("Section was not created");
  }

  return section;
}

async function publishCourse(courseId: string, token: string) {
  await request(app)
    .patch(`/api/v1/courses/${courseId}/publish`)
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
}

describe("GET /api/v1/courses/:courseId/sections", () => {
  it("should return sections of a published course in ascending position order", async () => {
    const instructor = await createInstructor("sections-list");
    const course = await createCourse(instructor.token, "sections-list");

    const firstSection = await createSection(
      course.id,
      instructor.token,
      "first",
    );

    const secondSection = await createSection(
      course.id,
      instructor.token,
      "second",
    );

    // Reverse their positions to verify the API sorts by position.
    const firstPosition = firstSection.position;
    const secondPosition = secondSection.position;
    const temporaryPosition = Math.max(firstPosition, secondPosition) + 100;

    await db
      .update(sections)
      .set({ position: temporaryPosition })
      .where(eq(sections.id, firstSection.id));

    await db
      .update(sections)
      .set({ position: firstPosition })
      .where(eq(sections.id, secondSection.id));

    await db
      .update(sections)
      .set({ position: secondPosition })
      .where(eq(sections.id, firstSection.id));

    await publishCourse(course.id, instructor.token);

    // No authentication header: this endpoint is public.
    const response = await request(app)
      .get(`/api/v1/courses/${course.id}/sections`)
      .expect(200);

    expect(response.body.data).toHaveLength(2);

    expect(
      response.body.data.map((section: { id: string }) => section.id),
    ).toEqual([secondSection.id, firstSection.id]);

    expect(
      response.body.data.map(
        (section: { position: number }) => section.position,
      ),
    ).toEqual(
      [
        ...response.body.data.map(
          (section: { position: number }) => section.position,
        ),
      ].sort((a: number, b: number) => a - b),
    );
  });

  it("should return an empty array when a published course has no sections", async () => {
    const instructor = await createInstructor("sections-empty");
    const course = await createCourse(instructor.token, "sections-empty");

    await publishCourse(course.id, instructor.token);

    const response = await request(app)
      .get(`/api/v1/courses/${course.id}/sections`)
      .expect(200);

    expect(response.body.data).toEqual([]);
  });

  it("should not expose sections of a draft course", async () => {
    const instructor = await createInstructor("sections-draft");
    const course = await createCourse(instructor.token, "sections-draft");

    await createSection(course.id, instructor.token, "draft");

    await request(app).get(`/api/v1/courses/${course.id}/sections`).expect(404);
  });

  it("should not expose sections of an archived course", async () => {
    const instructor = await createInstructor("sections-archived");
    const course = await createCourse(instructor.token, "sections-archived");

    await createSection(course.id, instructor.token, "archived");
    await publishCourse(course.id, instructor.token);

    // Prepare the archived state directly in the database.
    await db
      .update(courses)
      .set({
        status: "archived",
        updatedAt: new Date(),
      })
      .where(eq(courses.id, course.id));

    const [archivedCourse] = await db
      .select()
      .from(courses)
      .where(eq(courses.id, course.id))
      .limit(1);

    // publishedAt remains populated, satisfying the course constraint.
    expect(archivedCourse.status).toBe("archived");
    expect(archivedCourse.publishedAt).not.toBeNull();

    await request(app).get(`/api/v1/courses/${course.id}/sections`).expect(404);
  });

  it("should return 404 when the course does not exist", async () => {
    await request(app)
      .get("/api/v1/courses/00000000-0000-4000-8000-000000000000/sections")
      .expect(404);
  });
});
