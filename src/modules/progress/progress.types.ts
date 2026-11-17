import type { lessonProgress, lessons } from "@/shared/db/schema/index.js";

import type { CourseIdParams, CourseLessonParams } from "./progress.schema.js";

export type LessonProgress = typeof lessonProgress.$inferSelect;
export type NewLessonProgress = typeof lessonProgress.$inferInsert;

// A lesson together with its completion status for this student.
export type CourseLessonProgress = Pick<
  typeof lessons.$inferSelect,
  "id" | "sectionId" | "title" | "position"
> & {
  completedAt: Date | null;
};

// Overall progress for one course.
export type CourseProgressResult = {
  courseId: string;
  totalLessons: number;
  completedLessons: number;
  progressPercentage: number;
  lessons: CourseLessonProgress[];
};

export type { CourseIdParams, CourseLessonParams };
