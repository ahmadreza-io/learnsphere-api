import { afterEach, beforeAll } from "vitest";
import { sql } from "drizzle-orm";
import { db } from "../src/shared/db/client.js";
import { env } from "../src/config/env";

const databaseName = new URL(env.DATABASE_URL).pathname.slice(1);

if (databaseName !== "learnsphere_test") {
  throw new Error(
    `Integration tests require learnsphere_test, received: ${databaseName}`,
  );
}

// Add the cleanup hook
// This removes test data after every test, whether it passes or fails. CASCADE handles the foreign-key dependencies.

afterEach(async () => {
  await db.execute(sql`
      TRUNCATE TABLE
      refresh_tokens,
      sessions,
      reviews,
      lesson_progress,
      enrollments,
      lessons,
      sections,
      courses,
      users
    RESTART IDENTITY CASCADE
        `);
});
