# Fuwa Focus

Keep user data local. Do not add telemetry, accounts or cloud backends. Keep sync between paired devices. Use sibling `../fuwa-core` for storage, sync and shared UI.

## Development

- Run `npm ci` in `../fuwa-core/` and then in `app/`. Private core checkouts in CI need `FUWA_CORE_TOKEN`.
- From `app/`, run `npm run dev` on port 1420 or `npm run tauri dev` for desktop. Run `npm run verify` before a PR.
- Run `npm run build:syncd` in `app/` before native checks or bundling. Run `cargo +stable check` in `app/src-tauri/`. Keep `default-run = "fuwa-focus"` so Tauri launches the app.
- For Linux packaging, check the pinned core revision in `flake.lock` and run `nix flake check` from the repo root.

## Implementation

- Use shared theme tokens, component-specific classes and styled text. Check new screens at 412px.
- Preserve Android JNI entry points through R8 minification.
- Route UI persistence through `store.svelte.ts`. Habit colour IDs in `colors.ts` are saved on disk. Keep them stable.
- Preserve `app.fuwafocus`. Task links use `fuwa-focus://start?task=…` and pairing uses `fuwafocus://pair`. Revalidate links and shared files in Rust or import code.
- Use a temporary data directory for verification. Reuse an existing dev server on port 1420.
- Keep the prepare, build and copy steps in the sync helper staging flow for both Windows and Android. Include generated Tauri ProGuard rules in release builds.

## Releases

From the repo root, `python3 tools/bump-version.py X.Y.Z` delegates to sibling `../fuwa-dev`. Update the matching `CHANGELOG.md` section. See [RELEASING.md](RELEASING.md) for release signing and updater metadata. Include the changelog footer link and add major highlights to `app/src/lib/whatsNew.ts`.

For local releases, `make-release.bat` runs on the signing PC from clean, published main branches. Verify the minisign signature on `SHA256SUMS.txt` and reject test-signed APKs. Never log or commit signing secrets, private keys, keystores or passwords. Never generate release keys or keystores.
