import type { SkillMode } from '@mergewise/shared';
import {
  Column,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Project } from './project.entity.js';
import { Skill } from './skill.entity.js';

/** A project's override of a skill's global mode. */
@Entity({ name: 'skill_settings' })
@Index(['skillId', 'projectId'], { unique: true })
export class SkillSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  skillId: string;

  @ManyToOne(() => Skill, { onDelete: 'CASCADE' })
  skill: Skill;

  @Column({ type: 'uuid' })
  projectId: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  project: Project;

  @Column({ type: 'text' })
  mode: SkillMode;
}
