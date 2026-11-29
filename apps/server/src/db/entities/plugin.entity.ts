import type { PluginKind } from '@mergewise/shared';
import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/** An installed skill pack (git repo, content stored here) or code plugin (npm package on disk). */
@Entity({ name: 'plugins' })
export class Plugin {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'text' })
  kind: PluginKind;

  @Column({ type: 'text', unique: true })
  name: string;

  /** Git URL or npm spec it was installed from. */
  @Column({ type: 'text' })
  source: string;

  /** Git ref that was asked for, to update from. */
  @Column({ type: 'text', nullable: true })
  ref: string | null;

  /** Commit SHA (skill pack) or exact version (code plugin) that is installed. */
  @Column({ type: 'text' })
  pinned: string;

  /** npm integrity hash of the installed tarball (code plugins). */
  @Column({ type: 'text', nullable: true })
  integrity: string | null;

  /** Folder the code plugin was installed into, under `PLUGINS_DIR`. */
  @Column({ type: 'text', nullable: true })
  installDir: string | null;

  @Column({ type: 'boolean', default: true })
  isEnabled: boolean;

  @Column({ type: 'jsonb', default: {} })
  settings: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
