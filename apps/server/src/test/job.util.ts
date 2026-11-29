import type { ProjectConfig } from '@mergewise/shared';

import { dataSource } from '../db/data-source.js';
import { AiProvider } from '../db/entities/ai-provider.entity.js';
import { Project } from '../db/entities/project.entity.js';
import { ScmConnection } from '../db/entities/scm-connection.entity.js';

/**
 * Creates the rows a job needs: a tested GitLab connection (bot `review-bot`, id 99), a mock AI
 * provider and project 3 on it.
 */
export const createJobFixtures = async (
  options: {
    deliveryMode?: Project['deliveryMode'];
    config?: Partial<ProjectConfig>;
  } = {},
) => {
  const connection = await dataSource.getRepository(ScmConnection).save({
    name: `GitLab ${Math.random()}`,
    kind: 'gitlab',
    baseUrl: 'https://gitlab.example.com',
    token: 'glpat-x',
    botUserId: '99',
    botUsername: 'review-bot',
  });
  const provider = await dataSource.getRepository(AiProvider).save({
    name: `Mock ${Math.random()}`,
    kind: 'openai-compatible',
    model: 'mock-model',
    baseUrl: 'http://mock/v1',
    apiKey: null,
    region: null,
  });
  return dataSource.getRepository(Project).save({
    scmConnectionId: connection.id,
    aiProviderId: provider.id,
    externalId: '3',
    pathWithNamespace: 'group/app',
    webUrl: 'https://gitlab.example.com/group/app',
    webhookSecretHash: 'x',
    deliveryMode: options.deliveryMode ?? 'draft',
    config: options.config ?? {},
  });
};
