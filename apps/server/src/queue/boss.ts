import { PgBoss } from 'pg-boss';

import { env } from '../env.js';

export const boss = new PgBoss(env.DATABASE_URL);
