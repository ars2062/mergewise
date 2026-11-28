import type { ScmKind } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { encryptedColumn } from '../../crypto/secret.util.js';

@Entity({ name: 'scm_connections' })
export class ScmConnection {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text', unique: true })
  name: string;

  @Column({ type: 'text' })
  kind: ScmKind;

  @Column({ type: 'text' })
  baseUrl: string;

  /** Bot token. Plaintext in memory, AES-256-GCM in the database. */
  @Column({ type: 'text', transformer: encryptedColumn })
  token: string;

  /** Filled by the connection test; used to ignore the bot's own events. */
  @Column({ type: 'bigint', nullable: true })
  botUserId: string | null;

  @Column({ type: 'text', nullable: true })
  botUsername: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
