import type { DataSource, EntityManager } from 'typeorm';

import { AuditLog } from '../db/entities/audit-log.entity.js';

/**
 * Records a sensitive change in the audit log.
 */
export const recordAudit = (
  dataSource: DataSource | EntityManager,
  entry: {
    actorId: string | null;
    action: string;
    target: string;
    details?: Record<string, unknown>;
  },
) =>
  dataSource.getRepository(AuditLog).save({
    actorId: entry.actorId,
    action: entry.action,
    target: entry.target,
    details: entry.details ?? {},
  });
