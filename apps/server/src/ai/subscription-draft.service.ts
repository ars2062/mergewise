import type {
  AiProviderKind,
  SubscriptionDraftDto,
  SubscriptionDraftStartDto,
} from '@mergewise/shared';
import { type DataSource, type EntityManager, LessThan } from 'typeorm';

import { SubscriptionLogin } from '../db/entities/subscription-login.entity.js';
import {
  authorizeSubscriptionAttempt,
  createSubscriptionAttempt,
  describeSubscriptionAttempt,
  parseSubscriptionResponse,
  SubscriptionAuthError,
  validateSubscriptionAttempt,
} from './subscription-auth.service.js';

const DRAFT_TTL = 30 * 60_000;

const draftDto = (draft: SubscriptionLogin): SubscriptionDraftDto => ({
  id: draft.id,
  kind: draft.kind,
  accountLabel: draft.accountLabel,
  expiresAt: draft.expiresAt.toISOString(),
});

const findDraft = async (
  manager: EntityManager,
  id: string,
  userId: string,
) => {
  const draft = await manager
    .getRepository(SubscriptionLogin)
    .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
  if (
    !draft ||
    draft.userId !== userId ||
    draft.expiresAt.getTime() <= Date.now()
  )
    throw new SubscriptionAuthError(
      'This sign-in has expired or is no longer available. Sign in again.',
    );
  return draft;
};

export const startSubscriptionDraft = async (
  dataSource: DataSource,
  kind: 'openai-subscription' | 'anthropic-subscription',
  userId: string,
): Promise<SubscriptionDraftStartDto> => {
  const repo = dataSource.getRepository(SubscriptionLogin);
  await repo.delete({ expiresAt: LessThan(new Date()) });
  const pending = createSubscriptionAttempt(kind, userId);
  const draft = await repo.save(
    repo.create({
      userId,
      kind,
      expiresAt: new Date(Date.now() + DRAFT_TTL),
      subscriptionPending: JSON.stringify(pending),
    }),
  );
  return { ...describeSubscriptionAttempt(pending), draftId: draft.id };
};

export const completeSubscriptionDraft = async (
  dataSource: DataSource,
  id: string,
  userId: string,
  attemptId: string,
  response: string,
) => {
  let failure: unknown;
  let result!: SubscriptionDraftDto;
  await dataSource.transaction(async (manager) => {
    const draft = await findDraft(manager, id, userId);
    const pending = validateSubscriptionAttempt(draft, attemptId, userId);
    const code = parseSubscriptionResponse(response, pending);
    draft.subscriptionPending = null;
    try {
      Object.assign(draft, await authorizeSubscriptionAttempt(pending, code));
    } catch (error) {
      failure = error;
    }
    await manager.getRepository(SubscriptionLogin).save(draft);
    result = draftDto(draft);
  });
  if (failure) throw failure;
  return result;
};

export const discardSubscriptionDraft = async (
  dataSource: DataSource,
  id: string,
  userId: string,
) => {
  await dataSource.getRepository(SubscriptionLogin).delete({ id, userId });
};

/** Consumed in the gateway-save transaction; validation or name conflicts leave it reusable. */
export const consumeSubscriptionDraft = async (
  manager: EntityManager,
  id: string,
  userId: string,
  kind: AiProviderKind,
) => {
  const draft = await findDraft(manager, id, userId);
  if (
    draft.kind !== kind ||
    draft.connectionStatus !== 'connected' ||
    !draft.subscriptionCredentials
  )
    throw new SubscriptionAuthError(
      'Complete OAuth sign-in for this provider before saving.',
    );
  await manager.getRepository(SubscriptionLogin).delete(draft.id);
  return {
    subscriptionCredentials: draft.subscriptionCredentials,
    subscriptionPending: null,
    connectionStatus: 'connected' as const,
    accountLabel: draft.accountLabel,
  };
};
