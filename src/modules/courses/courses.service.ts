import { eq, and, asc, count, desc, ilike } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import { courses, users } from "@/shared/db/schema/index.js";

import {
  ForbiddenError,
  ConflictError,
  NotFoundError,
} from "@/shared/errors/app.error.js";

import type {
  Course,
  CreateCourseInput,
  ListCoursesQuery,
  listCoursesResult,
} from "./courses.types.js";

const MAX_SLUG_ATTEMPTS = 100;

// Convert a course title into a URL-friendly slug.
function generateSlug(title: string) {
  return (
    title
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "course"
  );
}

// Create a course and associate it with its instructor.
export const courseService = {
  async createCourse(
    instructorId: string,
    input: CreateCourseInput,
  ): Promise<Course> {
    return db.transaction(async (tx) => {
      // 1. Verify that the instructor exists.
      // FOR SHARE prevents the user from being deleted or
      // having their role changed while this transaction runs.
      const [instructor] = await tx
        .select({
          id: users.id,
          role: users.role,
        })
        .from(users)
        .where(eq(users.id, instructorId))
        .limit(1)
        .for("share");

      if (!instructor) {
        throw new NotFoundError("Instructor account not found");
      }

      // 2. Verify that the user has instructor privileges.
      if (instructor.role !== "instructor") {
        throw new ForbiddenError("Only instructors can create courses");
      }

      // 3. Generate a base slug from the course title.
      const baseSlug = generateSlug(input.title);

      // 4. Insert the course, retrying if its slug already exists.
      for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt++) {
        const suffix = attempt === 1 ? "" : `-${attempt}`;

        // PostgreSQL varchar limit: 220 characters.
        const availableLength = 220 - suffix.length;

        const slug = `${baseSlug.slice(0, availableLength).replace(/-+$/g, "")}${suffix}`;

        const [newCourse] = await tx
          .insert(courses)
          .values({
            instructorId: instructor.id,
            title: input.title,
            description: input.description ?? null,
            slug,
            status: "draft",
          })
          .onConflictDoNothing({
            target: courses.slug,
          })
          .returning();

        if (newCourse) {
          return newCourse;
        }
      }

      throw new ConflictError("Unable to generate a unique course slug");
    });
  },

  async getPublishedCourses(
    query: ListCoursesQuery,
  ): Promise<listCoursesResult> {
    const { page, limit, search } = query;

    // Calculate the database offset.
    const offset = (page - 1) * limit;

    // Public course queries must always filter by published status.
    const condition = [eq(courses.status, "published")];

    // Add title search when a search term is provided.
    if (search) {
      condition.push(ilike(courses.title, `%${search}%`));
    }

    const whereCondition = and(...condition);

    // Retrieve the total number of matching courses.
    const [countResult] = await db
      .select({ total: count() })
      .from(courses)
      .where(whereCondition);

    const total = countResult?.total ?? 0;

    // Retrieve the courses for the requested page.
    const courseList = await db
      .select()
      .from(courses)
      .where(whereCondition)
      .orderBy(desc(courses.createdAt), asc(courses.id))
      .limit(limit)
      .offset(offset);

    const totalPages = Math.ceil(total / limit);

    return {
      courses: courseList,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    };
  },

  async getPublishedCourseById(courseId: string): Promise<Course> {
    const [course] = await db
      .select()
      .from(courses)
      .where(and(eq(courses.id, courseId), eq(courses.status, "published")))
      .limit(1);

    if (!course) {
      throw new NotFoundError("Course not found");
    }

    return course;
  },
};
