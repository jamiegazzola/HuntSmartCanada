#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
test "$(git branch --show-current)" = local/gos-zone-pilot
export PYTHONPATH="${PYTHONPATH:-}:/tmp/hs-regression-audit/pdf-tools"
node scripts/inventory-gos-boundaries.cjs
python3 scripts/gos-census.py "$@"
node scripts/test-gos-zone-pilot.cjs
node scripts/browser-gos-coverage.mjs
