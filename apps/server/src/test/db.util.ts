import { dataSource } from '../db/data-source.js';

/**
 * Connects the shared data source to the test database and recreates the schema from migrations.
 */
export const resetDatabase = async () => {
  if (!dataSource.isInitialized) await dataSource.initialize();
  await dataSource.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await dataSource.runMigrations();
  return dataSource;
};
