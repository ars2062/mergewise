import type { AiProviderKind } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { encryptedColumn } from '../../crypto/secret.util.js';

@Entity({ name: 'ai_providers' })
export class AiProvider {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text', unique: true })
  name: string;

  @Column({ type: 'text' })
  kind: AiProviderKind;

  /** Model id, or the deployment name for Azure. */
  @Column({ type: 'text' })
  model: string;

  @Column({ type: 'text', nullable: true })
  baseUrl: string | null;

  @Column({ type: 'text', nullable: true })
  region: string | null;

  /** Plaintext in memory, AES-256-GCM in the database. */
  @Column({ type: 'text', nullable: true, transformer: encryptedColumn })
  apiKey: string | null;

  @Column({ type: 'text', nullable: true, transformer: encryptedColumn })
  subscriptionCredentials: string | null;

  @Column({ type: 'text', nullable: true, transformer: encryptedColumn })
  subscriptionPending: string | null;

  @Column({ type: 'text', default: 'disconnected' })
  connectionStatus: 'disconnected' | 'connected' | 'reconnect-required';

  @Column({ type: 'text', nullable: true })
  accountLabel: string | null;

  /** USD per million input tokens, for cost tracking. */
  @Column({ type: 'double precision', nullable: true })
  inputPricePerMillion: number | null;

  /** USD per million output tokens, for cost tracking. */
  @Column({ type: 'double precision', nullable: true })
  outputPricePerMillion: number | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
