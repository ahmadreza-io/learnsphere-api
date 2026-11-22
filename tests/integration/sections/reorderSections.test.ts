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

const reorderEndpoint = (courseId: string) =>
  `/api/v1/courses/${courseId}/sections/reorder`;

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
  const title = `Reorder Test Course ${suffix}`;

  await request(app)
    .post("/api/v1/courses")
    .set("Authorization", `Bearer ${token}`)
    .send({
      title,
      description: "A course created for reorder integration tests",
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
    description: "A section created for reorder integration tests",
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

async function getSectionPositions(courseId: string) {
  const courseSections = await db
    .select({
      id: sections.id,
      position: sections.position,
    })
    .from(sections)
    .where(eq(sections.courseId, courseId));

  return courseSections.sort((a, b) => a.id.localeCompare(b.id));
}

describe("PATCH /api/v1/courses/:courseId/sections/reorder", () => {
  it("should reorder sections according to the requested order", async () => {
    const instructor = await createInstructor("reorder-success");
    const course = await createCourse(instructor.token, "reorder-success");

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

    const thirdSection = await createSection(
      course.id,
      instructor.token,
      "third",
    );

    const requestedOrder = [thirdSection.id, firstSection.id, secondSection.id];

    const response = await request(app)
      .patch(reorderEndpoint(course.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ sectionIds: requestedOrder })
      .expect(200);

    const reorderedSections = await db
      .select()
      .from(sections)
      .where(eq(sections.courseId, course.id))
      .orderBy(sections.position);

    expect(reorderedSections.map((section) => section.id)).toEqual(
      requestedOrder,
    );

    expect(reorderedSections.map((section) => section.position)).toEqual([
      1, 2, 3,
    ]);

    expect(
      response.body.data.map((section: { id: string }) => section.id),
    ).toEqual(requestedOrder);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("reorder-no-auth");
    const course = await createCourse(instructor.token, "reorder-no-auth");

    await request(app)
      .patch(reorderEndpoint(course.id))
      .send({ sectionIds: ["00000000-0000-4000-8000-000000000001"] })
      .expect(401);
  });

  it("should prevent students from reordering sections", async () => {
    const instructor = await createInstructor("reorder-student");
    const student = await createStudent("reorder-student");

    const course = await createCourse(instructor.token, "reorder-student");

    const firstSection = await createSection(
      course.id,
      instructor.token,
      "student-first",
    );

    const secondSection = await createSection(
      course.id,
      instructor.token,
      "student-second",
    );

    await request(app)
      .patch(reorderEndpoint(course.id))
      .set("Authorization", `Bearer ${student.token}`)
      .send({
        sectionIds: [secondSection.id, firstSection.id],
      })
      .expect(403);
  });

  it("should prevent another instructor from reordering sections", async () => {
    const owner = await createInstructor("reorder-owner");
    const anotherInstructor = await createInstructor("reorder-other");

    const course = await createCourse(owner.token, "reorder-ownership");

    const firstSection = await createSection(
      course.id,
      owner.token,
      "ownership-first",
    );

    const secondSection = await createSection(
      course.id,
      owner.token,
      "ownership-second",
    );

    await request(app)
      .patch(reorderEndpoint(course.id))
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .send({
        sectionIds: [secondSection.id, firstSection.id],
      })
      .expect(403);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("reorder-missing");

    await request(app)
      .patch(
        "/api/v1/courses/00000000-0000-4000-8000-000000000000/sections/reorder",
      )
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        sectionIds: ["00000000-0000-4000-8000-000000000001"],
      })
      .expect(404);
  });

  it("should reject duplicate section IDs", async () => {
    const instructor = await createInstructor("reorder-duplicate");
    const course = await createCourse(instructor.token, "reorder-duplicate");

    const firstSection = await createSection(
      course.id,
      instructor.token,
      "duplicate-first",
    );

    const secondSection = await createSection(
      course.id,
      instructor.token,
      "duplicate-second",
    );

    const originalPositions = await getSectionPositions(course.id);

    await request(app)
      .patch(reorderEndpoint(course.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        sectionIds: [firstSection.id, secondSection.id, firstSection.id],
      })
      .expect(400);

    const currentPositions = await getSectionPositions(course.id);

    expect(currentPositions).toEqual(originalPositions);
  });

  it("should reject an incomplete ordering", async () => {
    const instructor = await createInstructor("reorder-incomplete");
    const course = await createCourse(instructor.token, "reorder-incomplete");

    const firstSection = await createSection(
      course.id,
      instructor.token,
      "incomplete-first",
    );

    await createSection(course.id, instructor.token, "incomplete-second");

    await createSection(course.id, instructor.token, "incomplete-third");

    const originalPositions = await getSectionPositions(course.id);

    await request(app)
      .patch(reorderEndpoint(course.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        sectionIds: [firstSection.id],
      })
      .expect(400);

    const currentPositions = await getSectionPositions(course.id);

    expect(currentPositions).toEqual(originalPositions);
  });

  it("should reject section IDs belonging to another course", async () => {
    const instructor = await createInstructor("reorder-foreign");

    const firstCourse = await createCourse(
      instructor.token,
      "reorder-foreign-first",
    );

    const secondCourse = await createCourse(
      instructor.token,
      "reorder-foreign-second",
    );

    const firstSection = await createSection(
      firstCourse.id,
      instructor.token,
      "foreign-first",
    );

    const secondSection = await createSection(
      firstCourse.id,
      instructor.token,
      "foreign-second",
    );

    const foreignSection = await createSection(
      secondCourse.id,
      instructor.token,
      "foreign-section",
    );

    const originalPositions = await getSectionPositions(firstCourse.id);

    await request(app)
      .patch(reorderEndpoint(firstCourse.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        sectionIds: [firstSection.id, foreignSection.id],
      })
      .expect(400);

    const currentPositions = await getSectionPositions(firstCourse.id);

    expect(currentPositions).toEqual(originalPositions);
  });

  it("should reject reordering sections of an archived course", async () => {
    const instructor = await createInstructor("reorder-archived");
    const course = await createCourse(instructor.token, "reorder-archived");

    const firstSection = await createSection(
      course.id,
      instructor.token,
      "archived-first",
    );

    const secondSection = await createSection(
      course.id,
      instructor.token,
      "archived-second",
    );

    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, course.id));

    await request(app)
      .patch(reorderEndpoint(course.id))
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({
        sectionIds: [secondSection.id, firstSection.id],
      })
      .expect(409);

    const currentPositions = await getSectionPositions(course.id);

    expect(currentPositions).toEqual(
      [
        { id: firstSection.id, position: firstSection.position },
        { id: secondSection.id, position: secondSection.position },
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );
  });
});
