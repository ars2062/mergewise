import type { AiProviderKind } from '@mergewise/shared';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { encryptedColumn } from '../../crypto/secret.util.js';

/** Short-lived OAuth authorization, attached to a gateway only when its form is saved. */
@Entity({ name: 'subscription_logins' })
export class SubscriptionLogin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'text' })
  kind: AiProviderKind;

  @Index()
  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'text', nullable: true, transformer: encryptedColumn })
  subscriptionPending: string | null;

  @Column({ type: 'text', nullable: true, transformer: encryptedColumn })
  subscriptionCredentials: string | null;

  @Column({ type: 'text', nullable: true })
  accountLabel: string | null;

  @Column({ type: 'text', default: 'disconnected' })
  connectionStatus: 'disconnected' | 'connected' | 'reconnect-required';
}
