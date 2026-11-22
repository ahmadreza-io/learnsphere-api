import { describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import {
  courses,
  sections,
  lessons,
  users,
} from "../../../src/shared/db/schema/index.js";

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";

const validLesson = {
  title: "Introduction to TypeScript",
  content: "This lesson introduces TypeScript fundamentals.",
  resourceUrl: "https://example.com/typescript",
};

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
  const title = `Lesson Test Course ${suffix}`;

  await request(app)
    .post("/api/v1/courses")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "A course created for lesson integration tests",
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
    description: "A section created for lesson integration tests",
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

const lessonEndpoint = (courseId: string, sectionId: string) =>
  `/api/v1/courses/${courseId}/sections/${sectionId}/lessons`;

describe("POST /api/v1/courses/:courseId/sections/:sectionId/lessons", () => {
  it("should create a lesson for the course owner", async () => {
    const instructor = await createInstructor("lesson-create");
    const course = await createCourse(instructor.token, "lesson-create");
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-create",
    );

    const response = await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validLesson)
      .expect(201);

    const [createdLesson] = await db
      .select()
      .from(lessons)
      .where(
        and(
          eq(lessons.sectionId, section.id),
          eq(lessons.title, validLesson.title),
        ),
      )
      .limit(1);

    expect(createdLesson).toBeDefined();
    expect(createdLesson.title).toBe(validLesson.title);
    expect(createdLesson.content).toBe(validLesson.content);
    expect(createdLesson.resourceUrl).toBe(validLesson.resourceUrl);
    expect(createdLesson.sectionId).toBe(section.id);
    expect(createdLesson.position).toBe(1);

    expect(response.body.data.id).toBe(createdLesson.id);
  });

  it("should assign the next position to subsequent lessons", async () => {
    const instructor = await createInstructor("lesson-position");
    const course = await createCourse(instructor.token, "lesson-position");
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-position",
    );

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validLesson)
      .expect(201);

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        ...validLesson,
        title: "Advanced TypeScript",
      })
      .expect(201);

    const createdLessons = await db
      .select()
      .from(lessons)
      .where(eq(lessons.sectionId, section.id))
      .orderBy(lessons.position);

    expect(createdLessons).toHaveLength(2);
    expect(createdLessons.map((lesson) => lesson.position)).toEqual([1, 2]);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("lesson-no-auth");
    const course = await createCourse(instructor.token, "lesson-no-auth");
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-no-auth",
    );

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .send(validLesson)
      .expect(401);
  });

  it("should prevent students from creating lessons", async () => {
    const instructor = await createInstructor("lesson-student");
    const student = await createStudent("lesson-student");

    const course = await createCourse(instructor.token, "lesson-student");
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-student",
    );

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send(validLesson)
      .expect(403);
  });

  it("should prevent another instructor from creating lessons", async () => {
    const owner = await createInstructor("lesson-owner");
    const anotherInstructor = await createInstructor("lesson-other");

    const course = await createCourse(owner.token, "lesson-ownership");
    const section = await createSection(
      course.id,
      owner.token,
      "lesson-ownership",
    );

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .send(validLesson)
      .expect(403);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("lesson-missing-course");

    await request(app)
      .post(
        "/api/v1/courses/00000000-0000-4000-8000-000000000000/sections/00000000-0000-4000-8000-000000000001/lessons",
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validLesson)
      .expect(404);
  });

  it("should return 404 when the section does not belong to the course", async () => {
    const instructor = await createInstructor("lesson-parent");

    const firstCourse = await createCourse(
      instructor.token,
      "lesson-parent-first",
    );

    const secondCourse = await createCourse(
      instructor.token,
      "lesson-parent-second",
    );

    const section = await createSection(
      firstCourse.id,
      instructor.token,
      "lesson-parent",
    );

    await request(app)
      .post(lessonEndpoint(secondCourse.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validLesson)
      .expect(404);
  });

  it("should reject creating lessons in archived courses", async () => {
    const instructor = await createInstructor("lesson-archived");
    const course = await createCourse(instructor.token, "lesson-archived");

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-archived",
    );

    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, course.id));

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validLesson)
      .expect(409);

    const existingLessons = await db
      .select()
      .from(lessons)
      .where(eq(lessons.sectionId, section.id));

    expect(existingLessons).toHaveLength(0);
  });

  it("should reject invalid lesson data", async () => {
    const instructor = await createInstructor("lesson-validation");
    const course = await createCourse(instructor.token, "lesson-validation");

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-validation",
    );

    await request(app)
      .post(lessonEndpoint(course.id, section.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        ...validLesson,
        title: "",
      })
      .expect(400);
  });
});
