# Headless smoke: the wrapped binary starts under xvfb without instant exit (Tauri has no --version flag).
{
  pkgs,
  fuwa-focus,
}:

pkgs.runCommand "fuwa-focus-smoke"
  {
    nativeBuildInputs = [ pkgs.xvfb-run ];
  }
  ''
    set -euo pipefail
  set +e
    timeout 12s xvfb-run -a ${fuwa-focus}/bin/fuwa-focus &
    pid=$!
    sleep 4
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
      touch $out
    else
      echo "fuwa-focus exited before the smoke window elapsed" >&2
      exit 1
    fi
  ''