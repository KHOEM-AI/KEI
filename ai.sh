#!/usr/bin/env bash
# KEI: thin wrapper. The real launcher lives in KSV (single source of truth).
# It starts KEI web :5182 together with the other services.
# Usage: ./ai.sh [run|stop|restart|status|check]
# One-time Expo setup (separate): cd khoem-now && bash setup-termux.sh
set -u
LAUNCHER="${KSV_LAUNCHER:-$HOME/KSV/ai.sh}"
if [ ! -f "$LAUNCHER" ]; then
  echo "Launcher not found: $LAUNCHER (set KSV_LAUNCHER to override)" >&2
  exit 1
fi
exec bash "$LAUNCHER" "$@"
