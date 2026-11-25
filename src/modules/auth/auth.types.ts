import type { users } from "@/shared/db/schema/users.schema.js";

export type AuthUser = Pick<
  typeof users.$inferSelect,
  "id" | "name" | "email" | "role"
>;

export type LoginResult = {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
};

export type AuthContext = {
  userId: AuthUser["id"];
  role: AuthUser["role"];
};
