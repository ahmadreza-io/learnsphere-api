import { and, eq, max, asc } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import { courses, sections, lessons } from "@/shared/db/schema/index.js";

import {
  ConflictError,
  NotFoundError,
  ForbiddenError,
  BadRequestError,
  InternalServerError,
} from "@/shared/errors/app.error.js";

import type {
  CreateLessonInput,
  UpdateLessonInput,
  Lesson,
} from "./lessons.types.js";

import { enrollments } from "@/shared/db/schema/index.js";

function hasDatabaseErrorCode(err: unknown, code: string): boolean {
  let current: unknown = err;

  while (current && typeof current === "object") {
    const databaseError = current as {
      code?: unknown;
      cause?: unknown;
    };

    if (databaseError.code === code) {
      return true;
    }

    current = databaseError.cause;
  }
  return false;
}

export const lessonService = {
  async createLesson(
    courseId: string,
    sectionId: string,
    instructorId: string,
    input: CreateLessonInput,
  ): Promise<Lesson> {
    return db.transaction(async (tx) => {
      // Lock the course so its status cannot change during this operation.
      const [course] = await tx
        .select({
          id: courses.id,
          instructorId: courses.instructorId,
          status: courses.status,
        })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course) {
        throw new NotFoundError("Course not found");
      }

      if (course.instructorId !== instructorId) {
        throw new ForbiddenError("You are not allowed to manage this course");
      }

      if (course.status === "archived") {
        throw new ConflictError("Cannot create lessons in an archived course");
      }

      // Lock the section to serialize lesson position changes within it.
      const [section] = await tx
        .select({ id: sections.id })
        .from(sections)
        .where(and(eq(sections.courseId, courseId), eq(sections.id, sectionId)))
        .for("update");

      if (!section) {
        throw new NotFoundError("Section not found");
      }

      // Calculate the next position within this section.
      const [positionResult] = await tx
        .select({
          maxPosition: max(lessons.position),
        })
        .from(lessons)
        .where(eq(lessons.sectionId, sectionId));

      const nextPosition = (positionResult?.maxPosition ?? 0) + 1;

      const [newLesson] = await tx
        .insert(lessons)
        .values({
          sectionId,
          title: input.title,
          content: input.content,
          resourceUrl: input.resourceUrl,
          position: nextPosition,
        })
        .returning();

      if (!newLesson) {
        throw new InternalServerError();
      }

      return newLesson;
    });
  },

  async updateLesson(
    courseId: string,
    sectionId: string,
    lessonId: string,
    instructorId: string,
    input: UpdateLessonInput,
  ): Promise<Lesson> {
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
        throw new ConflictError("Cannot update lessons in an archived course");
      }

      const [section] = await tx
        .select({ id: sections.id })
        .from(sections)
        .where(and(eq(sections.courseId, courseId), eq(sections.id, sectionId)))
        .limit(1)
        .for("update");

      if (!section) {
        throw new NotFoundError("Section not found");
      }

      const [lesson] = await tx
        .select()
        .from(lessons)
        .where(and(eq(lessons.id, lessonId), eq(lessons.sectionId, sectionId)))
        .for("update");

      if (!lesson) {
        throw new NotFoundError("Lesson not found");
      }

      // Validate the resulting combination, not only the incoming fields.
      const nextContent =
        input.content !== undefined ? input.content : lesson.content;

      const nextResourceUrl =
        input.resourceUrl !== undefined
          ? input.resourceUrl
          : lesson.resourceUrl;

      if (!nextContent && !nextResourceUrl) {
        throw new BadRequestError(
          "A lesson must contain content, a resource URL, or both",
        );
      }

      const [updateLesson] = await tx
        .update(lessons)
        .set({
          title: input.title,
          content: input.content,
          resourceUrl: input.resourceUrl,
          updatedAt: new Date(),
        })
        .where(and(eq(lessons.id, lessonId), eq(lessons.sectionId, sectionId)))
        .returning();

      if (!updateLesson) {
        throw new InternalServerError();
      }

      return updateLesson;
    });
  },

  async deleteLesson(
    courseId: string,
    sectionId: string,
    lessonId: string,
    instructorId: string,
  ): Promise<Lesson> {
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
          .for("share");

        if (!course) {
          throw new NotFoundError("Course not found");
        }

        if (course.instructorId !== instructorId) {
          throw new ForbiddenError("You are not allowed to manage this course");
        }

        if (course.status === "archived") {
          throw new ConflictError(
            "Cannot delete lessons from an archived course",
          );
        }

        const [section] = await tx
          .select({ id: sections.id })
          .from(sections)
          .where(
            and(eq(sections.id, sectionId), eq(sections.courseId, courseId)),
          )
          .for("update");

        if (!section) {
          throw new NotFoundError("Section not found");
        }

        const [deleteLesson] = await tx
          .delete(lessons)
          .where(
            and(eq(lessons.id, lessonId), eq(lessons.sectionId, sectionId)),
          )
          .returning();

        if (!deleteLesson) {
          throw new NotFoundError("Lesson not found");
        }

        return deleteLesson;
      });
    } catch (error) {
      // lesson_progress uses a restrictive FK to protect learner progress.
      if (hasDatabaseErrorCode(error, "23503")) {
        throw new ConflictError(
          "Cannot delete a lesson that has learner progress",
        );
      }
      throw error;
    }
  },

  async getSectionLessonsForStudent(
    courseId: string,
    sectionId: string,
    studentId: string,
  ): Promise<Lesson[]> {
    return db.transaction(async (tx) => {
      const [course] = await tx
        .select({ id: courses.id, status: courses.status })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course || course.status !== "published") {
        throw new NotFoundError("Course not found");
      }

      const [enrollment] = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(
          and(
            eq(enrollments.userId, studentId),
            eq(enrollments.courseId, courseId),
          ),
        )
        .limit(1);

      if (!enrollment) {
        throw new ForbiddenError(
          "You must be enrolled in this course to access its lessons",
        );
      }

      const [section] = await tx
        .select({ id: sections.id })
        .from(sections)
        .where(
          and(eq(sections.id, sectionId), eq(sections.courseId, courseId)),
        );

      if (!section) {
        throw new NotFoundError("Section not found");
      }

      // Retrieve lessons in their intended order.
      return tx
        .select()
        .from(lessons)
        .where(eq(lessons.sectionId, sectionId))
        .orderBy(asc(lessons.position));
    });
  },

  async getSectionLessonInstructor(
    courseId: string,
    sectionId: string,
    instructorId: string,
  ): Promise<Lesson[]> {
    return db.transaction(async (tx) => {
      const [course] = await tx
        .select({ id: courses.id, instructorId: courses.instructorId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course) {
        throw new NotFoundError("Course not found");
      }

      if (course.instructorId !== instructorId) {
        throw new ForbiddenError("You are not allowed to manage this course");
      }

      const [section] = await tx
        .select({ id: sections.id })
        .from(sections)
        .where(
          and(eq(sections.id, sectionId), eq(sections.courseId, courseId)),
        );

      if (!section) {
        throw new NotFoundError("Section not found");
      }

      return tx
        .select()
        .from(lessons)
        .where(eq(lessons.sectionId, sectionId))
        .orderBy(asc(sections.position));
    });
  },
};
