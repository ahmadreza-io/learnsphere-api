import type { users } from "@/shared/db/schema/users.schema.js";

export type AuthUser = Pick<
  typeof users.$inferSelect,
  "id" | "name" | "email" | "role"
>;
