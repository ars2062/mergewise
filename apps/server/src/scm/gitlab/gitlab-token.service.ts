import {
  REQUIRED_GITLAB_SCOPES,
  type ScmConnectionTestResultDto,
} from '@mergewise/shared';

const TIMEOUT_MS = 15_000;

type GitlabUser = { id: number; username: string };
type GitlabTokenSelf = { scopes: string[] };

const getJson = async <T>(baseUrl: string, path: string, token: string) => {
  const url = new URL(
    `api/v4/${path}`,
    baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`,
  );
  const response = await fetch(url, {
    headers: { 'PRIVATE-TOKEN': token },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`GitLab answered ${response.status} for /api/v4/${path}`);
  }
  return (await response.json()) as T;
};

/**
 * Checks a GitLab token: who it belongs to and whether it has {@link REQUIRED_GITLAB_SCOPES}.
 * @returns The result plus the bot user id when the token works.
 */
export const checkGitlabToken = async (
  baseUrl: string,
  token: string,
): Promise<ScmConnectionTestResultDto & { userId?: number }> => {
  try {
    const [user, self] = await Promise.all([
      getJson<GitlabUser>(baseUrl, 'user', token),
      getJson<GitlabTokenSelf>(baseUrl, 'personal_access_tokens/self', token),
    ]);
    const missingScopes = REQUIRED_GITLAB_SCOPES.filter(
      (scope) => !self.scopes.includes(scope),
    );
    return {
      ok: missingScopes.length === 0,
      userId: user.id,
      username: user.username,
      scopes: self.scopes,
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
