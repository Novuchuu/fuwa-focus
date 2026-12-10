#!/usr/bin/env bash
# Use the runner's preinstalled Android SDK; install only what Tauri/Gradle need.
set -euo pipefail

ANDROID_HOME="${ANDROID_HOME:-/usr/local/lib/android/sdk}"
if [[ ! -d "${ANDROID_HOME}" ]]; then
  echo '::error::ANDROID_HOME is not set or not found on this runner.'
  exit 1
fi

find_sdkmanager() {
  local candidate
  for candidate in \
    "${ANDROID_HOME}/cmdline-tools/latest/bin/sdkmanager" \
    "${ANDROID_HOME}/cmdline-tools/16.0/bin/sdkmanager" \
    "${ANDROID_HOME}/cmdline-tools/12.0/bin/sdkmanager" \
    "${ANDROID_HOME}/tools/bin/sdkmanager"; do
    if [[ -x "${candidate}" ]]; then
      echo "${candidate}"
      return 0
    fi
  done
  if command -v sdkmanager >/dev/null; then
    command -v sdkmanager
    return 0
  fi
  return 1
}

SDKMANAGER="$(find_sdkmanager)" || {
  echo '::error::sdkmanager not found under ANDROID_HOME.'
  exit 1
}

export ANDROID_SDK_ROOT="${ANDROID_HOME}"

accept_licenses() {
  local mgr="$1"
  local i
  for i in $(seq 1 120); do
    echo y
  done | "${mgr}" --licenses >/dev/null 2>&1 || true
}

run_install() {
  local mgr="$1"
  shift
  set +e
  local out
  out="$("${mgr}" --install "$@" 2>&1)"
  local code=$?
  set -e
  printf '%s\n' "$out"
  if [[ $code -ne 0 ]]; then
    echo "::error::sdkmanager --install failed for: $*"
    return "$code"
  fi
}

accept_licenses "${SDKMANAGER}"

# Refresh cmdline-tools so newer platforms (API 37) resolve on the index.
if ! run_install "${SDKMANAGER}" "cmdline-tools;latest"; then
  echo 'Note: could not install cmdline-tools;latest; continuing with preinstalled tools.'
else
  SDKMANAGER="$(find_sdkmanager)"
fi

accept_licenses "${SDKMANAGER}"
"${SDKMANAGER}" --update || true

PACKAGES=(
  "platform-tools"
  "platforms;android-37.0"
  "build-tools;35.0.1"
  "ndk;27.3.13750724"
  "cmake;3.22.1"
)

if ! run_install "${SDKMANAGER}" "${PACKAGES[@]}"; then
  echo '::group::Available Android platforms (sdkmanager --list excerpt)'
  "${SDKMANAGER}" --list 2>&1 | grep -E 'platforms;android-' | tail -20 || true
  echo '::endgroup::'
  echo '::error::Could not install required Android SDK packages (need an API 37 platform for compileSdk 37).'
  exit 1
fi

NDK_HOME="${ANDROID_HOME}/ndk/27.3.13750724"
if [[ ! -d "${NDK_HOME}" ]]; then
  NDK_HOME="$(find "${ANDROID_HOME}/ndk" -maxdepth 1 -mindepth 1 -type d 2>/dev/null | sort -V | tail -1 || true)"
fi
if [[ -z "${NDK_HOME}" || ! -d "${NDK_HOME}" ]]; then
  echo '::error::Android NDK not found after sdkmanager install.'
  exit 1
fi

BT_DIR="${ANDROID_HOME}/build-tools/35.0.1"
if [[ ! -d "${BT_DIR}" ]]; then
  BT_DIR="$(find "${ANDROID_HOME}/build-tools" -maxdepth 1 -mindepth 1 -type d 2>/dev/null | sort -V | tail -1 || true)"
fi
if [[ -z "${BT_DIR}" || ! -d "${BT_DIR}" ]]; then
  echo '::error::Android build-tools not found after sdkmanager install.'
  exit 1
fi

{
  echo "ANDROID_SDK_ROOT=${ANDROID_HOME}"
  echo "ANDROID_NDK_HOME=${NDK_HOME}"
  echo "NDK_HOME=${NDK_HOME}"
  echo "PATH=${BT_DIR}:${ANDROID_HOME}/platform-tools:${PATH}"
} >> "${GITHUB_ENV}"

echo "Android SDK ready (NDK at ${NDK_HOME}, build-tools at ${BT_DIR})."