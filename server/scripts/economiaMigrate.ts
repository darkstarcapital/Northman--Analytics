/**
 * NorthMan Economia — Safe One-Time Database Migration CLI
 *
 * Uses Node's native SQLite Backup API to migrate server/data/northman-economia.sqlite
 * to ECONOMIA_DB_PATH (defaulting to /data/economia.sqlite on Railway when mounted).
 * Never deletes, modifies, or overwrites the source or a non-empty destination database.
 *
 * Run: npx tsx server/scripts/economiaMigrate.ts
 */
import { runEconomiaDatabaseMigration } from '../services/economia/economiaMigration.ts';

async function main() {
  const result = await runEconomiaDatabaseMigration();
  console.log(JSON.stringify(result, null, 2));
  if (result.status === 'failed' || result.status === 'insufficient_space') {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[Economia Migration] Fatal error:', (err as Error).message);
  process.exit(1);
});
