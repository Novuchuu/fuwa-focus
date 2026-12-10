#!/usr/bin/env bash
# Keep fuwa-core inside the workspace (for npm cache paths) and link ../fuwa-core for builds.
set -euo pipefail

ROOT="${1:-.}"
ROOT="$(cd "${ROOT}" && pwd)"
CORE_WS="${ROOT}/fuwa-core"

if [[ ! -f "${CORE_WS}/package.json" ]]; then
  echo '::error::fuwa-core checkout is missing at ./fuwa-core (package.json not found).'
  exit 1
fi

PARENT="$(dirname "${ROOT}")"
LINK="${PARENT}/fuwa-core"

if [[ -e "${LINK}" && ! -L "${LINK}" ]]; then
  rm -rf "${LINK}"
fi
if [[ -L "${LINK}" || -d "${LINK}" ]]; then
  rm -rf "${LINK}"
fi

if ln -sfn "${CORE_WS}" "${LINK}" 2>/dev/null; then
  echo "Linked ${LINK} -> ${CORE_WS}"
else
  echo "Symlink failed; copying fuwa-core beside the repo."
  cp -a "${CORE_WS}" "${LINK}"
fi

test -f "${LINK}/package.json"
test -f "${LINK}/rust/Cargo.toml"
echo "fuwa-core layout ready at ${LINK}"