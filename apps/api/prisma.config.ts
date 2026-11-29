import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx --conditions=@stopover/source src/database/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL ?? 'postgresql://stopover:stopover@127.0.0.1:5432/stopover',
  },
});
