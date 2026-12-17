import { projectConfigSchema } from '@mergewise/shared';
import type { DataSource } from 'typeorm';

import { Project } from '../db/entities/project.entity.js';
import { ProjectMemory } from '../db/entities/project-memory.entity.js';
import { searchMemory } from '../memory/index.js';
import { embed, hasVector, modelKey } from './embedding.service.js';

type Hit = {
  id: string;
  memory: string | null;
  revision: number | null;
  path: string | null;
  first_line: number;
  last_line: number;
  sha: string;
  hash: string;
};
export const fuse = (lists: string[][]) => {
  const score = new Map<string, number>();
  for (const list of lists)
    for (const [i, id] of list.entries())
      score.set(id, (score.get(id) ?? 0) + 1 / (61 + i));
  return [...score.keys()].sort((a, b) => score.get(b)! - score.get(a)!);
};

export const searchKnowledge = async (
  options: {
    dataSource: DataSource;
    projectId: string;
    query: string;
    paths: string[];
  },
  includeCode = false,
) => {
  const { dataSource: db, projectId, query, paths } = options;
  const project = await db.getRepository(Project).findOneBy({ id: projectId });
  const config = projectConfigSchema.parse(project?.config ?? {});
  if (!project || !config.memoryEnabled) return [];
  const lexical = await searchMemory(options);
  const fallback = () => lexical.map((memory) => ({ memory, chunk: null }));
  if (!config.semanticEnabled || !(await hasVector(db))) return fallback();
  const code = includeCode && config.indexCode;
  const params = [projectId, modelKey(), code];
  const base = `SELECT c.id,c.memory,c.revision,c.path,c.first_line,c.last_line,c.sha,c.hash FROM knowledge_chunks c JOIN knowledge_sync s ON s.project=c.project
 LEFT JOIN project_memories m ON m.id=c.memory AND m."projectId"=c.project
 WHERE c.project=$1 AND s.model=$2 AND ((m.status='active' AND m.revision=c.revision) OR ($3 AND c.path IS NOT NULL))`;
  let vector: number[] | undefined;
  try {
    [vector] = await embed([query]);
  } catch {
    // Provider failures leave keyword and path retrieval available.
  }
  let semantic: Hit[] = [];
  if (vector)
    semantic = await db.query<Hit[]>(
      base +
        ` AND cardinality(c.embedding)=$4 ORDER BY c.embedding::vector <=> $5::vector,c.id LIMIT 30`,
      [...params, vector.length, JSON.stringify(vector)],
    );

  const text = code
    ? await db.query<Hit[]>(
        base +
          ` AND c.path IS NOT NULL AND
 to_tsvector('simple',c.content) @@ plainto_tsquery('simple',$4)
 ORDER BY ts_rank(to_tsvector('simple',c.content),plainto_tsquery('simple',$4)) DESC,c.id LIMIT 20`,
        [...params, query],
      )
    : [];
  const exact = paths.length
    ? await db.query<Hit[]>(
        base +
          ` AND (c.path=ANY($4::text[]) OR m.paths ?| $4::text[]) ORDER BY c.id LIMIT 20`,
        [...params, paths],
      )
    : [];
  const key = (hit: Hit) => hit.memory ?? hit.id;
  const hits = new Map(
    [...semantic, ...text, ...exact].map((h) => [key(h), h]),
  );
  const ids = fuse([
    lexical.map((m) => m.id),
    text.map(key),
    exact.map(key),
    semantic.map(key),
  ]).slice(0, 10);
  const current = await db.getRepository(Project).findOneBy({ id: projectId });
  if (
    !current?.config.memoryEnabled ||
    !current.config.semanticEnabled ||
    (code && !current.config.indexCode)
  )
    return [];
  const memories = await db
    .getRepository(ProjectMemory)
    .createQueryBuilder('m')
    .where('m.projectId=:projectId AND m.status=:status AND m.id=ANY(:ids)', {
      projectId,
      status: 'active',
      ids,
    })
    .getMany();
  return ids.map((id) => ({
    memory: memories.find((m) => m.id === id),
    chunk: hits.get(id),
  }));
};
