import type { lessons } from "@/shared/db/schema/index.js";

export type Lesson = typeof lessons.$inferSelect;
export type NewLesson = typeof lessons.$inferSelect;

export type {
  CreateLessonInput,
  UpdateLessonInput,
  CourseIdParams,
  SectionIdParams,
  LessonIdParams,
} from "./lessons.schema.js";
