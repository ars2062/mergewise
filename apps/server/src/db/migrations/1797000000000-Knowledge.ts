import type { MigrationInterface, QueryRunner } from 'typeorm';

// Keep storage portable. Cast real[] to vector only on installations with pgvector.
export class Knowledge1797000000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`CREATE TABLE knowledge_sync (
 project uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
 generation uuid NOT NULL DEFAULT gen_random_uuid(), model text NOT NULL,
 sha text, synced timestamptz, error text, done int DEFAULT 0, total int DEFAULT 0);
 CREATE TABLE knowledge_chunks (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project uuid NOT NULL REFERENCES knowledge_sync(project) ON DELETE CASCADE,
 memory uuid REFERENCES project_memories(id) ON DELETE CASCADE,
 revision int, path text, blob text, sha text, first_line int, last_line int,
 content text NOT NULL, hash text NOT NULL, embedding real[] NOT NULL,
 UNIQUE(project,memory), UNIQUE(project,path,first_line));
 CREATE INDEX knowledge_text ON knowledge_chunks USING gin(to_tsvector('simple',content));
 CREATE FUNCTION forget_old_memory() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN DELETE FROM knowledge_chunks WHERE memory=NEW.id; RETURN NEW; END $$;
 CREATE TRIGGER invalidate_memory AFTER UPDATE ON project_memories FOR EACH ROW EXECUTE FUNCTION forget_old_memory()`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'DROP TRIGGER invalidate_memory ON project_memories; DROP FUNCTION forget_old_memory(); DROP TABLE knowledge_chunks, knowledge_sync',
    );
  }
}
