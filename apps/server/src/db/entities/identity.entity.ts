import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { AuthProvider } from './auth-provider.entity.js';
import { User } from './user.entity.js';

/** Links a user to their account at a sign-on provider. */
@Entity({ name: 'identities' })
@Index(['providerId', 'subject'], { unique: true })
export class Identity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user: User;

  @Column({ type: 'uuid' })
  providerId: string;

  @ManyToOne(() => AuthProvider, { onDelete: 'CASCADE' })
  provider: AuthProvider;

  /** The provider's stable user id (`sub`, or GitHub's numeric id). */
  @Column({ type: 'text' })
  subject: string;

  @Column({ type: 'text', nullable: true })
  email: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
