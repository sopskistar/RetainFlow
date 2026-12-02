#!/usr/bin/env bash
set -euo pipefail
RETAINFLOW_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export DPM_HOME="${DPM_HOME:-$RETAINFLOW_ROOT/.tools/dpm}"
export XDG_CACHE_HOME="$RETAINFLOW_ROOT/.tools/cache"
if [[ -x "$RETAINFLOW_ROOT/.tools/jdk/bin/java" ]]; then
  export JAVA_HOME="$RETAINFLOW_ROOT/.tools/jdk"
  export PATH="$JAVA_HOME/bin:$PATH"
fi
export JAVA_TOOL_OPTIONS="${JAVA_TOOL_OPTIONS:--Xmx512m}"
if [[ -x "$DPM_HOME/bin/dpm" ]]; then
  RETAINFLOW_DPM="$DPM_HOME/bin/dpm"
elif command -v dpm >/dev/null; then
  RETAINFLOW_DPM="$(command -v dpm)"
else
  echo "DPM not installed. See docs/DEPLOYMENT.md." >&2
  exit 1
fi
case "${RETAINFLOW_DAML_PACKAGE:-base}" in
  base) cd "$RETAINFLOW_ROOT/contracts" ;;
  standard) cd "$RETAINFLOW_ROOT/contracts/standard" ;;
  *) printf '%s\n' 'Unknown RetainFlow Daml package.' >&2; exit 2 ;;
esac
exec "$RETAINFLOW_DPM" "$@"
