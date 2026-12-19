/**
 * `pnpm db:seed`: creates (or recreates) the demo shop "Al Noor Tailoring", and removes the
 * files the shop it replaced had stored. Connects as the database owner (DATABASE_OWNER_URL).
 * Real shops are never seeded.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { normalizeSaudiMobile } from '../src/domain/phone';
import { PrismaClient } from '../src/generated/prisma/client';
import { DEMO_TENANT_ID, seedDemoShop } from './seed/demo-shop';

async function main() {
  const url = process.env.DATABASE_OWNER_URL;
  if (!url) throw new Error('DATABASE_OWNER_URL is not set. Copy .env.example to .env.');
  const ownerInput = process.env.DEMO_OWNER_MOBILE?.trim();
  const ownerMobile = ownerInput ? normalizeSaudiMobile(ownerInput) : undefined;
  if (ownerInput && !ownerMobile) throw new Error(`DEMO_OWNER_MOBILE is not a Saudi mobile number: ${ownerInput}`);

  const client = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await seedDemoShop(client, { ownerMobile: ownerMobile ?? undefined });
    console.log(`Demo shop "Al Noor Tailoring" is ready (id ${DEMO_TENANT_ID}).`);
    if (ownerMobile) console.log(`Its owner signs in with ${ownerMobile}.`);
  } finally {
    await client.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
