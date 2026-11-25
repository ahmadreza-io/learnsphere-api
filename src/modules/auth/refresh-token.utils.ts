import { createHash, randomBytes } from "node:crypto";

/**
 * Generates a cryptographically secure opaque refresh token.
 * 32 bytes = 256 bits of entropy.
 */

export function generateRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Creates a SHA-256 hash of a refresh token.
 * Store this hash in PostgreSQL, never the original token.
 */

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
