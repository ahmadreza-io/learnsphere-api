import { describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";

import { app } from "../../../src/app.js";
import { db } from "../../../src/shared/db/client.js";
import { users, courses } from "../../../src/shared/db/schema/index.js";

const registerEndpoint = "/api/v1/auth/register";
const loginEndpoint = "/api/v1/auth/login";
const coursesEndpoint = "/api/v1/courses";

async function createInstructor() {
  const credentials = {
    name: "Test Instructor",
    email: "courses-instructor@example.com",
    password: "StrongPassword123!",
  };

  await request(app).post(registerEndpoint).send(credentials).expect(201);

  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.email, credentials.email));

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

  return loginResponse.body.data.accessToken as string;
}

async function createCourse(accessToken: string, title: string) {
  await request(app)
    .post(coursesEndpoint)
    .set("Authorization", `Bearer ${accessToken}`)
    .send({
      title,
      description: "Integration testing course description.",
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

async function archiveCourse(accessToken: string, courseId: string) {
  const response = await request(app)
    .patch(`${coursesEndpoint}/${courseId}/archive`)
    .set("Authorization", `Bearer ${accessToken}`);

  console.log("Archive status:", response.status);
  console.log("Archive response:", response.body);

  expect(response.status).toBe(200);
}

describe("GET /api/v1/courses", () => {
  it("should return only published courses", async () => {
    const accessToken = await createInstructor();

    const publishedCourseId = await createCourse(
      accessToken,
      "Published TypeScript Course",
    );

    const draftCourseId = await createCourse(
      accessToken,
      "Draft TypeScript Course",
    );

    const archivedCourseId = await createCourse(
      accessToken,
      "Archived TypeScript Course",
    );

    await publishCourse(accessToken, publishedCourseId);

    await db
      .update(courses)
      .set({
        status: "archived",
        publishedAt: new Date(),
      })
      .where(eq(courses.id, archivedCourseId));

    const response = await request(app).get(coursesEndpoint).expect(200);

    const listedCourses = response.body.data.courses;

    expect(listedCourses).toHaveLength(1);
    expect(listedCourses[0].title).toBe("Published TypeScript Course");
    expect(listedCourses[0].status).toBe("published");
  });

  it("should return an empty list when no courses are published", async () => {
    const accessToken = await createInstructor();

    await createCourse(accessToken, "Draft Course");

    const response = await request(app).get(coursesEndpoint).expect(200);

    expect(response.body.data.courses).toHaveLength(0);
  });

  it("should filter published courses by search term", async () => {
    const accessToken = await createInstructor();

    const matchingCourseId = await createCourse(
      accessToken,
      "Advanced TypeScript",
    );

    const unrelatedCourseId = await createCourse(
      accessToken,
      "Introduction to PostgreSQL",
    );

    await publishCourse(accessToken, matchingCourseId);
    await publishCourse(accessToken, unrelatedCourseId);

    const response = await request(app)
      .get(coursesEndpoint)
      .query({ search: "TypeScript" })
      .expect(200);

    const listedCourses = response.body.data.courses;

    expect(listedCourses).toHaveLength(1);
    expect(listedCourses[0].title).toBe("Advanced TypeScript");
  });

  it("should paginate published courses", async () => {
    const accessToken = await createInstructor();

    const courseTitles = ["Course One", "Course Two", "Course Three"];

    for (const title of courseTitles) {
      const courseId = await createCourse(accessToken, title);
      await publishCourse(accessToken, courseId);
    }

    const response = await request(app)
      .get(coursesEndpoint)
      .query({ page: 1, limit: 2 })
      .expect(200);

    expect(response.body.data.courses).toHaveLength(2);
    expect(response.body.data.pagination.total).toBe(3);
    expect(response.body.data.pagination.totalPages).toBe(2);
  });
});
