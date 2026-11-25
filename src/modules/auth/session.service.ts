import { db } from "@/shared/db/client.js";
import { sessions, refreshTokens } from "@/shared/db/schema/index.js";
import { InternalServerError } from "@/shared/errors/app.error.js";

import { SESSION_TTL_MS } from "./auth.constants.js";

interface CreateSessionInput {
  userId: string;
  refreshTokenHash: string;
}

export const sessionService = {
  async createSession(input: CreateSessionInput) {
    const createdAt = new Date();

    const expiresAt = new Date(createdAt.getTime() + SESSION_TTL_MS);

    return db.transaction(async (tx) => {
      //   Create the login session.
      const [session] = await tx
        .insert(sessions)
        .values({ userId: input.userId, createdAt, expiresAt })
        .returning({
          id: sessions.id,
          userId: sessions.userId,
          createdAt: sessions.createdAt,
          expiresAt: sessions.expiresAt,
        });

      if (!session) {
        throw new InternalServerError();
      }

      //    Store the initial refresh-token hash.

      await tx.insert(refreshTokens).values({
        sessionId: session.id,
        tokenHash: input.refreshTokenHash,
        createdAt,
      });

      return session;
    });
  },
};
