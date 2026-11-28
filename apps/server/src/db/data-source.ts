import 'reflect-metadata';

import { join } from 'node:path';

import { DataSource } from 'typeorm';

import { env } from '../env.js';

export const dataSource = new DataSource({
  type: 'postgres',
  url: env.DATABASE_URL,
  uuidExtension: 'pgcrypto',
  entities: [join(import.meta.dirname, 'entities', '*.entity.{ts,js}')],
  migrations: [join(import.meta.dirname, 'migrations', '*.{ts,js}')],
  migrationsRun: true,
  logging: ['error', 'migration'],
});
