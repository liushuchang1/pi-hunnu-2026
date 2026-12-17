#!/usr/bin/env bash
set -euo pipefail
dir=$(mktemp -d)
trap 'rm -f "$dir/base" "$dir/next"; rmdir "$dir"' EXIT
fetch_catalog() {
  local revision="$1" file="$2"
  [[ "$revision" =~ ^sha256-[0-9a-f]{64}$ ]]
  curl --fail --silent --show-error --location --retry 3 --max-time 90 \
    "https://pi.dev/api/models/revisions/${revision}?types=chat,image,classifier" -o "$file"
  printf '%s  %s\n' "${revision#sha256-}" "$file" | sha256sum --check
}
fetch_catalog "$(node -p "require('./nix/model-catalog.json').revision")" "$dir/base"
# earendil-works/pi v1.6.0 nix/model-catalog.json
fetch_catalog sha256-48c17cd79668cd3c3ff43626fddbc1318f5473ebf9a8bf250c5dc8d9cfbc22f5 "$dir/next"
node scripts/ci-catalog.mjs "$dir/base" "$dir/next"
node packages/ai/scripts/hydrate-model-catalog.ts "$dir/base"
