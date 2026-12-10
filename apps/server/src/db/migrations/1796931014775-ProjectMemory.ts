import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectMemory1796931014775 implements MigrationInterface {
  name = 'ProjectMemory1796931014775';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "project_memories" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "projectId" uuid NOT NULL, "title" text NOT NULL, "explanation" text NOT NULL, "paths" jsonb NOT NULL DEFAULT '[]', "status" text NOT NULL, "revision" integer NOT NULL DEFAULT '1', "source" jsonb, "proposalKey" text, "createdById" uuid, "approvedById" uuid, "verifiedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_a1f65530eae197d822b2e879855" UNIQUE ("proposalKey"), CONSTRAINT "PK_975da8368052fb804f01c21342f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1b09be257294c306d711cc9adf" ON "project_memories"  ("projectId", "status") `,
    );
    await queryRunner.query(
      `CREATE TABLE "memory_revisions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "memoryId" uuid NOT NULL, "revision" integer NOT NULL, "title" text NOT NULL, "explanation" text NOT NULL, "paths" jsonb NOT NULL, "actorId" uuid, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_99ced6adeed94ea3f8c4101fc8d" UNIQUE ("memoryId", "revision"), CONSTRAINT "PK_4522f6bfc903f9c8411dccb244c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_memories" ADD CONSTRAINT "FK_f7a1adbcfed26dd38cf3f16f68e" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_memories" ADD CONSTRAINT "FK_47fb74a5295c7db2c945d5c9c32" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_memories" ADD CONSTRAINT "FK_479cca39d102d445d4e47ca1e89" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "memory_revisions" ADD CONSTRAINT "FK_07f5c319a85094c171d8c000c0d" FOREIGN KEY ("memoryId") REFERENCES "project_memories"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "memory_revisions" ADD CONSTRAINT "FK_d12dfe55f6f42c93f2d9782e155" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "project_memories_search" ON "project_memories" USING GIN (to_tsvector('simple', title || ' ' || explanation))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "project_memories_search"`);
    await queryRunner.query(
      `ALTER TABLE "memory_revisions" DROP CONSTRAINT "FK_d12dfe55f6f42c93f2d9782e155"`,
    );
    await queryRunner.query(
      `ALTER TABLE "memory_revisions" DROP CONSTRAINT "FK_07f5c319a85094c171d8c000c0d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_memories" DROP CONSTRAINT "FK_479cca39d102d445d4e47ca1e89"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_memories" DROP CONSTRAINT "FK_47fb74a5295c7db2c945d5c9c32"`,
    );
    await queryRunner.query(
      `ALTER TABLE "project_memories" DROP CONSTRAINT "FK_f7a1adbcfed26dd38cf3f16f68e"`,
    );
    await queryRunner.query(`DROP TABLE "memory_revisions"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1b09be257294c306d711cc9adf"`,
    );
    await queryRunner.query(`DROP TABLE "project_memories"`);
  }
}
