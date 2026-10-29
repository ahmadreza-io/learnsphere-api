import type { AuthContext } from "@/modules/auth/auth.types.ts";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export {};
