import type { DeliveryMode, ReviewStatus } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Project } from './project.entity.js';

/** One run of the review job on one MR head. */
@Entity({ name: 'reviews' })
@Index(['projectId', 'mrIid', 'createdAt'])
export class Review {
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

  @Column({ type: 'text' })
  mode: 'full' | 'incremental';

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

  @Column({ type: 'text', nullable: true })
  summary: string | null;

  @Column({ type: 'text', nullable: true })
  error: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt: Date | null;
}
