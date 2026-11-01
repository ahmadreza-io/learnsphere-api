import type { courses } from "../../shared/db/schema/courses.schema.js";

// A course retrieved from the database.
export type Course = typeof courses.$inferSelect;

// A course object suitable for database insertion.
export type NewCourse = typeof courses.$inferInsert;

// The possible statuses of a course.
export type CourseStatus = Course["status"];

// Re-export the Zod-inferred request types.
export type { CreateCourseInput, UpdateCourseInput } from "./courses.schema.js";
