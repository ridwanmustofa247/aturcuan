import { defineConfig } from 'prisma/config';

/**
 * Prefer DATABASE_URL from the environment (.env / hosting).
 * Fallback keeps `prisma generate` working before Neon credentials are set.
 */
const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://user:password@localhost:5432/aturcuan?schema=public';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: databaseUrl,
  },
});
