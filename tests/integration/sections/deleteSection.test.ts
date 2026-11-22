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

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";

async function createInstructor(suffix: string) {
  const credentials = {
    name: "Test Instructor",
    email: `instructor-${suffix}@example.com`,
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(credentials).expect(201);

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
    .post(loginEndpoint)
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

async function createStudent(suffix: string) {
  const credentials = {
    name: "Test Student",
    email: `student-${suffix}@example.com`,
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(credentials).expect(201);

  const loginResponse = await request(app)
    .post(loginEndpoint)
    .send({
      email: credentials.email,
      password: credentials.password,
    })
    .expect(200);

  return {
    token: loginResponse.body.data.accessToken as string,
  };
}

async function createCourse(token: string, suffix: string) {
  const title = `Section Test Course ${suffix}`;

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
    description: "A section created for deletion integration tests",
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

describe("DELETE /api/v1/courses/:courseId/sections/:sectionId", () => {
  it("should delete a section owned by the instructor", async () => {
    const instructor = await createInstructor("delete-success");
    const course = await createCourse(instructor.token, "delete-success");
    const section = await createSection(
      course.id,
      instructor.token,
      "delete-success",
    );

    await request(app)
      .delete(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    const deletedSection = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(deletedSection).toHaveLength(0);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("delete-no-auth");
    const course = await createCourse(instructor.token, "delete-no-auth");
    const section = await createSection(
      course.id,
      instructor.token,
      "delete-no-auth",
    );

    await request(app)
      .delete(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .expect(401);
  });

  it("should prevent students from deleting sections", async () => {
    const instructor = await createInstructor("delete-student");
    const student = await createStudent("delete-student");
    const course = await createCourse(instructor.token, "delete-student");
    const section = await createSection(
      course.id,
      instructor.token,
      "delete-student",
    );

    await request(app)
      .delete(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${student.token}`)
      .expect(403);

    const [existingSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(existingSection).toBeDefined();
  });

  it("should prevent another instructor from deleting the section", async () => {
    const owner = await createInstructor("delete-owner");
    const anotherInstructor = await createInstructor("delete-other");

    const course = await createCourse(owner.token, "delete-ownership");
    const section = await createSection(
      course.id,
      owner.token,
      "delete-ownership",
    );

    await request(app)
      .delete(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .expect(403);

    const [existingSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(existingSection).toBeDefined();
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("delete-missing-course");

    await request(app)
      .delete(
        "/api/v1/courses/00000000-0000-4000-8000-000000000000/sections/00000000-0000-4000-8000-000000000001",
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);
  });

  it("should return 404 when the section does not belong to the course", async () => {
    const instructor = await createInstructor("delete-parent");

    const firstCourse = await createCourse(
      instructor.token,
      "delete-parent-first",
    );

    const secondCourse = await createCourse(
      instructor.token,
      "delete-parent-second",
    );

    const section = await createSection(
      firstCourse.id,
      instructor.token,
      "delete-parent",
    );

    await request(app)
      .delete(`/api/v1/courses/${secondCourse.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);

    const [existingSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(existingSection).toBeDefined();
  });

  it("should reject deleting sections from archived courses", async () => {
    const instructor = await createInstructor("delete-archived");
    const course = await createCourse(instructor.token, "delete-archived");
    const section = await createSection(
      course.id,
      instructor.token,
      "delete-archived",
    );

    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, course.id));

    await request(app)
      .delete(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(409);

    const [existingSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(existingSection).toBeDefined();
  });
});
