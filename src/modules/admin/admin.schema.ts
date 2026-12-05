import { z } from 'zod';

export const userIdParamsSchema = z
  .object({
    userId: z.string().uuid('Invalid user ID'),
  })
  .strip();

export const promoteUserSchema = z
  .object({
    role: z.literal('instructor'),
  })
  .strict();

export type UserIdParams = z.infer<typeof userIdParamsSchema>;
export type PromoUserInput = z.infer<typeof promoteUserSchema>;
