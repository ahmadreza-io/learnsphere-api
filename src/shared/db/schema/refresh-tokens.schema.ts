import {
  index,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

import { sessions } from "./index.js";

export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("refresh_token_id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),

    tokenHash: varchar("token_hash", { length: 64 }).notNull(),

    createdAt: timestamp("created_at", {
      withTimezone: true,
      mode: "date",
    })
      .notNull()
      .defaultNow(),

    usedAt: timestamp("used_at", {
      withTimezone: true,
      mode: "date",
    }),
  },
  (table) => [
    uniqueIndex("refresh_tokens_token_hash_unique_idx").on(table.tokenHash),

    index("refresh_tokens_session_id_idx").on(table.sessionId),

    uniqueIndex("refresh_tokens_one_unused_per_session_idx")
      .on(table.sessionId)
      .where(sql`${table.usedAt} IS NULL`),
  ],
);
