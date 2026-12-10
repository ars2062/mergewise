import { MigrationInterface, QueryRunner } from 'typeorm';

export class SubscriptionConnections1796930119403 implements MigrationInterface {
  name = 'SubscriptionConnections1796930119403';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "ai_providers" ADD "subscriptionCredentials" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" ADD "subscriptionPending" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" ADD "connectionStatus" text NOT NULL DEFAULT 'disconnected'`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" ADD "accountLabel" text`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "ai_providers" DROP COLUMN "accountLabel"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" DROP COLUMN "connectionStatus"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" DROP COLUMN "subscriptionPending"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ai_providers" DROP COLUMN "subscriptionCredentials"`,
    );
  }
}
