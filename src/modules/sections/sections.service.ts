import { eq, max, asc, and } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import { courses, sections } from "@/shared/db/schema/index.js";

import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  BadRequestError,
} from "@/shared/errors/app.error.js";

import type {
  CreateSectionInput,
  Section,
  UpdateSectionInput,
  ReorderSectionsInput,
} from "./sections.types.js";

/**
 * Checks whether a PostgreSQL error is a foreign-key violation.
 */

function isForeignKeyViolation(error: unknown): boolean {
  let current: unknown = error;

  while (typeof current === "object" && current !== null) {
    const candidate = current as {
      code?: unknown;
      cause?: unknown;
    };

    if (candidate.code === "23503") {
      return true;
    }

    current = candidate.cause;
  }

  return false;
}

export const sectionService = {
  /**
   * Creates a section inside a course owned by the instructor.
   *
   * The section position is assigned automatically.
   * Draft and published courses can receive new sections.
   * Archived courses cannot be modified.
   */

  async createSection(
    courseId: string,
    instructorId: string,
    input: CreateSectionInput,
  ): Promise<Section> {
    return db.transaction(async (tx) => {
      // Lock the course row to prevent concurrent section
      // creations from assigning the same position.

      const [course] = await tx
        .select()
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1)
        .for("update");

      if (!course) {
        throw new NotFoundError("Course not found");
      }

      if (course.instructorId !== instructorId) {
        throw new ForbiddenError(
          "You are not allowed to manage sections for this course",
        );
      }

      if (course.status === "archived") {
        throw new ConflictError("Cannot add sections to an archived course");
      }

      // Find the highest existing section position.
      const [positionResult] = await tx
        .select({ maxPosition: max(sections.position) })
        .from(sections)
        .where(eq(sections.courseId, courseId));

      // Assign the next available position.
      const nextPosition = (positionResult?.maxPosition ?? 0) + 1;

      const [createdSection] = await tx
        .insert(sections)
        .values({
          courseId,
          title: input.title,
          description: input.description ?? null,
          position: nextPosition,
        })
        .returning();

      if (!createdSection) {
        throw new ConflictError("Section could not be created");
      }

      return createdSection;
    });
  },

  /**
   * Retrieves all sections belonging to a published course.
   *
   * Sections are returned in ascending position order.
   * Draft and archived courses are not publicly accessible.
   */

  async getCourseSections(courseId: string): Promise<Section[]> {
    const [course] = await db
      .select({ id: courses.id, status: courses.status })
      .from(courses)
      .where(eq(courses.id, courseId))
      .limit(1);

    if (!course || course.status !== "published") {
      throw new NotFoundError("Course not found");
    }

    const courseSections = await db
      .select()
      .from(sections)
      .where(eq(sections.courseId, courseId))
      .orderBy(asc(sections.position));

    return courseSections;
  },

  /**
   * Updates a section owned by the instructor.
   *
   * Instructors can update sections in draft and published courses.
   * Archived courses cannot be modified.
   * Section position and course association cannot be changed here.
   */

  async updateSection(
    courseId: string,
    sectionId: string,
    instructorId: string,
    input: UpdateSectionInput,
  ): Promise<Section> {
    return db.transaction(async (tx) => {
      // Lock the parent course while verifying ownership and status.

      const [course] = await tx
        .select({
          id: courses.id,
          instructorId: courses.instructorId,
          status: courses.status,
        })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1)
        .for("update");

      if (!course) {
        throw new NotFoundError("Course not found");
      }

      if (course.instructorId !== instructorId) {
        throw new ForbiddenError(
          "You are not allowed to manage sections for this course",
        );
      }

      if (course.status === "archived") {
        throw new ConflictError("Cannot update sections of an archived course");
      }

      // Verify that the section belongs to this course.
      const [existingSection] = await tx
        .select()
        .from(sections)
        .where(and(eq(sections.id, sectionId), eq(sections.courseId, courseId)))
        .limit(1)
        .for("update");

      if (!existingSection) {
        throw new NotFoundError("Section not found");
      }

      // Update only fields supplied by the instructor.
      const updateData: Partial<typeof sections.$inferInsert> = {
        updatedAt: new Date(),
      };

      if (input.title !== undefined) {
        updateData.title = input.title;
      }

      if (input.description !== undefined) {
        updateData.description = input.description;
      }

      const [updatedSection] = await tx
        .update(sections)
        .set(updateData)
        .where(and(eq(sections.id, sectionId), eq(sections.courseId, courseId)))
        .returning();

      if (!updatedSection) {
        throw new ConflictError("Section could not be updated");
      }

      return updatedSection;
    });
  },

  /**
   * Deletes a section owned by the instructor.
   *
   * Deleting a section also deletes its lessons through the
   * database's ON DELETE CASCADE constraint.
   *
   * If any lesson has learner progress, PostgreSQL prevents
   * deletion through the ON DELETE RESTRICT constraint.
   */

  async deleteSection(
    courseId: string,
    sectionId: string,
    instructorId: string,
  ): Promise<Section> {
    try {
      return await db.transaction(async (tx) => {
        const [course] = await tx
          .select({
            id: courses.id,
            instructorId: courses.instructorId,
            status: courses.status,
          })
          .from(courses)
          .where(eq(courses.id, courseId))
          .limit(1)
          .for("update");

        if (!course) {
          throw new NotFoundError("Course not found");
        }

        if (course.instructorId !== instructorId) {
          throw new ForbiddenError(
            "You are not allowed to manage sections for this course",
          );
        }

        if (course.status === "archived") {
          throw new ConflictError(
            "Cannot delete sections from an archived course",
          );
        }

        //  Verify that the section belongs to this course.

        const [existingSection] = await tx
          .select()
          .from(sections)
          .where(
            and(eq(sections.courseId, courseId), eq(sections.id, sectionId)),
          )
          .limit(1)
          .for("update");

        if (!existingSection) {
          throw new NotFoundError("Section not found");
        }

        // Delete the section. Associated lessons are handled
        // by the database's cascading foreign-key constraint.

        const [deletedSection] = await tx
          .delete(sections)
          .where(
            and(eq(sections.id, sectionId), eq(sections.courseId, courseId)),
          )
          .returning();

        if (!deletedSection) {
          throw new ConflictError("Section could not be deleted");
        }

        return deletedSection;
      });
    } catch (error) {
      // Preserve learner progress if PostgreSQL rejects the cascade.
      if (isForeignKeyViolation(error)) {
        throw new ConflictError(
          "Cannot delete this section because one or more of its lessons have learner progress",
        );
      }
      throw error;
    }
  },

  async reorderSections(
    courseId: string,
    instructorId: string,
    input: ReorderSectionsInput,
  ): Promise<Section[]> {
    return db.transaction(async (tx) => {
      const [course] = await tx
        .select({
          id: courses.id,
          instructorId: courses.instructorId,
          status: courses.status,
        })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("update");

      if (!course) {
        throw new NotFoundError("Course not found");
      }

      if (course.instructorId !== instructorId) {
        throw new ForbiddenError("You are not allowed to manage this course");
      }

      if (course.status === "archived") {
        throw new ConflictError(
          "Cannot reorder sections of an archived course",
        );
      }

      const existingSections = await tx
        .select({ id: sections.id, position: sections.position })
        .from(sections)
        .where(eq(sections.courseId, courseId))
        .orderBy(asc(sections.position))
        .for("update");

      // Normalize UUIDs and validate the complete ordering.
      const requestedSectionIds = input.sectionIds.map((id) =>
        id.toLowerCase(),
      );

      const requestedIdsSet = new Set(requestedSectionIds);

      const existingIdsSet = new Set(
        existingSections.map((section) => section.id.toLowerCase()),
      );

      if (
        requestedIdsSet.size !== requestedSectionIds.length ||
        requestedIdsSet.size !== existingIdsSet.size ||
        [...requestedIdsSet].some((id) => !existingIdsSet.has(id))
      ) {
        throw new BadRequestError(
          "sectionIds must contain every section in this course exactly once",
        );
      }

      // Calculate temporary positions above the current maximum.

      const maxPosition = existingSections.reduce(
        (max, section) => Math.max(max, section.position),
        0,
      );

      const updatedAt = new Date();

      // Move every section to a temporary position.
      for (const [index, section] of existingSections.entries()) {
        await tx
          .update(sections)
          .set({
            position: maxPosition + index + 1,
            updatedAt,
          })
          .where(
            and(eq(sections.id, section.id), eq(sections.courseId, courseId)),
          );
      }

      // Assign the final positions according to the request order.
      for (const [index, sectionId] of requestedSectionIds.entries()) {
        await tx
          .update(sections)
          .set({
            position: index + 1,
            updatedAt,
          })
          .where(
            and(eq(sections.id, sectionId), eq(sections.courseId, courseId)),
          );
      }

      return tx
        .select()
        .from(sections)
        .where(eq(sections.courseId, courseId))
        .orderBy(asc(sections.position));
    });
  },
};
