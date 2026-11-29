import { MigrationInterface, QueryRunner } from 'typeorm';

export class Prompts1795947880826 implements MigrationInterface {
  name = 'Prompts1795947880826';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "prompt_templates" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "kind" text NOT NULL, "scope" text NOT NULL, "projectId" uuid, "mode" text NOT NULL, "body" text, "version" integer NOT NULL, "authorId" uuid, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_d8621cc428ff586db3e3a8f5b74" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_29b40111dea6141197b6993eef" ON "prompt_templates"  ("kind", "scope", "projectId", "version") `,
    );
    await queryRunner.query(
      `ALTER TABLE "prompt_templates" ADD CONSTRAINT "FK_f1eb381d364c4ae97bf6aa354ad" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "prompt_templates" ADD CONSTRAINT "FK_27278dc407cd999c059ea09649e" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "prompt_templates" DROP CONSTRAINT "FK_27278dc407cd999c059ea09649e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "prompt_templates" DROP CONSTRAINT "FK_f1eb381d364c4ae97bf6aa354ad"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_29b40111dea6141197b6993eef"`,
    );
    await queryRunner.query(`DROP TABLE "prompt_templates"`);
  }
}
