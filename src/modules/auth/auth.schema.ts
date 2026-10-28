import { z } from "zod";

// Shared validation for email addresses.

const emailSchema = z
  .string()
  .trim()
  .lowercase()
  .email("Please provide a valid email address")
  .max(255, "Email must not exceed 255 characters");

// bcrypt only processes up to 72 bytes of password input.
const isWithinBcryptLimit = (password: string) =>
  Buffer.byteLength(password, "utf8") <= 72;

export const registerSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(120, "Name must not exceed 120 characters"),

    email: emailSchema,

    password: z
      .string()
      .min(8, "Password must be at least 8 characters long")
      .refine(isWithinBcryptLimit, "Password must not exceed 72 bytes"),
  })
  .strict();

// Validate data for login.
export const loginSchema = z
  .object({
    email: emailSchema,
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long")
      .refine(isWithinBcryptLimit, "Password must not exceed 72 bytes"),
  })
  .strict();

// Infer TypeScript types from the schemas.

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
