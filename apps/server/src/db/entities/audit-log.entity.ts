import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from './user.entity.js';

/** Who did what to a sensitive setting (plugins first). */
@Entity({ name: 'audit_log' })
@Index(['createdAt'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  actor: User | null;

  /** Dotted action name, e.g. `plugin.install`. */
  @Column({ type: 'text' })
  action: string;

  /** What it was done to, e.g. the plugin name. */
  @Column({ type: 'text' })
  target: string;

  @Column({ type: 'jsonb', default: {} })
  details: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
