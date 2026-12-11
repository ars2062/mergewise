import type { MemoryDto, MemorySource } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Project } from './project.entity.js';
import { User } from './user.entity.js';

@Entity({ name: 'project_memories' })
@Index(['projectId', 'status'])
@Index('project_memories_search', { synchronize: false })
export class ProjectMemory {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'uuid' }) projectId: string;
  @ManyToOne(() => Project, { onDelete: 'CASCADE' }) project: Project;
  @Column({ type: 'text' }) title: string;
  @Column({ type: 'text' }) explanation: string;
  @Column({ type: 'jsonb', default: [] }) paths: string[];
  @Column({ type: 'text' }) status: MemoryDto['status'];
  @Column({ type: 'int', default: 1 }) revision: number;
  @Column({ type: 'jsonb', nullable: true }) source: MemorySource | null;
  @Column({ type: 'text', nullable: true, unique: true }) proposalKey:
    string | null;
  @Column({ type: 'uuid', nullable: true }) createdById: string | null;
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  createdBy: User | null;
  @Column({ type: 'uuid', nullable: true }) approvedById: string | null;
  @ManyToOne(() => User, { onDelete: 'SET NULL', nullable: true })
  approvedBy: User | null;
  @Column({ type: 'timestamptz', nullable: true }) verifiedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt: Date;
}
