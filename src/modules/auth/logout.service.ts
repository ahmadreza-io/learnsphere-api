import { and, eq, isNull, gt } from "drizzle-orm";

import { db } from "@/shared/db/client.js";
import { refreshTokens } from "@/shared/db/schema/refresh-tokens.schema.js";
import { sessions } from "@/shared/db/schema/sessions.schema.js";

import { hashRefreshToken } from "./refresh-token.utils.js";

export const logoutService = {
  async logout(refreshToken: string) {
    const tokenHash = hashRefreshToken(refreshToken);

    // Find the session associated with this refresh token.
    const [tokenRecord] = await db
      .select({ id: refreshTokens.id, sessionId: refreshTokens.sessionId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);

    if (!tokenRecord) {
      return;
    }

    // Revoke only this session, and do not overwrite an existing
    // revocation timestamp.

    return db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(sessions.id, tokenRecord.sessionId), isNull(sessions.revokedAt)),
      );
  },

  // Revoke all active sessions belonging to the supplied user.
  async logoutAll(userId: string) {
    const now = new Date();

    await db
      .update(sessions)
      .set({ revokedAt: now })
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      );
  },
};
