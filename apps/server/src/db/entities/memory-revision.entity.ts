import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

import { ProjectMemory } from './project-memory.entity.js';
import { User } from './user.entity.js';

/** An immutable snapshot of an entry's content, including its initial proposal. */
@Entity({ name: 'memory_revisions' })
@Unique(['memoryId', 'revision'])
export class MemoryRevision {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) memoryId: string;
  @ManyToOne(() => ProjectMemory, { onDelete: 'CASCADE' })
  memory: ProjectMemory;
  @Column({ type: 'int' }) revision: number;
  @Column({ type: 'text' }) title: string;
  @Column({ type: 'text' }) explanation: string;
  @Column({ type: 'jsonb' }) paths: string[];
  @Column({ type: 'uuid', nullable: true }) actorId: string | null;
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  actor: User | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
