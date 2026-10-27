import { sql } from "drizzle-orm";

import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  check,
  index,
  pgEnum,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { users } from "./users.schema.js";

export const courseStatusEnum = pgEnum("course_status", [
  "draft",
  "published",
  "archived",
]);

export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instructorId: uuid("instructor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),

    title: varchar("title", { length: 120 }).notNull(),
    slug: varchar("slug", { length: 220 }).notNull(),

    description: text("description"),

    status: courseStatusEnum("status").notNull().default("draft"),

    publishedAt: timestamp("published_at", {
      withTimezone: true,
      mode: "date",
    }),

    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("courses_slug_unique_idx").on(table.slug),
    index("courses_instructor_id_idx").on(table.instructorId),

    index("courses_status_created_at_idx").on(table.status, table.createdAt),

    check(
      "courses_publication_timestamp_check",
      sql`(${table.status}='draft' AND ${table.publishedAt} IS NOT NULL)
      OR (${table.status} IN ('published','archived')  AND ${table.publishedAt} IS NOT NULL )`,
    ),
  ],
);
