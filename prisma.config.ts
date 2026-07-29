import { config as loadEnv } from 'dotenv';
import { defineConfig } from 'prisma/config';

// Prisma's env() does not auto-load `.env` — load it first.
loadEnv({ path: '.env' });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    // EAS mobile builds run `prisma generate` without a database connection.
    // Generate only needs a syntactically valid URL; database commands still
    // require the real DATABASE_URL to be configured.
    url:
      process.env.DATABASE_URL ||
      'postgresql://prisma:prisma@127.0.0.1:5432/aturcuan_unconfigured',
  },
});
