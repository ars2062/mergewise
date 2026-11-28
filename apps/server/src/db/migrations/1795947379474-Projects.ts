import { MigrationInterface, QueryRunner } from 'typeorm';

export class Projects1795947379474 implements MigrationInterface {
  name = 'Projects1795947379474';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "projects" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "scmConnectionId" uuid NOT NULL, "aiProviderId" uuid, "externalId" text NOT NULL, "pathWithNamespace" text NOT NULL, "webUrl" text NOT NULL, "webhookSecretHash" text NOT NULL, "hookId" text, "deliveryMode" text NOT NULL DEFAULT 'draft', "isEnabled" boolean NOT NULL DEFAULT true, "config" jsonb NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_de519530385ca401a8f7ed76bfb" UNIQUE ("scmConnectionId", "externalId"), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_45abfad9d9876fcf3b21358ac62" FOREIGN KEY ("scmConnectionId") REFERENCES "scm_connections"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "FK_2b6631e40a8fece7244f5abba9c" FOREIGN KEY ("aiProviderId") REFERENCES "ai_providers"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "FK_2b6631e40a8fece7244f5abba9c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "FK_45abfad9d9876fcf3b21358ac62"`,
    );
    await queryRunner.query(`DROP TABLE "projects"`);
  }
}
