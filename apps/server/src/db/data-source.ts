import 'reflect-metadata';

import { DataSource } from 'typeorm';

import { env } from '../env.js';
import * as entities from './entities/index.js';
import { migrations } from './migrations/index.js';

export const dataSource = new DataSource({
  type: 'postgres',
  url: env.DATABASE_URL,
  uuidExtension: 'pgcrypto',
  entities: Object.values(entities),
  migrations,
  migrationsRun: true,
  logging: ['error', 'migration'],
});
