import { MigrationInterface, QueryRunner } from 'typeorm';

export class Plugins1795950727138 implements MigrationInterface {
  name = 'Plugins1795950727138';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "audit_log" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "actorId" uuid, "action" text NOT NULL, "target" text NOT NULL, "details" jsonb NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_07fefa57f7f5ab8fc3f52b3ed0b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_78e013ffae12f5a1fc1dbefff9" ON "audit_log"  ("createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "skills" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "pluginId" uuid NOT NULL, "name" text NOT NULL, "description" text NOT NULL, "body" text NOT NULL, "files" jsonb NOT NULL DEFAULT '{}', "mode" text NOT NULL DEFAULT 'on_demand', CONSTRAINT "PK_0d3212120f4ecedf90864d7e298" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_258cc506eb69f571194e9fe657" ON "skills"  ("pluginId", "name") `,
    );
    await queryRunner.query(
      `CREATE TABLE "plugins" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "kind" text NOT NULL, "name" text NOT NULL, "source" text NOT NULL, "ref" text, "pinned" text NOT NULL, "integrity" text, "installDir" text, "isEnabled" boolean NOT NULL DEFAULT true, "settings" jsonb NOT NULL DEFAULT '{}', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_0479844f05c1132f8929cab1c8a" UNIQUE ("name"), CONSTRAINT "PK_bb3d17826b76295957a253ba73e" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "skill_settings" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "skillId" uuid NOT NULL, "projectId" uuid NOT NULL, "mode" text NOT NULL, CONSTRAINT "PK_a3b5bc49491014d98bea43443f2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_a5fa5cd71cd970cbf31bdec377" ON "skill_settings"  ("skillId", "projectId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_log" ADD CONSTRAINT "FK_cb6aa6f6fd56f08eafb60316225" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "skills" ADD CONSTRAINT "FK_cd9e7ccd1be00ef19a4e9e0959c" FOREIGN KEY ("pluginId") REFERENCES "plugins"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "skill_settings" ADD CONSTRAINT "FK_4f979d269207f3f55955117fa80" FOREIGN KEY ("skillId") REFERENCES "skills"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "skill_settings" ADD CONSTRAINT "FK_da27e696c46e4feebb9248a242b" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "skill_settings" DROP CONSTRAINT "FK_da27e696c46e4feebb9248a242b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "skill_settings" DROP CONSTRAINT "FK_4f979d269207f3f55955117fa80"`,
    );
    await queryRunner.query(
      `ALTER TABLE "skills" DROP CONSTRAINT "FK_cd9e7ccd1be00ef19a4e9e0959c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "audit_log" DROP CONSTRAINT "FK_cb6aa6f6fd56f08eafb60316225"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a5fa5cd71cd970cbf31bdec377"`,
    );
    await queryRunner.query(`DROP TABLE "skill_settings"`);
    await queryRunner.query(`DROP TABLE "plugins"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_258cc506eb69f571194e9fe657"`,
    );
    await queryRunner.query(`DROP TABLE "skills"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_78e013ffae12f5a1fc1dbefff9"`,
    );
    await queryRunner.query(`DROP TABLE "audit_log"`);
  }
}
