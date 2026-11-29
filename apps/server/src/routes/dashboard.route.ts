import {
  type DashboardDto,
  dashboardQuerySchema,
  REVIEW_TAG_NAMES,
  type ReviewTag,
} from '@mergewise/shared';
import type { FastifyInstance } from 'fastify';
import { type DataSource, In } from 'typeorm';

import { requireRole } from '../auth/index.js';
import { Project } from '../db/entities/project.entity.js';
import { Review } from '../db/entities/review.entity.js';
import { ReviewComment } from '../db/entities/review-comment.entity.js';
import { noteUrl } from './reviews.route.js';

export type DashboardRouteOptions = {
  dataSource: DataSource;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight UTC of the day `days - 1` days ago, so the window holds `days` whole days. */
const windowStart = (days: number, now = new Date()) => {
  const today = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return new Date(today - (days - 1) * DAY_MS);
};

const toNumber = (value: string | number | null) =>
  value === null ? null : Number(value);

/**
 * Registers `GET /api/dashboard`: review volume, findings by tag, thread outcomes, cost per
 * project and threads waiting for a person, over the last `days` days (UTC).
 */
export const dashboardRoute = async (
  app: FastifyInstance,
  options: DashboardRouteOptions,
) => {
  const { dataSource } = options;

  app.get(
    '/api/dashboard',
    { preHandler: requireRole('viewer') },
    async (request): Promise<DashboardDto> => {
      const { days, projectId } = dashboardQuerySchema.parse(request.query);
      const since = windowStart(days);
      const params = projectId ? [since, projectId] : [since];
      const projectFilter = projectId ? 'AND r."projectId" = $2' : '';
      const commentProjectFilter = projectId ? 'AND c."projectId" = $2' : '';

      const [perDay, tags, outcomes, perProject, waiting] = await Promise.all([
        dataSource.query<{ day: string; reviews: string; failed: string }[]>(
          `SELECT to_char(r."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day,
                  COUNT(*) AS reviews,
                  COUNT(*) FILTER (WHERE r.status = 'failed') AS failed
             FROM reviews r
            WHERE r."jobType" = 'review' AND r."createdAt" >= $1 ${projectFilter}
            GROUP BY 1`,
          params,
        ),
        dataSource.query<{ tag: ReviewTag; count: string }[]>(
          `SELECT f.tag, COUNT(*) AS count
             FROM findings f JOIN reviews r ON r.id = f."reviewId"
            WHERE f.state = 'posted' AND r."createdAt" >= $1 ${projectFilter}
            GROUP BY f.tag`,
          params,
        ),
        dataSource.query<{ outcome: string | null; count: string }[]>(
          `SELECT c."threadOutcome" AS outcome, COUNT(*) AS count
             FROM review_comments c
            WHERE c.kind = 'finding' AND c."discussionId" IS NOT NULL
              AND c."createdAt" >= $1 ${commentProjectFilter}
            GROUP BY 1`,
          params,
        ),
        dataSource.query<
          {
            projectId: string;
            reviews: string;
            tokens: string;
            cost: string | null;
          }[]
        >(
          `SELECT r."projectId", COUNT(*) AS reviews,
                  SUM(r."inputTokens" + r."outputTokens") AS tokens,
                  SUM(r."costUsd") AS cost
             FROM reviews r
            WHERE r."createdAt" >= $1 ${projectFilter}
            GROUP BY r."projectId"`,
          params,
        ),
        dataSource.getRepository(ReviewComment).find({
          where: {
            needsHuman: true,
            ...(projectId && { projectId }),
          },
          relations: { project: true },
          order: { createdAt: 'DESC' },
          take: 50,
        }),
      ]);

      const reviewsByDay = new Map(perDay.map((row) => [row.day, row]));
      const reviewsPerDay = Array.from({ length: days }, (_, index) => {
        const date = new Date(since.getTime() + index * DAY_MS)
          .toISOString()
          .slice(0, 10);
        return { date, reviews: Number(reviewsByDay.get(date)?.reviews ?? 0) };
      });

      const outcomeCounts = {
        accepted: 0,
        dismissed: 0,
        fixed: 0,
        held: 0,
        open: 0,
      };
      for (const row of outcomes) {
        const key = (row.outcome ?? 'open') as keyof typeof outcomeCounts;
        outcomeCounts[key] += Number(row.count);
      }
      const resolved =
        outcomeCounts.accepted + outcomeCounts.dismissed + outcomeCounts.fixed;
      const concluded = resolved + outcomeCounts.held;

      const projects = await dataSource.getRepository(Project).findBy({
        id: In([
          ...perProject.map((row) => row.projectId),
          ...waiting.map((comment) => comment.projectId),
        ]),
      });
      const projectRef = (id: string) => {
        const project = projects.find((p) => p.id === id);
        return {
          id,
          pathWithNamespace: project?.pathWithNamespace ?? 'deleted project',
        };
      };
      const latestReviews = waiting.length
        ? await dataSource.getRepository(Review).find({
            where: {
              projectId: In(waiting.map((c) => c.projectId)),
              mrIid: In(waiting.map((c) => c.mrIid)),
            },
            order: { createdAt: 'DESC' },
          })
        : [];

      const costs = perProject.map((row) => toNumber(row.cost));
      return {
        days,
        totals: {
          reviews: perDay.reduce((sum, row) => sum + Number(row.reviews), 0),
          failedReviews: perDay.reduce(
            (sum, row) => sum + Number(row.failed),
            0,
          ),
          findingsPosted: tags.reduce((sum, row) => sum + Number(row.count), 0),
          costUsd: costs.some((cost) => cost !== null)
            ? costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0)
            : null,
        },
        reviewsPerDay,
        findingsByTag: REVIEW_TAG_NAMES.map((tag) => ({
          tag,
          count: Number(tags.find((row) => row.tag === tag)?.count ?? 0),
        })),
        outcomes: outcomeCounts,
        resolutionRate: concluded ? resolved / concluded : null,
        costByProject: perProject
          .map((row) => ({
            project: projectRef(row.projectId),
            reviews: Number(row.reviews),
            tokens: Number(row.tokens),
            costUsd: toNumber(row.cost),
          }))
          .sort(
            (a, b) =>
              (b.costUsd ?? 0) - (a.costUsd ?? 0) || b.tokens - a.tokens,
          ),
        threadsNeedingHuman: waiting.map((comment) => {
          const review = latestReviews.find(
            (r) =>
              r.projectId === comment.projectId && r.mrIid === comment.mrIid,
          );
          return {
            id: comment.id,
            project: projectRef(comment.projectId),
            mrIid: comment.mrIid,
            mrTitle: review?.mrTitle ?? `!${comment.mrIid}`,
            tag: comment.tag,
            url: review ? noteUrl(review.mrWebUrl, comment.noteId) : null,
          };
        }),
      };
    },
  );
};
