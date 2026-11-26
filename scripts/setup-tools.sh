#!/usr/bin/env bash
set -euo pipefail
RETAINFLOW_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RETAINFLOW_ROOT"
if [[ "$(uname -s)" != Linux || "$(uname -m)" != x86_64 ]]; then
  echo "This helper targets Ubuntu/WSL x86_64. Install matching DPM 3.6.3 and Java 21 manually on other platforms." >&2
  exit 1
fi
mkdir -p .tools/downloads .tools/jdk .tools/dpm-extracted
if [[ ! -x .tools/jdk/bin/java ]]; then
  curl --fail --location --retry 3 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_linux_hotspot_21.0.13.1_2.tar.gz' --output .tools/downloads/jdk21.tar.gz
  echo 'bb8a93f9ae6e7a693b2b721e85dbeff26ae1a77447985a8d7afcdd9c7cf6222e  .tools/downloads/jdk21.tar.gz' | sha256sum --check
  tar -xzf .tools/downloads/jdk21.tar.gz -C .tools/jdk --strip-components=1
fi
if [[ ! -x .tools/dpm/bin/dpm ]]; then
  curl --fail --location --retry 3 'https://artifactregistry.googleapis.com/download/v1/projects/da-images/locations/europe/repositories/public-generic/files/dpm-sdk:3.6.3:dpm-3.6.3-linux-amd64.tar.gz:download?alt=media' --output .tools/downloads/dpm-3.6.3.tar.gz
  tar -xzf .tools/downloads/dpm-3.6.3.tar.gz -C .tools/dpm-extracted --strip-components=1
  DPM_HOME="$RETAINFLOW_ROOT/.tools/dpm" .tools/dpm-extracted/bin/dpm bootstrap .tools/dpm-extracted
fi
bash scripts/dpm.sh --version
