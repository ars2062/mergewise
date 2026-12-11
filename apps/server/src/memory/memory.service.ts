import { createHash } from 'node:crypto';

import type {
  MemoryActionBody,
  MemoryContent,
  MemoryDto,
  MemorySource,
} from '@mergewise/shared';
import { projectConfigSchema } from '@mergewise/shared';
import type { DataSource, EntityManager } from 'typeorm';

import { redactSecrets } from '../agent/model-input.util.js';
import { recordAudit } from '../audit/audit.service.js';
import { MemoryRevision } from '../db/entities/memory-revision.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { ProjectMemory } from '../db/entities/project-memory.entity.js';

export class MemoryError extends Error {
  constructor(
    public statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

export const toMemoryDto = (entry: ProjectMemory): MemoryDto => ({
  id: entry.id,
  projectId: entry.projectId,
  title: entry.title,
  explanation: entry.explanation,
  paths: entry.paths,
  status: entry.status,
  revision: entry.revision,
  source: entry.source,
  createdById: entry.createdById,
  approvedById: entry.approvedById,
  verifiedAt: entry.verifiedAt?.toISOString() ?? null,
  createdAt: entry.createdAt.toISOString(),
  updatedAt: entry.updatedAt.toISOString(),
});

export const cleanMemoryContent = (content: MemoryContent): MemoryContent => ({
  title: redactSecrets(content.title),
  explanation: redactSecrets(content.explanation),
  paths: [...new Set(content.paths.map(redactSecrets))],
});

const snapshot = async (
  manager: EntityManager,
  entry: ProjectMemory,
  actorId: string | null,
  action: string,
) => {
  await manager.getRepository(MemoryRevision).insert({
    memoryId: entry.id,
    revision: entry.revision,
    title: entry.title,
    explanation: entry.explanation,
    paths: entry.paths,
    actorId,
  });
  await recordAudit(manager, {
    actorId,
    action: `memory.${action}`,
    target: entry.id,
    details: {
      projectId: entry.projectId,
      revision: entry.revision,
      status: entry.status,
    },
  });
};

export const createMemory = async (options: {
  dataSource: DataSource;
  projectId: string;
  content: MemoryContent;
  actorId: string;
  source?: MemorySource;
}) =>
  options.dataSource.transaction(async (manager) => {
    const entry = await manager.getRepository(ProjectMemory).save({
      projectId: options.projectId,
      ...cleanMemoryContent(options.content),
      status: 'active',
      revision: 1,
      source: options.source ?? null,
      createdById: options.actorId,
      approvedById: options.actorId,
      verifiedAt: new Date(),
    });
    await snapshot(manager, entry, options.actorId, 'create');
    return toMemoryDto(entry);
  });

/** Locks entries before checking revisions, so two approvals or edits cannot overwrite each other. */
export const changeMemory = async (options: {
  dataSource: DataSource;
  projectId: string;
  id: string;
  revision: number;
  actorId: string;
  content?: MemoryContent;
  action?: MemoryActionBody['action'] | 'delete';
}) =>
  options.dataSource.transaction(async (manager) => {
    const repo = manager.getRepository(ProjectMemory);
    const entry = await repo.findOne({
      where: { id: options.id, projectId: options.projectId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!entry) throw new MemoryError(404, 'Memory not found');
    if (entry.revision !== options.revision)
      throw new MemoryError(
        409,
        'This memory changed. Refresh it before saving.',
      );
    if (options.action === 'delete') {
      await recordAudit(manager, {
        actorId: options.actorId,
        action: 'memory.delete',
        target: entry.id,
        details: { projectId: entry.projectId, revision: entry.revision },
      });
      await repo.remove(entry);
      return null;
    }
    if (options.content)
      Object.assign(entry, cleanMemoryContent(options.content));
    if (options.action === 'approve' && entry.status !== 'pending')
      throw new MemoryError(409, 'Only pending memories can be approved');
    if (options.action === 'reject' && entry.status !== 'pending')
      throw new MemoryError(409, 'Only pending memories can be rejected');
    if (options.action === 'confirm' && entry.status !== 'active')
      throw new MemoryError(409, 'Only active memories can be confirmed');
    if (options.action === 'approve') entry.status = 'active';
    if (options.action === 'reject' || options.action === 'archive')
      entry.status = 'archived';
    if (
      entry.status === 'active' &&
      (options.content ||
        options.action === 'approve' ||
        options.action === 'confirm')
    ) {
      entry.verifiedAt = new Date();
      entry.approvedById = options.actorId;
    }
    entry.revision += 1;
    await repo.save(entry);
    await snapshot(
      manager,
      entry,
      options.actorId,
      options.content ? 'edit' : options.action!,
    );
    return toMemoryDto(entry);
  });

/** Search is scoped in SQL; file relevance never broadens the set of readable projects. */
export const searchMemory = async (options: {
  dataSource: DataSource;
  projectId: string;
  query: string;
  paths: string[];
}) => {
  const vector = `to_tsvector('simple', m.title || ' ' || m.explanation)`;
  const query = `plainto_tsquery('simple', :query)`;
  return options.dataSource
    .getRepository(ProjectMemory)
    .createQueryBuilder('m')
    .where('m.projectId = :projectId AND m.status = :status', {
      projectId: options.projectId,
      status: 'active',
    })
    .andWhere(
      `(${vector} @@ ${query} OR m.paths ?| ARRAY[:...paths]::text[])`,
      {
        query: options.query,
        paths: options.paths.length ? options.paths : [''],
      },
    )
    .orderBy(
      `(CASE WHEN m.paths ?| ARRAY[:...paths]::text[] THEN 1 ELSE 0 END)`,
      'DESC',
    )
    .addOrderBy(`ts_rank(${vector}, ${query})`, 'DESC')
    .addOrderBy('m.updatedAt', 'DESC')
    .addOrderBy('m.id', 'ASC')
    .take(10)
    .getMany();
};

/** Proposals become durable only after a successful run. Source identity is provided by the job. */
export const persistMemoryProposals = async (options: {
  dataSource: DataSource;
  manager?: EntityManager;
  projectId: string;
  source: MemorySource;
  proposals: MemoryContent[];
  isDryRun: boolean;
}) => {
  if (options.isDryRun || !options.proposals.length) return;
  const persist = async (manager: EntityManager) => {
    const project = await manager.getRepository(Project).findOne({
      where: { id: options.projectId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!project || !projectConfigSchema.parse(project.config).memoryEnabled)
      return;
    for (const proposed of options.proposals.slice(0, 5)) {
      const content = cleanMemoryContent(proposed);
      const stableSource = {
        mrIid: options.source.mrIid,
        headSha: options.source.headSha,
        discussionId: options.source.discussionId,
        findingId: options.source.findingId,
      };
      const proposalKey = createHash('sha256')
        .update(
          JSON.stringify({
            projectId: options.projectId,
            source: stableSource,
            content: { ...content, paths: [...content.paths].sort() },
          }),
        )
        .digest('hex');
      const inserted = await manager
        .getRepository(ProjectMemory)
        .createQueryBuilder()
        .insert()
        .values({
          projectId: options.projectId,
          ...content,
          status: 'pending',
          revision: 1,
          source: options.source,
          proposalKey,
          createdById: null,
          approvedById: null,
          verifiedAt: null,
        })
        .orIgnore()
        .returning('id')
        .execute();
      const id = inserted.raw[0]?.id as string | undefined;
      if (id) {
        const entry = await manager
          .getRepository(ProjectMemory)
          .findOneByOrFail({ id });
        await snapshot(manager, entry, null, 'propose');
      }
    }
  };
  if (options.manager) await persist(options.manager);
  else await options.dataSource.transaction(persist);
};
