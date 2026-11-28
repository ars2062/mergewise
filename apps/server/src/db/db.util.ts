const UNIQUE_VIOLATION = '23505';

/**
 * Checks whether a database error is a Postgres unique-constraint violation.
 */
export const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === UNIQUE_VIOLATION;
