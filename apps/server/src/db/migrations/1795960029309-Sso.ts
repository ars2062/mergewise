import { MigrationInterface, QueryRunner } from 'typeorm';

export class Sso1795960029309 implements MigrationInterface {
  name = 'Sso1795960029309';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "auth_providers" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "kind" text NOT NULL, "name" text NOT NULL, "slug" text NOT NULL, "issuerUrl" text, "clientId" text NOT NULL, "clientSecret" text NOT NULL, "defaultRole" text NOT NULL DEFAULT 'viewer', "allowSignup" boolean NOT NULL DEFAULT true, "allowedEmailDomains" jsonb NOT NULL DEFAULT '[]', "isEnabled" boolean NOT NULL DEFAULT true, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_1def92779b5bd21167f60595b1b" UNIQUE ("slug"), CONSTRAINT "PK_cb277e892a115855fc95c373422" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "identities" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "userId" uuid NOT NULL, "providerId" uuid NOT NULL, "subject" text NOT NULL, "email" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_7b2f8cccf4ac6a2d7e6e9e8b1f6" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_db0183144191a3caada5ecf053" ON "identities"  ("providerId", "subject") `,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "passwordHash" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "identities" ADD CONSTRAINT "FK_3144d31adb77f8fdd5aecf28f4a" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "identities" ADD CONSTRAINT "FK_a4688cf528b68018539fe65a31c" FOREIGN KEY ("providerId") REFERENCES "auth_providers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "identities" DROP CONSTRAINT "FK_a4688cf528b68018539fe65a31c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "identities" DROP CONSTRAINT "FK_3144d31adb77f8fdd5aecf28f4a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "passwordHash" SET NOT NULL`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_db0183144191a3caada5ecf053"`,
    );
    await queryRunner.query(`DROP TABLE "identities"`);
    await queryRunner.query(`DROP TABLE "auth_providers"`);
  }
}
