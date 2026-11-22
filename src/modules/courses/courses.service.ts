import { randomUUID } from "node:crypto";
import { eq, and, asc, count, desc, ilike } from "drizzle-orm";
import slugify from "slugify";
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
import type { UpdateCourseInput } from "./courses.types.js";

const MAX_SLUG_LENGTH = 220;

/**
 * Generates a unique, readable slug using the course title and UUID.
 *
 * Example:
 * introduction-to-node-js-34c41dff-a5d1-480e-a43f-41866d4476c2
 *
 * The slug is generated only when the course is created.
 */
function generateCourseSlug(title: string, courseId: string): string {
  const titleString =
    slugify(title, {
      lower: true,
      strict: true,
      trim: true,
    }) || "course";

  const suffix = `${courseId}`;

  // Reserve enough space for the hyphen and complete UUID.
  const availableTitleLength = MAX_SLUG_LENGTH - suffix.length;

  const readableTitle =
    titleString.slice(0, availableTitleLength).replace(/-+$/g, "") || "course";

  return `${readableTitle}-${suffix}`;
}

/**
 * Creates a course for an instructor.
 * New courses are created with draft status.
 */
export const courseService = {
  async createCourse(
    instructorId: string,
    input: CreateCourseInput,
  ): Promise<Course> {
    return db.transaction(async (tx) => {
      // Verify that the user exists and has the instructor role.
      const [instructor] = await tx
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, instructorId))
        .for("share");

      if (!instructor) {
        throw new NotFoundError("Instructor not found");
      }

      if (instructor.role !== "instructor") {
        throw new ForbiddenError("Only instructors can create courses");
      }

      // Generate the UUID before creating the slug.
      const courseId = randomUUID();
      const slug = generateCourseSlug(input.title, courseId);

      const [createdCourse] = await tx
        .insert(courses)
        .values({
          id: courseId,
          instructorId,
          title: input.title,
          description: input.description,
          slug,
          status: "draft",
        })
        .returning();

      if (!createdCourse) {
        throw new Error("Course creation failed");
      }

      return createdCourse;
    });
  },

  /**
   * Returns published courses with pagination and optional title search.
   */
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
    const totalPages = Math.ceil(total / limit);

    // Retrieve the courses for the requested page.
    const courseList = await db
      .select()
      .from(courses)
      .where(whereCondition)
      .orderBy(desc(courses.createdAt), asc(courses.id))
      .limit(limit)
      .offset(offset);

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

  /**
   * Returns a single published course.
   * Draft and archived courses are not publicly accessible.
   */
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

  /**
   * Updates a course owned by the instructor.
   *
   * The slug is intentionally immutable:
   * changing a course title does not change its URL.
   */
  async updateCourse(
    courseId: string,
    instructorId: string,
    input: UpdateCourseInput,
  ): Promise<Course> {
    return db.transaction(async (tx) => {
      // Lock the course while checking ownership and updating it.
      const [existingCourse] = await tx
        .select()
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1)
        .for("update");

      if (!existingCourse) {
        throw new NotFoundError("Course not found");
      }

      if (existingCourse.instructorId !== instructorId) {
        throw new ForbiddenError("You are not allowed to update this course");
      }

      if (existingCourse.status === "archived") {
        throw new ConflictError("Archived courses cannot be updated");
      }

      const updateData: Partial<typeof courses.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (input.title !== undefined) {
        updateData.title = input.title;
      }

      if (input.description !== undefined) {
        updateData.description = input.description;
      }

      const [updatedCourse] = await tx
        .update(courses)
        .set(updateData)
        .where(
          and(eq(courses.id, courseId), eq(courses.instructorId, instructorId)),
        )
        .returning();
      if (!updatedCourse) {
        throw new NotFoundError("Course could not be updated");
      }

      return updatedCourse;
    });
  },

  /**
   * Archives a published course owned by the instructor.
   *
   * Archiving preserves the course and its associated data.
   * The original publishedAt timestamp is also preserved.
   */
  async archiveCourse(courseId: string, instructorId: string): Promise<Course> {
    return db.transaction(async (tx) => {
      const [existingCourse] = await tx
        .select()
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1)
        .for("update");

      if (!existingCourse) {
        throw new NotFoundError("Course not found");
      }

      if (existingCourse.instructorId !== instructorId) {
        throw new ForbiddenError("You are not allowed to archive this course");
      }

      // Make the operation idempotent.

      if (existingCourse.status === "archived") {
        return existingCourse;
      }

      if (existingCourse.status !== "published") {
        throw new ConflictError("Only published courses can be archived");
      }

      const [archivedCourse] = await tx
        .update(courses)
        .set({ status: "archived", updatedAt: new Date() })
        .where(eq(courses.id, courseId))
        .returning();

      if (!archivedCourse) {
        throw new ConflictError("Course could not be archived");
      }

      return archivedCourse;
    });
  },

  /**
   * Publishes a draft course owned by the instructor.
   *
   * Publishing makes the course publicly accessible.
   * The publishedAt timestamp is set only once.
   */
  async publishCourse(courseId: string, instructorId: string): Promise<Course> {
    return db.transaction(async (tx) => {
      const [existingCourse] = await tx
        .select()
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1)
        .for("share");

      if (!existingCourse) {
        throw new NotFoundError("Course not found");
      }

      if (existingCourse.instructorId !== instructorId) {
        throw new ForbiddenError("You are not allowed to publish this course");
      }

      if (existingCourse.status !== "draft") {
        throw new ConflictError(
          `Only draft courses can be published. Current status: ${existingCourse.status}`,
        );
      }

      const now = new Date();

      const [publishedCourse] = await tx
        .update(courses)
        .set({ status: "published", publishedAt: now, updatedAt: now })
        .where(
          and(eq(courses.id, courseId), eq(courses.instructorId, instructorId)),
        )
        .returning();

      if (!publishedCourse) {
        throw new ConflictError("Course could not be published");
      }

      return publishedCourse;
    });
  },
};
