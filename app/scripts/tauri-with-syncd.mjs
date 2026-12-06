/**
 * `build-all.bat` and the desktop updater both run `npm run tauri build`, not a separate desktop script.
 * Stage fuwa-syncd before that build so the NSIS installer contains fuwa-syncd.exe.
 * `npm run tauri android …` and `npm run tauri dev` do not stage it.
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);

if (args[0] === 'build') {
  const staged = spawnSync('npm', ['run', 'build:syncd'], {
    cwd: app,
    stdio: 'inherit',
    shell: true,
  });
  if (staged.status !== 0) process.exit(staged.status ?? 1);
}

const bin = join(app, 'node_modules', '.bin', process.platform === 'win32' ? 'tauri.cmd' : 'tauri');
const run = spawnSync(bin, args, {
  cwd: app,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(run.status ?? 1);
