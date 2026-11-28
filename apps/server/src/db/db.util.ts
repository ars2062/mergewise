const hasCode = (error: unknown, code: string) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  error.code === code;

/**
 * Checks whether a database error is a Postgres unique-constraint violation.
 */
export const isUniqueViolation = (error: unknown) => hasCode(error, '23505');

/**
 * Checks whether a database error is a Postgres foreign-key violation (a row is still referenced).
 */
export const isForeignKeyViolation = (error: unknown) =>
  hasCode(error, '23503');
