import type { SkillMode } from '@mergewise/shared';
import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Plugin } from './plugin.entity.js';

/** One skill from a skill pack, with its text stored so it doesn't depend on the repo. */
@Entity({ name: 'skills' })
@Index(['pluginId', 'name'], { unique: true })
export class Skill {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  pluginId: string;

  @ManyToOne(() => Plugin, { onDelete: 'CASCADE' })
  plugin: Plugin;

  @Column({ type: 'text' })
  name: string;

  @Column({ type: 'text' })
  description: string;

  /** SKILL.md without its front matter, tool names already mapped. */
  @Column({ type: 'text' })
  body: string;

  /** Other markdown files next to SKILL.md, by relative path. */
  @Column({ type: 'jsonb', default: {} })
  files: Record<string, string>;

  /** Global mode; projects can override it with a {@link SkillSetting}. */
  @Column({ type: 'text', default: 'on_demand' })
  mode: SkillMode;
}
