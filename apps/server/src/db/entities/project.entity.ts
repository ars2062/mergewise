import type { DeliveryMode, ProjectConfig } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { AiProvider } from './ai-provider.entity.js';
import { ScmConnection } from './scm-connection.entity.js';

@Entity({ name: 'projects' })
@Unique(['scmConnectionId', 'externalId'])
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  scmConnectionId: string;

  @ManyToOne(() => ScmConnection, { onDelete: 'RESTRICT' })
  scmConnection: ScmConnection;

  @Column({ type: 'uuid', nullable: true })
  aiProviderId: string | null;

  @ManyToOne(() => AiProvider, { onDelete: 'SET NULL', nullable: true })
  aiProvider: AiProvider | null;

  /** The project's id on the code host. */
  @Column({ type: 'text' })
  externalId: string;

  @Column({ type: 'text' })
  pathWithNamespace: string;

  @Column({ type: 'text' })
  webUrl: string;

  /** SHA-256 of the webhook secret GitLab sends in `X-Gitlab-Token`. */
  @Column({ type: 'text' })
  webhookSecretHash: string;

  /** The webhook's id on the code host, to remove it on disconnect. */
  @Column({ type: 'text', nullable: true })
  hookId: string | null;

  @Column({ type: 'text', default: 'draft' })
  deliveryMode: DeliveryMode;

  @Column({ type: 'boolean', default: true })
  isEnabled: boolean;

  /** Partial {@link ProjectConfig}; read it through `projectConfigSchema.parse` to get defaults. */
  @Column({ type: 'jsonb', default: {} })
  config: Partial<ProjectConfig>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
