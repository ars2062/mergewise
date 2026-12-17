import type { PgBoss } from 'pg-boss';

import { configured } from '../knowledge/embedding.service.js';
import { syncKnowledge } from '../knowledge/sync.service.js';
import type { JobDeps } from './job-run.util.js';

export const registerKnowledgeWorker = async (
  boss: PgBoss,
  deps: Pick<JobDeps, 'dataSource'>,
) => {
  if (configured()) {
    await boss.createQueue('knowledge', {
      policy: 'exclusive',
      expireInSeconds: 7200,
    });
    await boss.schedule('knowledge', '*/5 * * * *');
    await boss.work('knowledge', async (jobs) => {
      for (const job of jobs) {
        const id = (job.data as { id?: string } | null)?.id;
        if (id) await syncKnowledge(deps.dataSource, id);
        else
          for (const row of await deps.dataSource.query<{ id: string }[]>(
            `SELECT id FROM projects WHERE "isEnabled" AND config @> '{"memoryEnabled":true,"semanticEnabled":true}'::jsonb`,
          ))
            await boss.send(
              'knowledge',
              { id: row.id },
              { singletonKey: row.id },
            );
      }
    });
  }
};
