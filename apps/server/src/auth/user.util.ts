import type { UserDto } from '@mergewise/shared';

import type { User } from '../db/entities/user.entity.js';

export const toUserDto = (user: User): UserDto => ({
  id: user.id,
  email: user.email,
  name: user.name,
  role: user.role,
  hasPassword: user.passwordHash !== null,
  createdAt: user.createdAt.toISOString(),
});
