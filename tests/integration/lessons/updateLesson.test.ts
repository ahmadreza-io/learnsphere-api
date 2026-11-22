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

const validUpdatedLesson = {
  title: "Updated Lesson",
  content: "Updated lesson content.",
  resourceUrl: "https://example.com/updated-lesson",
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

async function createLesson(
  courseId: string,
  sectionId: string,
  token: string,
  suffix: string,
) {
  const lessonData = {
    ...validUpdatedLesson,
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

const lessonEndpoint = (
  courseId: string,
  sectionId: string,
  lessonId: string,
) => `/api/v1/courses/${courseId}/sections/${sectionId}/lessons/${lessonId}`;

describe("PATCH /api/v1/courses/:courseId/sections/:sectionId/lessons/:lessonId", () => {
  it("should update a lesson owned by the instructor", async () => {
    const instructor = await createInstructor("lesson-update");
    const course = await createCourse(instructor.token, "lesson-update");
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-update",
    );
    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "update",
    );

    const response = await request(app)
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        title: "Updated TypeScript Introduction",
        content: "Updated lesson content.",
        resourceUrl: "https://example.com/updated-typescript",
      })
      .expect(200);

    const [updatedLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(updatedLesson.title).toBe("Updated TypeScript Introduction");
    expect(updatedLesson.content).toBe("Updated lesson content.");
    expect(updatedLesson.resourceUrl).toBe(
      "https://example.com/updated-typescript",
    );
    expect(updatedLesson.sectionId).toBe(section.id);

    expect(response.body.data.id).toBe(lesson.id);
    expect(response.body.data.title).toBe("Updated TypeScript Introduction");
  });

  it("should preserve fields that are not included in a partial update", async () => {
    const instructor = await createInstructor("lesson-partial");
    const course = await createCourse(instructor.token, "lesson-partial");
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-partial",
    );
    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "partial",
    );

    await request(app)
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        title: "New Lesson Title",
      })
      .expect(200);

    const [updatedLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(updatedLesson.title).toBe("New Lesson Title");
    expect(updatedLesson.content).toBe(lesson.content);
    expect(updatedLesson.resourceUrl).toBe(lesson.resourceUrl);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("lesson-update-no-auth");
    const course = await createCourse(
      instructor.token,
      "lesson-update-no-auth",
    );
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-update-no-auth",
    );
    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "no-auth",
    );

    await request(app)
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .send({ title: "Updated Lesson" })
      .expect(401);
  });

  it("should prevent students from updating lessons", async () => {
    const instructor = await createInstructor("lesson-update-student");
    const student = await createStudent("lesson-update-student");

    const course = await createCourse(
      instructor.token,
      "lesson-update-student",
    );
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-update-student",
    );
    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "student",
    );

    await request(app)
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({ title: "Updated Lesson" })
      .expect(403);
  });

  it("should prevent another instructor from updating the lesson", async () => {
    const owner = await createInstructor("lesson-update-owner");
    const anotherInstructor = await createInstructor("lesson-update-other");

    const course = await createCourse(owner.token, "lesson-update-ownership");
    const section = await createSection(
      course.id,
      owner.token,
      "lesson-update-ownership",
    );
    const lesson = await createLesson(
      course.id,
      section.id,
      owner.token,
      "ownership",
    );

    await request(app)
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .send({ title: "Updated Lesson" })
      .expect(403);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("lesson-update-missing-course");

    await request(app)
      .patch(
        "/api/v1/courses/00000000-0000-4000-8000-000000000000/sections/00000000-0000-4000-8000-000000000001/lessons/00000000-0000-4000-8000-000000000002",
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Lesson" })
      .expect(404);
  });

  it("should return 404 when the section does not belong to the course", async () => {
    const instructor = await createInstructor("lesson-update-parent");

    const firstCourse = await createCourse(
      instructor.token,
      "lesson-update-parent-first",
    );
    const secondCourse = await createCourse(
      instructor.token,
      "lesson-update-parent-second",
    );

    const section = await createSection(
      firstCourse.id,
      instructor.token,
      "lesson-update-parent",
    );

    await request(app)
      .patch(
        lessonEndpoint(
          secondCourse.id,
          section.id,
          "00000000-0000-4000-8000-000000000002",
        ),
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Lesson" })
      .expect(404);
  });

  it("should return 404 when the lesson does not exist", async () => {
    const instructor = await createInstructor("lesson-update-missing-lesson");
    const course = await createCourse(
      instructor.token,
      "lesson-update-missing-lesson",
    );
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-update-missing-lesson",
    );

    await request(app)
      .patch(
        lessonEndpoint(
          course.id,
          section.id,
          "00000000-0000-4000-8000-000000000002",
        ),
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Lesson" })
      .expect(404);
  });

  it("should reject updates to lessons in archived courses", async () => {
    const instructor = await createInstructor("lesson-update-archived");
    const course = await createCourse(
      instructor.token,
      "lesson-update-archived",
    );
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-update-archived",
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
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "Updated Lesson" })
      .expect(409);

    const [unchangedLesson] = await db
      .select()
      .from(lessons)
      .where(eq(lessons.id, lesson.id))
      .limit(1);

    expect(unchangedLesson.title).toBe(lesson.title);
  });

  it("should reject invalid lesson data", async () => {
    const instructor = await createInstructor("lesson-update-validation");
    const course = await createCourse(
      instructor.token,
      "lesson-update-validation",
    );
    const section = await createSection(
      course.id,
      instructor.token,
      "lesson-update-validation",
    );
    const lesson = await createLesson(
      course.id,
      section.id,
      instructor.token,
      "validation",
    );

    await request(app)
      .patch(lessonEndpoint(course.id, section.id, lesson.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "" })
      .expect(400);
  });
});
