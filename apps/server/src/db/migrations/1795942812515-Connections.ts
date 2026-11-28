import { MigrationInterface, QueryRunner } from 'typeorm';

export class Connections1795942812515 implements MigrationInterface {
  name = 'Connections1795942812515';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "ai_providers" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" text NOT NULL, "kind" text NOT NULL, "model" text NOT NULL, "baseUrl" text, "region" text, "apiKey" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_977b5cdcd754ad0457cf80a3fe0" UNIQUE ("name"), CONSTRAINT "PK_de28ebefc0fb425c37b27a4c0a7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "scm_connections" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "name" text NOT NULL, "kind" text NOT NULL, "baseUrl" text NOT NULL, "token" text NOT NULL, "botUserId" bigint, "botUsername" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_9a5dc7a574fbff72f397f18be38" UNIQUE ("name"), CONSTRAINT "PK_f7c197d9b54c3ea95de7ef1e2dc" PRIMARY KEY ("id"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "scm_connections"`);
    await queryRunner.query(`DROP TABLE "ai_providers"`);
  }
}
