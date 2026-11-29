import type { PromptKind, PromptMode, PromptScope } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Project } from './project.entity.js';
import { User } from './user.entity.js';

/**
 * One saved version of a prompt override. The highest `version` per kind, scope and project
 * is the current one; older rows are the history.
 */
@Entity({ name: 'prompt_templates' })
@Index(['kind', 'scope', 'projectId', 'version'])
export class PromptTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  kind: PromptKind;

  @Column({ type: 'text' })
  scope: PromptScope;

  @Column({ type: 'uuid', nullable: true })
  projectId: string | null;

  @ManyToOne(() => Project, { onDelete: 'CASCADE', nullable: true })
  project: Project | null;

  @Column({ type: 'text' })
  mode: PromptMode;

  /** `null` for a "reset to default" version. */
  @Column({ type: 'text', nullable: true })
  body: string | null;

  @Column({ type: 'int' })
  version: number;

  @Column({ type: 'uuid', nullable: true })
  authorId: string | null;

  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  author: User | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
