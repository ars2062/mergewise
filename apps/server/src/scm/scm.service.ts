import {
  REQUIRED_GITLAB_SCOPES,
  type ScmConnectionTestResultDto,
} from '@mergewise/shared';

import type { ScmConnection } from '../db/entities/scm-connection.entity.js';
import { GitlabScm } from './gitlab/gitlab-scm.service.js';
import type { ScmProvider } from './scm.type.js';

/**
 * Builds the provider for a stored connection.
 */
export const createScmProvider = (
  connection: Pick<ScmConnection, 'kind' | 'baseUrl' | 'token'>,
): ScmProvider => {
  switch (connection.kind) {
    case 'gitlab':
      return new GitlabScm(connection.baseUrl, connection.token);
  }
};

/**
 * Checks who the token belongs to and that it has the required scopes.
 * @returns The result plus the bot user id when the token works.
 */
export const checkScmConnection = async (
  provider: ScmProvider,
): Promise<ScmConnectionTestResultDto & { userId?: string }> => {
  try {
    const [user, scopes] = await Promise.all([
      provider.getCurrentUser(),
      provider.getTokenScopes(),
    ]);
    const missingScopes = REQUIRED_GITLAB_SCOPES.filter(
      (scope) => !scopes.includes(scope),
    );
    return {
      ok: missingScopes.length === 0,
      userId: user.id,
      username: user.username,
      scopes,
      missingScopes,
      ...(missingScopes.length > 0 && {
        error: `The token is missing these scopes: ${missingScopes.join(', ')}`,
      }),
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
};
