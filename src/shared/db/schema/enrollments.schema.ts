import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./users.schema.js";
import { courses } from "./courses.schema.js";

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),

    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),

    enrolledAt: timestamp("enrolled_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // preventing duplicate enrollment
    uniqueIndex("enrollments_student_course_unique_idx").on(
      table.userId,
      table.courseId,
    ),

    // Find enrollments for a course
    // It helps when retrieving a course's enrollment records or calculating enrollment analytics.
    index("enrollments_course_id_idx").on(table.courseId),

    index("enrollments_student_enrolled_at_idx").on(
      table.userId,
      table.enrolledAt,
    ),
  ],
);
