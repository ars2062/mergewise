import { z } from 'zod';

/** Roles ordered from least to most privileged. */
export const ROLES = ['viewer', 'maintainer', 'admin'] as const;

export const roleSchema = z.enum(ROLES);

export type Role = z.infer<typeof roleSchema>;

/**
 * Checks whether `role` grants at least the privileges of `required`.
 */
export const hasRole = (role: Role, required: Role) =>
  ROLES.indexOf(role) >= ROLES.indexOf(required);
