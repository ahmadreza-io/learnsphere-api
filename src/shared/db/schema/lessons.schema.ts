import { sql } from 'drizzle-orm';
import {
  check,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { sections } from './sections.schema.js';

export const lessons = pgTable(
  'lessons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sectionId: uuid('section_id')
      .notNull()
      .references(() => sections.id, { onDelete: 'cascade' }),

    title: varchar('title', { length: 200 }).notNull(),
    content: text('content'),

    resourceUrl: text('resource_url'),
    position: integer('position').notNull(),

    createdAt: timestamp('created_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),

    updatedAt: timestamp('updated_at', {
      withTimezone: true,
      mode: 'date',
    })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // unique index prevents two lessons in the same section from having the same position.

    uniqueIndex('lessons_section_position_unique_idx').on(
      table.sectionId,
      table.position
    ),

    check(
      'lessons_content_or_resource_check',
      sql`
      (NULLIF(BTRIM(${table.content}),'') IS NOT NULL
      OR NULLIF(BTRIM(${table.resourceUrl}),'') IS NOT NULL
      )
      `
    ),

    check('lessons_position_positive_check', sql`${table.position}>0`),
  ]
);
