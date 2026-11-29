import type {
  AnchorDto,
  FindingCategory,
  FindingState,
  ReviewTag,
} from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Review } from './review.entity.js';

/** Something the agent wants to say, before it becomes (or doesn't become) a comment. */
@Entity({ name: 'findings' })
@Index(['reviewId'])
@Index(['state'])
export class Finding {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  reviewId: string;

  @ManyToOne(() => Review, { onDelete: 'CASCADE' })
  review: Review;

  @Column({ type: 'text' })
  category: FindingCategory;

  @Column({ type: 'text' })
  tag: ReviewTag;

  /** Comment text without the `tag:` prefix. */
  @Column({ type: 'text' })
  text: string;

  @Column({ type: 'jsonb', nullable: true })
  anchor: AnchorDto | null;

  @Column({ type: 'text', nullable: true })
  context: string | null;

  /** Hash of path, line, tag and normalized text; repeats across reviews are dropped. */
  @Column({ type: 'text' })
  fingerprint: string;

  @Column({ type: 'text' })
  state: FindingState;

  @Column({ type: 'text', nullable: true })
  dropReason: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
