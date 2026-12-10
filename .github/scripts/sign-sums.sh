#!/usr/bin/env bash
# Sign SHA256SUMS.txt like fuwa-dev tools/shared/sign-sums.bat (passwordless secret key).
set -euo pipefail

REL="${1:?release dir}"
PUB="${2:?path to release.pub}"
SECKEY="${3:?path to minisign secret key}"

SUMS="${REL}/SHA256SUMS.txt"
SIG="${REL}/SHA256SUMS.txt.minisig"

if [[ ! -f "$SUMS" ]]; then
  echo '::error::SHA256SUMS.txt is missing.'
  exit 1
fi
if [[ ! -f "$PUB" ]]; then
  echo "::error::Public key missing: $PUB"
  exit 1
fi
if [[ ! -f "$SECKEY" ]]; then
  echo '::error::Minisign secret key file is missing.'
  exit 1
fi
if grep -q '^password:' "$SECKEY" 2>/dev/null; then
  echo '::error::MINISIGN_SECRET_KEY looks password-protected. Fuwa release signing needs a passwordless minisign key (signing\\fuwa-release.key on Windows).'
  exit 1
fi

if ! command -v minisign >/dev/null; then
  echo '::error::minisign is not installed.'
  exit 1
fi

if ! minisign -S -s "$SECKEY" -m "$SUMS" -x "$SIG" -f 2>minisign.err; then
  if grep -qi 'password' minisign.err; then
    echo '::error::Minisign refused the secret key (password-protected?). Use the passwordless fuwa-release.key.'
  else
    cat minisign.err >&2
    echo '::error::minisign could not sign SHA256SUMS.txt.'
  fi
  rm -f minisign.err "$SIG"
  exit 1
fi
rm -f minisign.err

minisign -V -p "$PUB" -x "$SIG" -m "$SUMS"
echo 'Verified SHA256SUMS.txt.minisig against release.pub.'