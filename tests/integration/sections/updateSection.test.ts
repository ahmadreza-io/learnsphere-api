import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq, and } from "drizzle-orm";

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
  const title = `Section ${suffix}`;

  await request(app)
    .post(`/api/v1/courses/${courseId}/sections`)
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "A section created for update integration tests",
    })
    .expect(201);

  const [section] = await db
    .select()
    .from(sections)
    .where(and(eq(sections.courseId, courseId), eq(sections.title, title)))
    .limit(1);

  if (!section) {
    throw new Error("Section was not created");
  }

  return section;
}

describe("PATCH /api/v1/courses/:courseId/sections/:sectionId", () => {
  it("should update a section owned by the instructor", async () => {
    const instructor = await createInstructor("update-success");
    const course = await createCourse(instructor.token, "update-success");
    const section = await createSection(
      course.id,
      instructor.token,
      "update-success",
    );

    const response = await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        title: "Updated Introduction",
        description: "Updated section description",
      })
      .expect(200);

    const [updatedSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(updatedSection.title).toBe("Updated Introduction");
    expect(updatedSection.description).toBe("Updated section description");
    expect(updatedSection.courseId).toBe(course.id);
    expect(response.body.data.title).toBe("Updated Introduction");
  });

  it("should preserve fields that are not included in a partial update", async () => {
    const instructor = await createInstructor("update-partial");
    const course = await createCourse(instructor.token, "update-partial");
    const section = await createSection(
      course.id,
      instructor.token,
      "update-partial",
    );

    await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        title: "New Section Title",
      })
      .expect(200);

    const [updatedSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(updatedSection.title).toBe("New Section Title");
    expect(updatedSection.description).toBe(section.description);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("update-no-auth");
    const course = await createCourse(instructor.token, "update-no-auth");
    const section = await createSection(
      course.id,
      instructor.token,
      "update-no-auth",
    );

    await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .send({ title: "Updated Introduction" })
      .expect(401);
  });

  it("should prevent students from updating sections", async () => {
    const instructor = await createInstructor("update-student");
    const student = await createStudent("update-student");
    const course = await createCourse(instructor.token, "update-student");
    const section = await createSection(
      course.id,
      instructor.token,
      "update-student",
    );

    await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${student.token}`)
      .send({ title: "Updated Introduction" })
      .expect(403);
  });

  it("should prevent another instructor from updating the section", async () => {
    const owner = await createInstructor("update-owner");
    const anotherInstructor = await createInstructor("update-other");

    const course = await createCourse(owner.token, "update-ownership");
    const section = await createSection(
      course.id,
      owner.token,
      "update-ownership",
    );

    await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .send({ title: "Updated Introduction" })
      .expect(403);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("update-missing-course");

    await request(app)
      .patch(
        "/api/v1/courses/00000000-0000-4000-8000-000000000000/sections/00000000-0000-4000-8000-000000000001",
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Introduction" })
      .expect(404);
  });

  it("should return 404 when the section does not belong to the course", async () => {
    const instructor = await createInstructor("update-section-parent");

    const firstCourse = await createCourse(
      instructor.token,
      "update-parent-first",
    );

    const secondCourse = await createCourse(
      instructor.token,
      "update-parent-second",
    );

    const section = await createSection(
      firstCourse.id,
      instructor.token,
      "update-parent",
    );

    await request(app)
      .patch(`/api/v1/courses/${secondCourse.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Introduction" })
      .expect(404);
  });

  it("should reject updates to sections of archived courses", async () => {
    const instructor = await createInstructor("update-archived");
    const course = await createCourse(instructor.token, "update-archived");
    const section = await createSection(
      course.id,
      instructor.token,
      "update-archived",
    );

    // Prepare the archived course state.
    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, course.id));

    await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Introduction" })
      .expect(409);

    const [unchangedSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.id, section.id))
      .limit(1);

    expect(unchangedSection.title).toBe(section.title);
  });

  it("should reject invalid update data", async () => {
    const instructor = await createInstructor("update-validation");
    const course = await createCourse(instructor.token, "update-validation");
    const section = await createSection(
      course.id,
      instructor.token,
      "update-validation",
    );

    await request(app)
      .patch(`/api/v1/courses/${course.id}/sections/${section.id}`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "" })
      .expect(400);
  });
});
