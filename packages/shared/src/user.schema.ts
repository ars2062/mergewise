import { z } from 'zod';

import { roleSchema } from './role.schema.js';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

export const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(256);

export const loginBodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(256),
});

export const setupBodySchema = z.object({
  email: emailSchema,
  name: z.string().trim().min(1).max(100),
  password: passwordSchema,
});

export const createUserBodySchema = setupBodySchema.extend({
  role: roleSchema,
});

export const updateUserBodySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  role: roleSchema.optional(),
  password: passwordSchema.optional(),
});

export type LoginBody = z.infer<typeof loginBodySchema>;
export type SetupBody = z.infer<typeof setupBodySchema>;
export type CreateUserBody = z.infer<typeof createUserBodySchema>;
export type UpdateUserBody = z.infer<typeof updateUserBodySchema>;

export type UserDto = {
  id: string;
  email: string;
  name: string;
  role: z.infer<typeof roleSchema>;
  /** Whether the user can sign in with a password (SSO-only users can't). */
  hasPassword: boolean;
  createdAt: string;
};

export type SetupStatusDto = {
  needsSetup: boolean;
};
