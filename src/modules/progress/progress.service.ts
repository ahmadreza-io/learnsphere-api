import { asc, eq, and } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import {
  courses,
  lessons,
  sections,
  enrollments,
  lessonProgress,
} from "@/shared/db/schema/index.js";

import {
  ForbiddenError,
  InternalServerError,
  NotFoundError,
} from "@/shared/errors/app.error.js";

import type {
  LessonProgress,
  CourseIdParams,
  CourseLessonParams,
  CourseProgressResult,
  CourseLessonProgress,
} from "./progress.types.js";

export const progressService = {
  async completeLesson(
    courseId: string,
    lessonId: string,
    studentId: string,
  ): Promise<LessonProgress> {
    return await db.transaction(async (tx) => {
      //  Verify that the course exists and is published.
      // The shared lock prevents a concurrent archive operation
      // from changing the course status during this transaction.

      const [course] = await tx
        .select({
          id: courses.id,
          status: courses.status,
        })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course || course.status !== "published") {
        throw new NotFoundError("Published course not found");
      }

      //   Find the student's enrollment in this course.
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
          "You must be enrolled in this course to complete lessons",
        );
      }

      //  Verify that the lesson belongs to the specified course.
      // We join sections because lessons are related to courses
      // through their parent sections.

      const [lesson] = await tx
        .select({ id: lessons.id })
        .from(lessons)
        .innerJoin(sections, eq(lessons.sectionId, sections.id))
        .where(and(eq(lessons.id, lessonId), eq(sections.courseId, courseId)))
        .limit(1);

      if (!lesson) {
        throw new NotFoundError("Lesson not found in this course");
      }

      //  Insert completion.
      // The composite primary key prevents duplicate progress

      const [newProgress] = await tx
        .insert(lessonProgress)
        .values({ enrollmntId: enrollment.id, lessonId: lessonId })
        .onConflictDoNothing({
          target: [lessonProgress.enrollmntId, lessonProgress.lessonId],
        })
        .returning();

      //  If the record already existed, retrieve it.
      // This preserves the original completedAt timestamp.

      if (newProgress) {
        return newProgress;
      }

      const [existingProgress] = await tx
        .select()
        .from(lessonProgress)
        .where(
          and(
            eq(lessonProgress.enrollmntId, enrollment.id),
            eq(lessonProgress.lessonId, lesson.id),
          ),
        )
        .limit(1);

      if (!existingProgress) {
        throw new InternalServerError();
      }

      return existingProgress;
    });
  },

  async getCourseProgress(
    courseId: string,
    studentId: string,
  ): Promise<CourseProgressResult> {
    return await db.transaction(async (tx) => {
      const [course] = await tx
        .select({ id: courses.id, status: courses.status })
        .from(courses)
        .where(eq(courses.id, courseId))
        .for("share");

      if (!course || course.status !== "published") {
        throw new NotFoundError("Published course not found");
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
          "You must be enrolled in this course to view progress",
        );
      }

      //  Retrieve every lesson and its completion timestamp.
      // LEFT JOIN ensures that incomplete lessons are included.

      const courseLessons: CourseLessonProgress[] = await tx
        .select({
          id: lessons.id,
          sectionId: lessons.sectionId,
          title: lessons.title,
          position: lessons.position,
          completedAt: lessonProgress.completedAt,
        })
        .from(sections)
        .innerJoin(lessons, eq(lessons.sectionId, sections.id))
        .leftJoin(
          lessonProgress,
          and(
            eq(lessonProgress.lessonId, lessons.id),
            eq(lessonProgress.enrollmntId, enrollment.id),
          ),
        )
        .where(eq(sections.courseId, courseId))
        .orderBy(asc(sections.position), asc(lessons.position));

      // Calculate the overall progress.
      const totalLessons = courseLessons.length;

      const completedLessons = courseLessons.filter(
        (lesson) => lesson.completedAt !== null,
      ).length;

      const progressPercentage =
        totalLessons === 0
          ? 0
          : Math.round((completedLessons / totalLessons) * 100);

      return {
        courseId,
        totalLessons,
        completedLessons,
        progressPercentage,
        lessons: courseLessons,
      };
    });
  },
};
