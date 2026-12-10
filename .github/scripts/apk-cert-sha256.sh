#!/usr/bin/env bash
# Print the release APK signing cert SHA-256 (lowercase hex, no colons), for apksigner verify output.
set -euo pipefail
APK="${1:?apk path}"
APKSIGNER="${2:?apksigner path}"

out="$("$APKSIGNER" verify --print-certs "$APK" 2>/dev/null || true)"
line="$(printf '%s\n' "$out" | grep -i 'Signer #1 certificate SHA-256' | head -1 || true)"
if [[ -z "$line" ]]; then
  # v1-only APKs (jarsigner-style): fall back to keytool on META-INF/*.RSA
  cert="$(unzip -Z1 "$APK" 'META-INF/*.RSA' 2>/dev/null | head -1 || true)"
  if [[ -z "$cert" ]]; then
    echo '::error::Could not read signing certificate from APK.' >&2
    exit 1
  fi
  line="$(unzip -p "$APK" "$cert" | keytool -printcert 2>/dev/null | grep -i 'SHA256:' | head -1)"
fi
fp="$(printf '%s' "$line" | sed -E 's/.*SHA-?256:?[[:space:]]*//i' | tr -d '[:space:]:' | tr '[:upper:]' '[:lower:]')"
if [[ ${#fp} -ne 64 ]]; then
  echo '::error::Unexpected certificate fingerprint format.' >&2
  exit 1
fi
printf '%s\n' "$fp"