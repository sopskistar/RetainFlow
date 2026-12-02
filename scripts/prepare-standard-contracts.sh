#!/usr/bin/env bash
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
container=retainflow-localnet-splice
expected=ghcr.io/digital-asset/decentralized-canton-sync/docker/splice-app:0.9.4
if [[ "$(docker inspect --format '{{.Config.Image}}' "$container")" != "$expected" ]]; then
  printf '%s\n' 'Expected the RetainFlow Splice 0.9.4 LocalNet container.' >&2
  exit 1
fi
destination="$root/contracts/standard/.daml/splice"
mkdir -p "$destination"
for package in splice-api-token-allocation-v2 splice-api-token-holding-v2 splice-api-token-metadata-v1; do
  docker cp "$container:/app/splice-node/dars/$package-current.dar" "$destination/$package.dar"
done
cd "$destination"
sha256sum --check <<'CHECKSUMS'
e349d3a1952cdd52ed55333bef35e9ba40e6e0379521d65556c6aa2f50d9a1fd  splice-api-token-allocation-v2.dar
f044b34d7a28c2b6c8a540af720297d55450a889b451dc4eed64a9914f1d6b00  splice-api-token-holding-v2.dar
455eb160cb5abd4ae9918a6fbb9dad471f721adda39f0e5c76feef08d05637fc  splice-api-token-metadata-v1.dar
CHECKSUMS
