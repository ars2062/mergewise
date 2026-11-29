import { MigrationInterface, QueryRunner } from 'typeorm';

export class JobTypes1795949445337 implements MigrationInterface {
  name = 'JobTypes1795949445337';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reviews" ADD "jobType" text NOT NULL DEFAULT 'review'`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_comments" ADD "needsHuman" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "reviews" ALTER COLUMN "mode" DROP NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reviews" ALTER COLUMN "mode" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_comments" DROP COLUMN "needsHuman"`,
    );
    await queryRunner.query(`ALTER TABLE "reviews" DROP COLUMN "jobType"`);
  }
}
