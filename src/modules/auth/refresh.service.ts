// This service will be responsible for validating the incoming refresh token, checking its session, rotating the token, and issuing a new access token.

import { eq } from "drizzle-orm";
import { db } from "@/shared/db/client.js";
import { users, sessions, refreshTokens } from "@/shared/db/schema/index.js";

import {
  InternalServerError,
  UnAuthorizedError,
} from "@/shared/errors/app.error.js";

import { generateAccessToken } from "./access-token.utils.js";

import {
  generateRefreshToken,
  hashRefreshToken,
} from "./refresh-token.utils.js";

export type RefreshResult = {
  accessToken: string;
  refreshToken: string;
  sessionExpiresAt: Date;
};

type RefreshTransactionResult =
  | { status: "success"; result: RefreshResult }
  | {
      status: "invalid";
    }
  | {
      status: "reuse";
    };

export const refreshService = {
  async refresh(refreshToken: string): Promise<RefreshResult> {
    if (!refreshToken) {
      throw new UnAuthorizedError("Invalid or expired refresh token");
    }

    // 1. Hash the token received from the browser.
    const tokenHash = hashRefreshToken(refreshToken);

    const transactionResult = await db.transaction(
      async (tx): Promise<RefreshTransactionResult> => {
        const [tokenRecord] = await tx
          .select({
            id: refreshTokens.id,
            sessionId: refreshTokens.sessionId,
          })
          .from(refreshTokens)
          .where(eq(refreshTokens.tokenHash, tokenHash))
          .limit(1);

        if (!tokenRecord) {
          return { status: "invalid" };
        }

        // Lock the associated session.
        // This serializes concurrent refresh requests for this session.

        const [session] = await tx
          .select({
            id: sessions.id,
            userId: sessions.userId,
            expiresAt: sessions.expiresAt,
            revokedAt: sessions.revokedAt,
          })
          .from(sessions)
          .where(eq(sessions.id, tokenRecord.sessionId))
          .for("update")
          .limit(1);

        if (!session) {
          return { status: "invalid" };
        }

        //  Re-read the token after acquiring the session lock.
        // Another refresh request may have consumed it while we were waiting.

        const [currentToken] = await tx
          .select({
            id: refreshTokens.id,
            usedAt: refreshTokens.usedAt,
          })
          .from(refreshTokens)
          .where(eq(refreshTokens.id, tokenRecord.id))
          .limit(1);

        if (!currentToken) {
          return { status: "invalid" };
        }

        const now = new Date();

        // 5. Check the session's validity.

        if (
          session.revokedAt !== null ||
          session.expiresAt.getTime() <= now.getTime() // Has the session expired?
        ) {
          return { status: "invalid" };
        }

        // 6. Detect refresh-token reuse.

        if (currentToken.usedAt !== null) {
          await tx
            .update(sessions)
            .set({ revokedAt: now })
            .where(eq(sessions.id, session.id));

          // Return instead of throwing so the transaction commits
          // the session revocation.
          return { status: "reuse" };
        }
        // 7. Retrieve the user's current role.

        const [user] = await tx
          .select({ id: users.id, role: users.role })
          .from(users)
          .where(eq(users.id, session.userId))
          .limit(1);

        if (!user) {
          return { status: "invalid" };
        }

        // Generate credentials before modifying existing token records.

        const accessToken = await generateAccessToken(user);
        const newRefreshToken = generateRefreshToken();
        const newRefreshTokenHash = hashRefreshToken(newRefreshToken);

        // 8. Consume the old refresh token.
        const [updatedToken] = await tx
          .update(refreshTokens)
          .set({ usedAt: now })
          .where(eq(refreshTokens.id, currentToken.id))
          .returning({ id: refreshTokens.id });

        if (!updatedToken) {
          throw new InternalServerError();
        }

        // 9. Store the new refresh-token hash.
        await tx.insert(refreshTokens).values({
          sessionId: session.id,
          tokenHash: newRefreshTokenHash,
          createdAt: now,
        });

        return {
          status: "success",
          result: {
            accessToken,
            refreshToken: newRefreshToken,
            sessionExpiresAt: session.expiresAt,
          },
        };
      },
    );

    // Throw outside the transaction.
    // This is especially important for the reuse case:
    // the session revocation must be committed first.

    if (transactionResult.status !== "success") {
      throw new UnAuthorizedError("Invalid or expired refresh token");
    }

    return transactionResult.result;
  },
};
