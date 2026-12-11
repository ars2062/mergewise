import { MigrationInterface, QueryRunner } from 'typeorm';

export class SubscriptionLoginDrafts1796983136775 implements MigrationInterface {
  name = 'SubscriptionLoginDrafts1796983136775';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "subscription_logins" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "userId" uuid NOT NULL, "kind" text NOT NULL, "expiresAt" TIMESTAMP WITH TIME ZONE NOT NULL, "subscriptionPending" text, "subscriptionCredentials" text, "accountLabel" text, "connectionStatus" text NOT NULL DEFAULT 'disconnected', CONSTRAINT "PK_c916a4ee56dbed65d4c0dbb3201" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_658766ac68ec65598fc68c5c09" ON "subscription_logins"  ("expiresAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_658766ac68ec65598fc68c5c09"`,
    );
    await queryRunner.query(`DROP TABLE "subscription_logins"`);
  }
}
