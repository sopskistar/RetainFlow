#!/usr/bin/env bash
set -euo pipefail
RETAINFLOW_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RETAINFLOW_ROOT"
RETAINFLOW_LOCAL_DIR="${RETAINFLOW_LOCAL_DIR:-$RETAINFLOW_ROOT/.local}"
export RETAINFLOW_LOCAL_DIR
node scripts/demo-config.mjs init
exec bash scripts/dpm.sh sandbox --ledger-api-port 16865 --admin-api-port 16866 \
  --sequencer-public-port 16867 --sequencer-admin-port 16868 \
  --mediator-admin-port 16869 --json-api-port 17575 \
  --config "$RETAINFLOW_LOCAL_DIR/auth.conf" \
  --log-file-name "$RETAINFLOW_LOCAL_DIR/canton-auth.log"
