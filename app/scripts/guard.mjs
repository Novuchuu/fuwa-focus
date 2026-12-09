/**
 * Release guards shared with other Fuwa apps. Run from app/ via `npm run guard`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const jni = join(here, '../../../fuwa-core/scripts/background-sync-jni.mjs');
if (!existsSync(jni)) {
  console.error(`missing ${jni} — check out fuwa-core next to this repo`);
  process.exit(1);
}
const r = spawnSync(process.execPath, [jni], { stdio: 'inherit' });
process.exit(r.status ?? 1);