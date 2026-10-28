import { sql } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import { users } from "@/shared/db/schema/users.schema.js";
import bcrypt from "bcrypt";
import {
  ConflictError,
  InternalServerError,
} from "@/shared/errors/app.error.js";

import type { RegisterInput } from "./auth.schema.js";
import type { AuthUser } from "./auth.types.js";

const BCRYPT_SALT_ROUNDS = 12;

// PostgreSQL's unique-violation error (Two concurrent requests could both pass it.)
function isUniqueViolation(err: unknown) {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    err.code === "23505"
  );
}

export const authService = {
  async register(input: RegisterInput): Promise<AuthUser> {
    // 1. Check whether this email already exists.
    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${input.email}`)
      .limit(1);

    if (existingUser) {
      throw new ConflictError("An account with this email already exist");
    }

    // 2. Hash the password before storing it.
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_SALT_ROUNDS);

    // 3. Create the account and return only safe fields.

    try {
      const [createUser] = await db
        .insert(users)
        .values({ name: input.name, email: input.email, passwordHash })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
        });

      if (!createUser) {
        throw new InternalServerError();
      }

      return createUser;
    } catch (error) {
      // Another request may have registered this email
      // after our initial existence check.
      if (isUniqueViolation(error)) {
        throw new ConflictError("An account with this email already exist");
      }

      throw error;
    }
  },
};
