#!/usr/bin/env bash
# Build dist/module.zip: what Foundry installs. Used by the GitHub release, and for installing by hand.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p dist
rm -f dist/module.zip
files=(module.json README.md scripts styles lang fonts sounds)
[ -f LICENSE ] && files+=(LICENSE)
zip -qr dist/module.zip "${files[@]}"
echo "dist/module.zip: $(du -h dist/module.zip | cut -f1)"
