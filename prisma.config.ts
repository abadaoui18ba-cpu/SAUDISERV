import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Migrations run as the database owner. The app itself connects as the restricted role in DATABASE_URL.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_OWNER_URL ?? '',
  },
});
