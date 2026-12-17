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
  EMBEDDING_URL: z
    .union([z.literal(''), z.url({ protocol: /^https?$/ })])
    .optional(),
  EMBEDDING_MODEL: z.string().optional(),
  EMBEDDING_API_KEY: z.string().optional(),
  /** Base URL GitLab reaches this server on, used for webhooks. Defaults to the request's origin. */
  PUBLIC_URL: z.url().optional(),
  /** Lets admins install code plugins (npm packages that run inside the server). Off by default. */
  ALLOW_CODE_PLUGINS: z.stringbool().default(false),
  /** Where code plugins are installed. Keep it on a persistent volume. */
  PLUGINS_DIR: z.string().default('./data/plugins'),
  TRUST_PROXY: z.stringbool().default(false),
  SECRET_KEY: z
    .base64({ message: 'SECRET_KEY must be base64 (openssl rand -base64 32)' })
    .transform((value) => Buffer.from(value, 'base64'))
    .refine((key) => key.length === 32, 'SECRET_KEY must decode to 32 bytes'),
});

export type Env = z.infer<typeof envSchema>;

export const env = envSchema.parse(process.env);
