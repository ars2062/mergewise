import type { ReviewTag } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Finding } from './finding.entity.js';
import { Project } from './project.entity.js';

export type ThreadOutcome = 'accepted' | 'dismissed' | 'fixed' | 'held';

/** A comment the bot put on GitLab: a finding (draft or published) or the MR summary note. */
@Entity({ name: 'review_comments' })
@Index(['projectId', 'mrIid'])
@Index(['discussionId'])
export class ReviewComment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  projectId: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  project: Project;

  @Column({ type: 'int' })
  mrIid: number;

  @Column({ type: 'text' })
  kind: 'finding' | 'summary';

  @Column({ type: 'uuid', nullable: true })
  findingId: string | null;

  @ManyToOne(() => Finding, { onDelete: 'SET NULL', nullable: true })
  finding: Finding | null;

  @Column({ type: 'text', nullable: true })
  tag: ReviewTag | null;

  @Column({ type: 'text', nullable: true })
  fingerprint: string | null;

  /** Set once published; draft notes get one when the human submits the review. */
  @Column({ type: 'text', nullable: true })
  discussionId: string | null;

  @Column({ type: 'text', nullable: true })
  noteId: string | null;

  @Column({ type: 'text', nullable: true })
  draftNoteId: string | null;

  @Column({ type: 'text', nullable: true })
  threadOutcome: ThreadOutcome | null;

  @Column({ type: 'int', default: 0 })
  botReplyCount: number;

  /** Set when the bot stopped replying (reply limit) and a person should look. */
  @Column({ type: 'boolean', default: false })
  needsHuman: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
