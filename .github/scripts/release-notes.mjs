#!/usr/bin/env node
/** Extract one CHANGELOG section, matching fuwa-dev tools/shared/release-notes.ps1 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const version = process.argv[2];
const out = process.argv[3];
const root = process.argv[4] || '.';

if (!version || !out) {
  console.error('usage: release-notes.mjs VERSION OUTFILE [ROOT]');
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(join(root, 'fuwa-app.json'), 'utf8'));
const slug = manifest.slug;
const text = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
const esc = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const head = new RegExp(`^## \\[?${esc}\\b[^\\n]*\\n`, 'm');
const h = head.exec(text);
if (!h) {
  console.error(`::error::CHANGELOG.md has no section for version ${version}.`);
  process.exit(1);
}
const rest = text.slice(h.index + h[0].length);
const next = rest.search(/^## /m);
const body = (next === -1 ? rest : rest.slice(0, next)).trim();
if (!body) {
  console.error(`::error::CHANGELOG.md has no section for version ${version}.`);
  process.exit(1);
}

const notes =
  `${body}\n\n` +
  '### Downloads\n' +
  `- **Android:** \`${slug}-${version}.apk\`\n` +
  `- **Windows:** \`${slug}-${version}-setup.exe\` (Windows may say "unknown publisher": More info, then Run anyway)\n` +
  '- `SHA256SUMS.txt` to check the files\n' +
  '- `SHA256SUMS.txt.minisig` the signature of that checksum file\n';

writeFileSync(out, notes, 'utf8');