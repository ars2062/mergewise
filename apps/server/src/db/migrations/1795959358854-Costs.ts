import { MigrationInterface, QueryRunner } from 'typeorm';

export class Costs1795959358854 implements MigrationInterface {
  name = 'Costs1795959358854';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "ai_providers" ADD "inputPricePerMillion" double precision`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" ADD "outputPricePerMillion" double precision`,
    );
    await queryRunner.query(
      `ALTER TABLE "reviews" ADD "costUsd" double precision`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "reviews" DROP COLUMN "costUsd"`);
    await queryRunner.query(
      `ALTER TABLE "ai_providers" DROP COLUMN "outputPricePerMillion"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" DROP COLUMN "inputPricePerMillion"`,
    );
  }
}
