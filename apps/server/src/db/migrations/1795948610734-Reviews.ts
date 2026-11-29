import { MigrationInterface, QueryRunner } from 'typeorm';

export class Reviews1795948610734 implements MigrationInterface {
  name = 'Reviews1795948610734';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "reviews" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "projectId" uuid NOT NULL, "mrIid" integer NOT NULL, "mrTitle" text NOT NULL, "mrWebUrl" text NOT NULL, "mode" text NOT NULL, "status" text NOT NULL, "headSha" text NOT NULL, "sinceSha" text, "deliveryMode" text NOT NULL, "isDryRun" boolean NOT NULL DEFAULT false, "model" text, "inputTokens" integer NOT NULL DEFAULT '0', "outputTokens" integer NOT NULL DEFAULT '0', "summary" text, "error" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "finishedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_231ae565c273ee700b283f15c1d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_875e88a4f2848d4f63789f2f9a" ON "reviews"  ("projectId", "mrIid", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE TABLE "findings" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "reviewId" uuid NOT NULL, "category" text NOT NULL, "tag" text NOT NULL, "text" text NOT NULL, "anchor" jsonb, "context" text, "fingerprint" text NOT NULL, "state" text NOT NULL, "dropReason" text, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ae9807d6293c23c13ff8804d09c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_7d21d487efd8a025bc0dd37027" ON "findings"  ("state") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1486895d43bb5d0c41306cf099" ON "findings"  ("reviewId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "review_comments" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "projectId" uuid NOT NULL, "mrIid" integer NOT NULL, "kind" text NOT NULL, "findingId" uuid, "tag" text, "fingerprint" text, "discussionId" text, "noteId" text, "draftNoteId" text, "threadOutcome" text, "botReplyCount" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_7a18556c348d381630855d05f0a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a91bf5e459ae9478aaacfc13a7" ON "review_comments"  ("discussionId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_72457a44f0d03e8474a2d67687" ON "review_comments"  ("projectId", "mrIid") `,
    );
    await queryRunner.query(
      `CREATE TABLE "review_steps" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "reviewId" uuid NOT NULL, "position" integer NOT NULL, "stepNumber" integer NOT NULL, "kind" text NOT NULL, "toolName" text, "input" jsonb, "output" jsonb, "isError" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9bc6f6aac56781c36c56345b43d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_15e94701e077169885766200f8" ON "review_steps"  ("reviewId", "position") `,
    );
    await queryRunner.query(
      `ALTER TABLE "reviews" ADD CONSTRAINT "FK_ee90086bb783380da5453d240b9" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "findings" ADD CONSTRAINT "FK_1486895d43bb5d0c41306cf0999" FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_comments" ADD CONSTRAINT "FK_cb6fa2b368ba756c0c1682d7dee" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_comments" ADD CONSTRAINT "FK_6dbe5e280a4132638ae8a6971f0" FOREIGN KEY ("findingId") REFERENCES "findings"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_steps" ADD CONSTRAINT "FK_5cc0329c7f41884ed77dbe00691" FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "review_steps" DROP CONSTRAINT "FK_5cc0329c7f41884ed77dbe00691"`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_comments" DROP CONSTRAINT "FK_6dbe5e280a4132638ae8a6971f0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "review_comments" DROP CONSTRAINT "FK_cb6fa2b368ba756c0c1682d7dee"`,
    );
    await queryRunner.query(
      `ALTER TABLE "findings" DROP CONSTRAINT "FK_1486895d43bb5d0c41306cf0999"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reviews" DROP CONSTRAINT "FK_ee90086bb783380da5453d240b9"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_15e94701e077169885766200f8"`,
    );
    await queryRunner.query(`DROP TABLE "review_steps"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_72457a44f0d03e8474a2d67687"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a91bf5e459ae9478aaacfc13a7"`,
    );
    await queryRunner.query(`DROP TABLE "review_comments"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1486895d43bb5d0c41306cf099"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_7d21d487efd8a025bc0dd37027"`,
    );
    await queryRunner.query(`DROP TABLE "findings"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_875e88a4f2848d4f63789f2f9a"`,
    );
    await queryRunner.query(`DROP TABLE "reviews"`);
  }
}
