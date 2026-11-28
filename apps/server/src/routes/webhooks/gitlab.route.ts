import { projectConfigSchema } from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';
import { z } from 'zod';

import { Project } from '../../db/entities/project.entity.js';
import { enqueueJobs, type JobQueue } from '../../queue/boss.js';
import { decideGitlabJobs } from '../../webhooks/gitlab-event.util.js';
import { matchesWebhookSecret } from '../../webhooks/webhook-secret.util.js';

export type GitlabWebhookRouteOptions = {
  dataSource: DataSource;
  queue: JobQueue;
};

const paramsSchema = z.object({ projectId: z.uuid() });

const BODY_LIMIT = 10 * 1024 * 1024;

/**
 * Registers `POST /webhooks/gitlab/:projectId`: checks `X-Gitlab-Token`, enqueues the jobs the
 * event triggers and answers 202 without waiting for them.
 */
export const gitlabWebhookRoute = async (
  app: FastifyInstance,
  options: GitlabWebhookRouteOptions,
) => {
  const { dataSource, queue } = options;
  const projects = dataSource.getRepository(Project);

  app.post(
    '/webhooks/gitlab/:projectId',
    { bodyLimit: BODY_LIMIT },
    async (request, reply) => {
      const params = paramsSchema.safeParse(request.params);
      const project =
        params.success &&
        (await projects.findOne({
          where: { id: params.data.projectId },
          relations: { scmConnection: true },
        }));
      if (!project) return reply.code(404).send({ message: 'Unknown project' });
      if (
        !matchesWebhookSecret(
          request.headers['x-gitlab-token'],
          project.webhookSecretHash,
        )
      ) {
        return reply.code(401).send({ message: 'Invalid webhook token' });
      }
      if (!project.isEnabled) return reply.code(202).send({ queued: [] });

      const jobs = decideGitlabJobs(
        request.headers['x-gitlab-event'] as string | undefined,
        request.body,
        {
          projectId: project.id,
          botUserId: project.scmConnection.botUserId,
          config: projectConfigSchema.parse(project.config),
        },
      );
      await enqueueJobs(queue, jobs);
      request.log.info(
        { projectId: project.id, jobs: jobs.map((job) => job.name) },
        'webhook handled',
      );
      return reply.code(202).send({ queued: jobs.map((job) => job.name) });
    },
  );
};
