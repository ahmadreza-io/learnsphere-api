import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./users.schema.js";
import { courses } from "./courses.schema.js";

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    reviewerId: uuid("reviewer_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "restrict" }),

    rating: smallint("rating").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // the same user cannot submit multiple reviews for the same course.
    uniqueIndex("reviews_reviewer_course_unique_idx").on(
      table.reviewerId,
      table.courseId,
    ),

    index("reviews_course_created_at_idx").on(table.courseId, table.createdAt),

    check("reviews_rating_range_check", sql`${table.rating} BETWEEN 1 AND 5`),
  ],
);
