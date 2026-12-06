/**
 * Stage fuwa-syncd for Tauri's externalBin.
 *
 * `tauri-build` checks that `src-tauri/binaries/fuwa-syncd-<triple>` exists while compiling,
 * including `cargo build --bin fuwa-syncd`. `prepare` puts an empty file there so that compile
 * can start. The second run, after the release binary exists, copies the real helper over it.
 *
 * Run from `app/`:
 *   node scripts/stage-syncd.mjs prepare
 *   cargo build --release --bin fuwa-syncd --manifest-path src-tauri/Cargo.toml
 *   node scripts/stage-syncd.mjs
 */
import { execSync } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const host = execSync('rustc -vV', { encoding: 'utf8' }).match(/host: (\S+)/)[1];
const ext = host.includes('windows') ? '.exe' : '';
const targetDir = process.env.CARGO_TARGET_DIR || join('src-tauri', 'target');
const src = join(targetDir, 'release', `fuwa-syncd${ext}`);
const destDir = join('src-tauri', 'binaries');
const dest = join(destDir, `fuwa-syncd-${host}${ext}`);
mkdirSync(destDir, { recursive: true });

if (process.argv[2] === 'prepare') {
  writeFileSync(dest, '');
} else {
  copyFileSync(src, dest);
}
