/**
 * `pnpm db:seed`: creates (or recreates) the demo shop "Al Noor Tailoring".
 * Connects as the database owner (DATABASE_OWNER_URL). Real shops are never seeded.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { DEMO_TENANT_ID, seedDemoShop } from './seed/demo-shop';

async function main() {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL is not set. Copy .env.example to .env.');
  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await seedDemoShop(client);
    console.log(`Demo shop "Al Noor Tailoring" is ready (id ${DEMO_TENANT_ID}).`);
  } finally {
    await client.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
