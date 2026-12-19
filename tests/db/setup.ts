import 'dotenv/config';

for (const name of ['DATABASE_URL', 'DATABASE_OWNER_URL']) {
  if (!process.env[name]) {
    throw new Error(`${name} is not set. Database tests need a running database: see CLAUDE.md (docker compose up -d db).`);
  }
}
