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

const lessonEndpoint = (
  courseId: string,
  sectionId: string,
  lessonId: string,
) => `/api/v1/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}`;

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

async function createLesson(
  courseId: string,
  sectionId: string,
  token: string,
  suffix: string,
) {
  const lessonData = {
    ...validLesson,
    title: `Lesson ${suffix}`,
  };

  await request(app)
    .post(`/api/v1/courses/${courseId}/sections/${sectionId}/lessons`)
    .set("Authorization", `Bearer ${token}`)
    .send(lessonData)
    .expect(201);

  const [lesson] = await db
    .select()
    .from(lessons)
    .where(
      and(
        eq(lessons.sectionId, sectionId),
        eq(lessons.title, lessonData.title),
      ),
    )
    .limit(1);

  if (!lesson) {
    throw new Error("Lesson was not created");
  }

  return lesson;
}

describe("DELETE /api/v1/courses/:courseId/sections/:sectionId/lessons/:lessonId", () => {
  it("should delete a lesson owned by the instructor", async () => {
    const instructor = await createInstructor("lesson-delete");
    const course = await createCourse(instructor.token, "lesson-delete");

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-delete",
    );

    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "delete",
    );

    await request(app)
      .delete(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(200);

    const deletedLesson = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id));

    expect(deletedLesson).toHaveLength(0);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("lesson-delete-no-auth");
    const course = await createCourse(
      instructor.token,
      "lesson-delete-no-auth",
    );

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-delete-no-auth",
    );

    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "no-auth",
    );

    await request(app)
      .delete(lessonEndpoint(course.id, section.id, lesson.id))
      .expect(401);
  });

  it("should prevent students from deleting lessons", async () => {
    const instructor = await createInstructor("lesson-delete-student");
    const student = await createStudent("lesson-delete-student");

    const course = await createCourse(
      instructor.token,
      "lesson-delete-student",
    );

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-delete-student",
    );

    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "student",
    );

    await request(app)
      .delete(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`)
      .expect(403);

    const [existingLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(existingLesson).toBeDefined();
  });

  it("should prevent another instructor from deleting the lesson", async () => {
    const owner = await createInstructor("lesson-delete-owner");
    const anotherInstructor = await createInstructor("lesson-delete-other");

    const course = await createCourse(owner.token, "lesson-delete-ownership");

    const section = await createSection(
      course.id,
      owner.token,
      "lesson-delete-ownership",
    );

    const lesson = await createLesson(
      course.id,
      section.id,
      owner.token,
      "ownership",
    );

    await request(app)
      .delete(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .expect(403);

    const [existingLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(existingLesson).toBeDefined();
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("lesson-delete-missing-course");

    await request(app)
      .delete(
        "/api/v1/courses/00000000-0000-4000-8000-000000000000/sections/00000000-0000-4000-8000-000000000001/lessons/00000000-0000-4000-8000-000000000002",
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);
  });

  it("should return 404 when the section does not belong to the course", async () => {
    const instructor = await createInstructor("lesson-delete-parent");

    const firstCourse = await createCourse(
      instructor.token,
      "lesson-delete-parent-first",
    );

    const secondCourse = await createCourse(
      instructor.token,
      "lesson-delete-parent-second",
    );

    const section = await createSection(
      firstCourse.id,
      instructor.token,
      "lesson-delete-parent",
    );

    const lesson = await createLesson(
      firstCourse.id,
      section.id,
      instructor.token,
      "parent",
    );

    await request(app)
      .delete(lessonEndpoint(secondCourse.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);

    const [existingLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(existingLesson).toBeDefined();
  });

  it("should return 404 when the lesson does not exist", async () => {
    const instructor = await createInstructor("lesson-delete-missing");

    const course = await createCourse(
      instructor.token,
      "lesson-delete-missing",
    );

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-delete-missing",
    );

    await request(app)
      .delete(
        lessonEndpoint(
          course.id,
          section.id,
          "00000000-0000-4000-8000-000000000002",
        ),
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(404);
  });

  it("should reject deleting lessons from archived courses", async () => {
    const instructor = await createInstructor("lesson-delete-archived");

    const course = await createCourse(
      instructor.token,
      "lesson-delete-archived",
    );

    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-delete-archived",
    );

    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "archived",
    );

    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, course.id));

    await request(app)
      .delete(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .expect(409);

    const [existingLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(existingLesson).toBeDefined();
  });
});
