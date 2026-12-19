import type { RunPreview, RunProgress } from '@mergewise/shared';
import type { DeliveryMode, ReviewStatus } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { encryptedColumn } from '../../crypto/secret.util.js';
import type { JobName } from '../../jobs/job.type.js';
import { Project } from './project.entity.js';

/** One run of a job (review, thread reply, autofill, question) on one MR head, with its trace. */
@Entity({ name: 'reviews' })
@Index(['projectId', 'mrIid', 'createdAt'])
export class Review {
  @Column({ type: 'text', nullable: true, transformer: encryptedColumn })
  checkpoint: string | null;
  @Column({ type: 'jsonb', nullable: true })
  progress: RunProgress | null;
  @Column({ type: 'jsonb', nullable: true })
  preview: RunPreview | null;

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  projectId: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  project: Project;

  @Column({ type: 'int' })
  mrIid: number;

  @Column({ type: 'text' })
  mrTitle: string;

  @Column({ type: 'text' })
  mrWebUrl: string;

  @Column({ type: 'text', default: 'review' })
  jobType: JobName;

  /** Review jobs only. */
  @Column({ type: 'text', nullable: true })
  mode: 'full' | 'incremental' | null;

  @Column({ type: 'text' })
  status: ReviewStatus;

  @Column({ type: 'text' })
  headSha: string;

  /** Head of the previous completed review, for incremental runs. */
  @Column({ type: 'text', nullable: true })
  sinceSha: string | null;

  @Column({ type: 'text' })
  deliveryMode: DeliveryMode;

  @Column({ type: 'boolean', default: false })
  isDryRun: boolean;

  @Column({ type: 'text', nullable: true })
  model: string | null;

  @Column({ type: 'int', default: 0 })
  inputTokens: number;

  @Column({ type: 'int', default: 0 })
  outputTokens: number;

  /** Cost from the provider's prices at the time; `null` when they weren't set. */
  @Column({ type: 'double precision', nullable: true })
  costUsd: number | null;

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
