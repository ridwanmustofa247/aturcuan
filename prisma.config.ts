import { defineConfig, env } from 'prisma/config';

/**
 * Prisma CLI loads `.env` via `env("DATABASE_URL")`.
 * Do NOT fall back to localhost — that hides missing DATABASE_URL on VPS.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: env('DATABASE_URL'),
  },
});
