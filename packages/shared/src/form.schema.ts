import { z } from 'zod';

const blankToNull = (value: unknown) =>
  value === undefined || (typeof value === 'string' && value.trim() === '')
    ? null
    : value;

/** Optional text field where a missing or empty input means "no value" (`null`). */
export const nullableTextSchema = z.preprocess(
  blankToNull,
  z.string().trim().max(500).nullable(),
);

/** Optional URL field where a missing or empty input means "no value" (`null`). */
export const nullableUrlSchema = z.preprocess(blankToNull, z.url().nullable());

export const nameSchema = z.string().trim().min(1).max(100);
