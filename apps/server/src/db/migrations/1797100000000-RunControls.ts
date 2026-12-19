import type { MigrationInterface, QueryRunner } from 'typeorm';
export class RunControls1797100000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      'ALTER TABLE reviews ADD checkpoint text, ADD progress jsonb, ADD preview jsonb',
    );
  }
  async down(q: QueryRunner) {
    await q.query(
      'ALTER TABLE reviews DROP checkpoint, DROP progress, DROP preview',
    );
  }
}
