import {
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { enrollments } from "./enrollments.schema.js";
import { lessons } from "./lessons.schema.js";

/**
 * Tracks completed lessons for each course enrollment.
 *
 * A row is created when an enrolled student completes a lesson.
 * No row means that completion has not been recorded.
 *
 * The composite primary key (enrollmentId, lessonId) prevents
 * the same lesson from being recorded twice for one enrollment.
 *
 * The service layer must verify that the lesson belongs to
 * the course associated with the enrollment.
 */

export const lessonProgress = pgTable(
  "lesson_progress",
  {
    enrollmntId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id, { onDelete: "cascade" }),

    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id, {
        onDelete: "restrict",
      }),

    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "lesson_progress_pk",
      columns: [table.enrollmntId, table.lessonId],
    }),

    index("lesson_progress_lesson_id_idx").on(table.lessonId),
  ],
);
