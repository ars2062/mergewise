import { z } from 'zod';

export const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
    .default('info'),
  DATABASE_URL: z.url(),
  /** Base URL GitLab reaches this server on, used for webhooks. Defaults to the request's origin. */
  PUBLIC_URL: z.url().optional(),
  TRUST_PROXY: z.stringbool().default(false),
  SECRET_KEY: z
    .base64({ message: 'SECRET_KEY must be base64 (openssl rand -base64 32)' })
    .transform((value) => Buffer.from(value, 'base64'))
    .refine((key) => key.length === 32, 'SECRET_KEY must decode to 32 bytes'),
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
