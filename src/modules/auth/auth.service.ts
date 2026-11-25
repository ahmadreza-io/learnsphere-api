import { sql } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import { users } from "@/shared/db/schema/index.js";
import { sessionService } from "./session.service.js";
import bcrypt from "bcrypt";
import {
  ConflictError,
  InternalServerError,
  UnAuthorizedError,
} from "@/shared/errors/app.error.js";

import type { RegisterInput, LoginInput } from "./auth.schema.js";
import type { AuthUser, LoginResult } from "./auth.types.js";
import {
  generateRefreshToken,
  hashRefreshToken,
} from "./refresh-token.utils.js";

import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  ACCESS_TOKEN_TTL,
  accessTokenKey,
} from "./auth.constants.js";

import { generateAccessToken } from "./access-token.utils.js";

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

  async login(input: LoginInput): Promise<LoginResult> {
    // 1. Find the user by normalized email.
    const [user] = await db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        passwordHash: users.passwordHash,
        role: users.role,
      })
      .from(users)
      .where(sql`lower(${users.email})=${input.email}`)
      .limit(1);

    // 2. Reject unknown emails with a generic message.
    if (!user) {
      throw new UnAuthorizedError("Invalid email or password");
    }

    // 3. Compare the submitted password with the stored hash.
    const passwordHashMatches = await bcrypt.compare(
      input.password,
      user.passwordHash,
    );

    if (!passwordHashMatches) {
      throw new UnAuthorizedError("Invalid email or password");
    }

    // 4. Create a safe user object without passwordHash.
    const authUser: AuthUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    };

    //  Sign a short-lived access token.
    const accessToken = await generateAccessToken(authUser);

    // Generate the refresh token.
    const refreshToken = generateRefreshToken();

    // Hash the refresh token before database storage.
    const refreshTokenHash = hashRefreshToken(refreshToken);

    // Create the session and store the refresh-token hash.

    await sessionService.createSession({
      userId: authUser.id,
      refreshTokenHash,
    });

    //  Return the credentials to the controller.

    return {
      user: authUser,
      accessToken,
      refreshToken,
    };
  },
};
