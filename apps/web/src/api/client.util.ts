export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
};

/**
 * Calls the mergewise API with the session cookie and the CSRF header.
 * @throws {ApiError} When the response status is not 2xx.
 */
export const api = async <T>(path: string, options: RequestOptions = {}) => {
  const { method = 'GET', body } = options;
  const response = await fetch(`/api${path}`, {
    method,
    signal: options.signal,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'mergewise',
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      data?.message ?? `Request failed (${response.status})`,
    );
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
};
