import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Review } from './review.entity.js';

/** One tool call (or the model's final text) in a review's agent trace. */
@Entity({ name: 'review_steps' })
@Index(['reviewId', 'position'])
export class ReviewStep {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  reviewId: string;

  @ManyToOne(() => Review, { onDelete: 'CASCADE' })
  review: Review;

  @Column({ type: 'int' })
  position: number;

  @Column({ type: 'int' })
  stepNumber: number;

  @Column({ type: 'text' })
  kind: 'tool' | 'text';

  @Column({ type: 'text', nullable: true })
  toolName: string | null;

  @Column({ type: 'jsonb', nullable: true })
  input: unknown;

  @Column({ type: 'jsonb', nullable: true })
  output: unknown;

  @Column({ type: 'boolean', default: false })
  isError: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
