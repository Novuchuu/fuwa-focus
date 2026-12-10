#!/usr/bin/env node
/** Refuse release when app version fields disagree. Prints the version on success. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] || '.';

const pkg = JSON.parse(readFileSync(join(root, 'app/package.json'), 'utf8')).version;
const cargo = readFileSync(join(root, 'app/src-tauri/Cargo.toml'), 'utf8').match(
  /^version\s*=\s*"([^"]+)"/m,
)?.[1];
const tauri = JSON.parse(readFileSync(join(root, 'app/src-tauri/tauri.conf.json'), 'utf8')).version;

if (!pkg || !cargo || !tauri) {
  console.error('::error::Could not read version from package.json, Cargo.toml, or tauri.conf.json.');
  process.exit(1);
}
if (pkg !== cargo || pkg !== tauri) {
  console.error(
    `::error::Version mismatch: package.json=${pkg}, Cargo.toml=${cargo}, tauri.conf.json=${tauri}`,
  );
  process.exit(1);
}
console.log(pkg);