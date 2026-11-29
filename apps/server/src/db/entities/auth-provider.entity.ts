import type { AuthProviderKind, Role } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { encryptedColumn } from '../../crypto/secret.util.js';

/** A single sign-on provider: an OIDC issuer, a GitLab instance or GitHub. */
@Entity({ name: 'auth_providers' })
export class AuthProvider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  kind: AuthProviderKind;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text', unique: true })
  slug: string;

  @Column({ type: 'text', nullable: true })
  issuerUrl: string | null;

  @Column({ type: 'text' })
  clientId: string;

  /** Plaintext in memory, AES-256-GCM in the database. */
  @Column({ type: 'text', transformer: encryptedColumn })
  clientSecret: string;

  @Column({ type: 'text', default: 'viewer' })
  defaultRole: Role;

  @Column({ type: 'boolean', default: true })
  allowSignup: boolean;

  @Column({ type: 'jsonb', default: [] })
  allowedEmailDomains: string[];

  @Column({ type: 'boolean', default: true })
  isEnabled: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
