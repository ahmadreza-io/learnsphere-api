import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  timestamp,
  uniqueIndex,
  varchar,
  check,
} from "drizzle-orm/pg-core";

import { courses } from "./courses.schema.js";

export const sections = pgTable(
  "sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),

    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),

    // position — ordering sections
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Its purpose is to ensure that two sections within the same course cannot have the same position.
    // This enforces uniqueness for the combination of course and position.
    // For example, two sections in the same course cannot both occupy position 2. But different courses can each have a section at position 2.

    uniqueIndex("sections_courses_position_unique_idx").on(
      table.courseId,
      table.position,
    ),

    check("sections_position_positive_check", sql`${table.position}>0`),
  ],
);
