import 'dotenv/config';
import { afterAll } from 'vitest';
import { stopJobQueue } from '@/server/queue';

for (const name of ['DATABASE_URL', 'DATABASE_OWNER_URL']) {
  if (!process.env[name]) {
    throw new Error(`${name} is not set. Database tests need a running database: see CLAUDE.md (docker compose up -d db).`);
  }
}

// Messages go through the queue to the development outbox; a test of a shop that sends them itself sets "hand".
process.env.SMS_DRIVER = 'dev';
// E-invoicing is off, whatever .env says: its own test starts a stand-in for ZATCA.
for (const name of ['ZATCA_ENV', 'EINV_KEY_SECRET', 'ZATCA_URL']) delete process.env[name];

// Services that queue a message start the app's queue client: stop it, so the test file can end.
afterAll(async () => {
  await stopJobQueue();
});
