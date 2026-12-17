import { projectConfigSchema } from '@mergewise/shared';
import type { DataSource, EntityManager } from 'typeorm';

import { Project } from '../db/entities/project.entity.js';
import { ProjectMemory } from '../db/entities/project-memory.entity.js';
import { GitlabScm } from '../scm/gitlab/gitlab-scm.service.js';
import { chunkFile, indexable } from './chunk.util.js';
import { digest, embed, hasVector, modelKey } from './embedding.service.js';

export const syncKnowledge = async (db: DataSource, id: string) => {
  if (!(await hasVector(db))) return;
  const project = await db
    .getRepository(Project)
    .findOne({ where: { id }, relations: { scmConnection: true } });
  if (!project?.isEnabled) return;
  const config = projectConfigSchema.parse(project.config);
  if (!config.memoryEnabled || !config.semanticEnabled) return;
  const model = modelKey();
  const run = await db.transaction(async (manager) => {
    const current = await manager.findOne(Project, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (current?.updatedAt.getTime() !== project.updatedAt.getTime()) return;
    await manager.query(
      'DELETE FROM knowledge_sync WHERE project=$1 AND model<>$2',
      [id, model],
    );
    const [state] = await manager.query<
      { generation: string; sha: string | null }[]
    >(
      `INSERT INTO knowledge_sync(project,model) VALUES($1,$2)
 ON CONFLICT(project) DO UPDATE SET generation=gen_random_uuid(),error=null RETURNING generation,sha`,
      [id, model],
    );
    return state;
  });
  if (!run) return;
  const { generation } = run;
  // Never hold database locks during GitLab or embedding requests.
  const check = async (manager: EntityManager, code = false) => {
    const rows = await manager.query<unknown[]>(
      `SELECT 1 FROM projects p JOIN knowledge_sync s ON s.project=p.id
 WHERE p.id=$1 AND generation=$2 AND p."isEnabled" AND config @> $3::jsonb FOR UPDATE OF s`,
      [
        id,
        generation,
        JSON.stringify({
          memoryEnabled: true,
          semanticEnabled: true,
          ...(code ? { indexCode: true } : {}),
        }),
      ],
    );
    if (!rows.length) throw new Error('Index run cancelled');
  };
  try {
    const memories = await db
      .getRepository(ProjectMemory)
      .createQueryBuilder('m')
      .where('m.projectId=:id AND m.status=:status', { id, status: 'active' })
      .andWhere(
        'NOT EXISTS (SELECT FROM knowledge_chunks c WHERE c.memory=m.id AND c.revision=m.revision)',
      )
      .getMany();
    for (const memory of memories) {
      await check(db.manager);
      if (
        !(await db.getRepository(ProjectMemory).existsBy({
          id: memory.id,
          projectId: id,
          revision: memory.revision,
          status: 'active',
        }))
      )
        continue;
      const content = memory.title + '\n' + memory.explanation;
      const [vector] = await embed([content]);
      await db.transaction(async (manager) => {
        await check(manager);
        await manager.query(
          `INSERT INTO knowledge_chunks(project,memory,revision,content,hash,embedding)
 SELECT $1,id,revision,$4,$5,$6 FROM project_memories WHERE id=$2 AND revision=$3 AND status='active' AND "projectId"=$1 FOR SHARE ON CONFLICT DO NOTHING`,
          [id, memory.id, memory.revision, content, digest(content), vector],
        );
      });
    }
    let sha: string | null = null;
    if (config.indexCode) {
      const scm = new GitlabScm(
        project.scmConnection.baseUrl,
        project.scmConnection.token,
      );
      const external = project.externalId;
      const { defaultBranch } = await scm.getProject(external);
      if (!defaultBranch) throw new Error('Missing default branch');
      const tree = await scm.knowledgeTree(external, defaultBranch, run.sha);
      if (!tree) {
        await db.query(
          'UPDATE knowledge_sync SET synced=now() WHERE generation=$1',
          [generation],
        );
        return;
      }
      sha = tree.sha;
      const files = tree.files.filter((f) => indexable(f.path));
      const indexed = new Map(
        (
          await db.query<{ path: string; blob: string }[]>(
            'SELECT DISTINCT path,blob FROM knowledge_chunks WHERE project=$1 AND path IS NOT NULL',
            [id],
          )
        ).map((row) => [row.path, row.blob]),
      );
      await db.transaction(async (manager) => {
        await check(manager, true);
        await manager.query(
          'UPDATE knowledge_sync SET sha=null,done=0,total=$2 WHERE project=$1',
          [id, files.length],
        );
        await manager.query(
          'DELETE FROM knowledge_chunks WHERE project=$1 AND path IS NOT NULL AND NOT(path=ANY($2::text[]))',
          [id, files.map((file) => file.path)],
        );
      });
      for (const [i, file] of files.entries()) {
        if (indexed.get(file.path) !== file.id) {
          await check(db.manager, true);
          const raw = await scm.getFile(external, file.path, sha);
          if (raw === null) throw new Error('Missing file');
          const chunks = chunkFile(file.path, raw);
          const vectors: number[][] = [];
          for (let j = 0; j < chunks.length; j += 16) {
            await check(db.manager, true);
            vectors.push(
              ...(await embed(
                chunks
                  .slice(j, j + 16)
                  .map((c) => file.path + '\n' + c.content),
              )),
            );
          }
          await db.transaction(async (manager) => {
            await check(manager, true);
            await manager.query(
              'DELETE FROM knowledge_chunks WHERE project=$1 AND path=$2',
              [id, file.path],
            );
            for (const [n, c] of chunks.entries())
              await manager.query(
                `INSERT INTO knowledge_chunks(project,path,blob,sha,first_line,last_line,content,hash,embedding)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
                [
                  id,
                  file.path,
                  file.id,
                  sha,
                  c.first,
                  c.last,
                  c.content,
                  digest(c.content),
                  vectors[n],
                ],
              );
          });
        }
        if (i % 10 === 0)
          await db.query(
            'UPDATE knowledge_sync SET done=$2 WHERE generation=$1',
            [generation, i + 1],
          );
      }
    }
    await db.query(
      'UPDATE knowledge_sync SET synced=now(),done=total,sha=$2 WHERE generation=$1',
      [generation, sha],
    );
  } catch {
    await db.query(
      "UPDATE knowledge_sync SET error='Sync failed. Check GitLab access, tree size and embedding service.' WHERE generation=$1",
      [generation],
    );
  }
};
