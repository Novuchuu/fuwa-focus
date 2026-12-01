# Baseline times

Measured on 1 Dec 2026 on this checkout. Wall-clock. A later run on another machine will not match them.

Host: 4 cores. Node `v22.23.4`. `rustc 1.100.1`. `app/` and sibling `fuwa-core` already had `npm ci`. The daily data dir `~/.local/share/app.fuwafocus` was absent before and after.

## npm run verify

`npm run verify` in `app/` is `svelte-check`, then `vitest run` (two configs), then `vite build`. It does not compile Rust. Three runs before the fuwa-core switch, then three after, each side back to back. Load average at the start of the before set was 0.36. At the start of the after set it was 0.60.

| Side | Runs (seconds) | Median | Range |
| --- | --- | --- | --- |
| Before, trunk `b17cbc5` | 21.89, 19.44, 19.58 | 19.58 | 19.44 to 21.89 |
| After, this branch | 20.44, 18.56, 17.73 | 18.56 | 17.73 to 20.44 |

Every run exited 0. svelte-check reported 0 errors. Vitest reported 23 files plus 3 UI files, all passed. The after median is inside the before range, so there is no measurable change. A 25% regression would be a median above 24.5 seconds. The slowest after run was 20.44 seconds.

On the warm after run, vitest took 4.58s and 1.05s, and the two vite builds took 1.11s and 3.56s. The rest is svelte-check and the kit sync. Vitest spent about 77% of its longer run in the jsdom environment. The Rust switch is outside this command. An unreported profile of the sync test is in the next section. It is a different number.

## fuwa-core cargo test

`cargo +stable test` in sibling `fuwa-core/rust`, one warm-enough run after the test binary already existed from the first compile. Exit 0. 22 tests passed in 3.17s of test time. That includes `same_format_pairs_on_localhost_and_a_different_format_exchanges_nothing` and `versions_are_noted_and_a_different_format_is_refused`.

## Localhost sync of a mid-size fixture

`p2p::tests::pairs_syncs_and_swaps_files` in a release build of `fuwa-core`. The test pairs on 127.0.0.1, syncs a JSON object, moves a 300,000 byte file, sleeps 200ms, then syncs again. Five runs, test-binary time only.

| Run | Seconds |
| --- | --- |
| 1 | 0.91 |
| 2 | 0.91 |
| 3 | 0.92 |
| 4 | 0.91 |
| 5 | 0.96 |

Median 0.91s. Range 0.91 to 0.96. All five passed.

An extra run, not in that table, was traced with `strace -f -c`. Wall time 0.93s. Time inside syscalls 0.033s. The rest is userspace on one core. That build is `cargo test --release` for the core crate (default opt-level 3). The app's own release profile is opt-level 2. This number is the core test, not a phone sync.
