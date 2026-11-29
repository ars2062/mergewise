import type { DataSource } from 'typeorm';

import type { AuthProvider } from '../db/entities/auth-provider.entity.js';
import { Identity } from '../db/entities/identity.entity.js';
import { User } from '../db/entities/user.entity.js';
import { SsoError, type SsoProfile } from './sso.service.js';

/**
 * Finds or creates the user behind a sign-on profile:
 * 1. a known identity signs in its user;
 * 2. otherwise a user with the same email is linked, but only when the provider verified it;
 * 3. otherwise a new user is created with the provider's default role, if sign-up is allowed.
 * Allowed email domains apply to all three.
 * @throws {SsoError} When the person may not sign in, with the reason.
 */
export const resolveSsoUser = async (
  dataSource: DataSource,
  provider: AuthProvider,
  profile: SsoProfile,
) => {
  const email = profile.email?.trim().toLowerCase() ?? null;
  const domains = provider.allowedEmailDomains;
  if (domains.length > 0) {
    const domain = email?.split('@')[1];
    if (
      !email ||
      !profile.isEmailVerified ||
      !domain ||
      !domains.includes(domain)
    ) {
      throw new SsoError(
        `Only ${domains.join(', ')} accounts can sign in here.`,
      );
    }
  }

  const identities = dataSource.getRepository(Identity);
  const known = await identities.findOne({
    where: { providerId: provider.id, subject: profile.subject },
    relations: { user: true },
  });
  if (known) return known.user;

  if (!email) {
    throw new SsoError(`${provider.name} did not share an email address.`);
  }
  if (!profile.isEmailVerified) {
    throw new SsoError(`${provider.name} has not verified ${email}.`);
  }

  return dataSource.transaction(async (manager) => {
    let user = await manager.getRepository(User).findOneBy({ email });
    if (!user) {
      if (!provider.allowSignup) {
        throw new SsoError(
          `There is no account for ${email}. Ask an admin to add you.`,
        );
      }
      user = await manager.getRepository(User).save({
        email,
        name: profile.name.slice(0, 100),
        role: provider.defaultRole,
        passwordHash: null,
      });
    }
    await manager.getRepository(Identity).save({
      userId: user.id,
      providerId: provider.id,
      subject: profile.subject,
      email,
    });
    return user;
  });
};
