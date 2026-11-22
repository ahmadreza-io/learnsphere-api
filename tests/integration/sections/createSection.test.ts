import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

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

async function createCourse(token: string, suffix: string) {
  const title = `Section Test Course ${suffix}`;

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

async function createUser(email: string) {
  const credentials = {
    name: "Test User",
    email,
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(credentials).expect(201);

  const [user] = await db.select().from(users).where(eq(users.email, email));

  if (!user) {
    throw new Error("User was not created");
  }

  return {
    userId: user.id,
    email,
    password: credentials.password,
  };
}

async function createStudent(suffix: string) {
  const email = `student-${suffix}@example.com`;
  const user = await createUser(email);

  const loginResponse = await request(app)
    .post(loginEndpoint)
    .send({
      email: user.email,
      password: user.password,
    })
    .expect(200);

  return {
    ...user,
    accessToken: loginResponse.body.data.accessToken as string,
  };
}

const validSection = {
  title: "Introduction",
  description: "Introduction to the course fundamentals.",
};
describe("POST /api/v1/courses/:courseId/sections", () => {
  it("should create a section for the course owner", async () => {
    const instructor = await createInstructor("section-create");
    const course = await createCourse(instructor.token, "section-create");

    const response = await request(app)
      .post(`/api/v1/courses/${course.id}/sections`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validSection)
      .expect(201);

    const [createdSection] = await db
      .select()
      .from(sections)
      .where(eq(sections.courseId, course.id))
      .limit(1);

    expect(createdSection).toBeDefined();
    expect(createdSection.title).toBe(validSection.title);
    expect(createdSection.description).toBe(validSection.description);
    expect(createdSection.courseId).toBe(course.id);

    expect(response.body.data.title).toBe(validSection.title);
  });

  it("should reject requests without authentication", async () => {
    const instructor = await createInstructor("section-no-auth");
    const course = await createCourse(instructor.token, "section-no-auth");

    await request(app)
      .post(`/api/v1/courses/${course.id}/sections`)
      .send({ title: "Introduction" })
      .expect(401);
  });

  it("should prevent students from creating sections", async () => {
    const instructor = await createInstructor("section-student");
    const student = await createStudent("section-student");
    const course = await createCourse(instructor.token, "section-student");

    await request(app)
      .post(`/api/v1/courses/${course.id}/sections`)
      .set("Authorization", `Bearer ${student.accessToken}`)
      .send({ title: "Introduction" })
      .expect(403);
  });

  it("should prevent another instructor from creating sections", async () => {
    const owner = await createInstructor("section-owner");
    const anotherInstructor = await createInstructor("section-other");
    const course = await createCourse(owner.token, "section-ownership");

    await request(app)
      .post(`/api/v1/courses/${course.id}/sections`)
      .set("Authorization", `Bearer ${anotherInstructor.token}`)
      .send(validSection)
      .expect(403);
  });

  it("should return 404 when the course does not exist", async () => {
    const instructor = await createInstructor("section-missing");

    await request(app)
      .post("/api/v1/courses/00000000-0000-4000-8000-000000000000/sections")
      .set("Authorization", `Bearer ${instructor.token}`)
      .send(validSection)
      .expect(404);
  });

  it("should reject invalid section data", async () => {
    const instructor = await createInstructor("section-validation");
    const course = await createCourse(instructor.token, "section-validation");

    await request(app)
      .post(`/api/v1/courses/${course.id}/sections`)
      .set("Authorization", `Bearer ${instructor.token}`)
      .send({ title: "" })
      .expect(400);
  });
});
