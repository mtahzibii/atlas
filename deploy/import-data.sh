#!/usr/bin/env bash
# ONE-TIME: replace server database and files with an export from the dev PC.
# Usage: bash deploy/import-data.sh /path/to/Atlas-data
set -Eeuo pipefail
die(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
[[ $# == 1 && -d "$1" ]] || die "Give the exported data directory"
dir=$(realpath -- "$1")
cd -- "$(dirname -- "$0")/.."
(cd "$dir" && sha256sum -c SHA256SUMS) || die "Transfer is damaged; copy it again"
image=$(grep -m1 '^ATLAS_IMAGE=' .env.production | cut -d= -f2-)
read -r -p "Server data will be REPLACED. Type REPLACE to continue: " answer
[[ "$answer" == REPLACE ]] || die "Cancelled"
# The export names the old image; keep the one that is deployed now.
printf '%s\n' "$image" > "$dir/image.txt"
rm -f -- "$dir/image-id.txt"
(cd "$dir" && sha256sum atlas.dump storage.tar.gz image.txt > SHA256SUMS)
bash deploy/atlasctl rollback "$dir" --confirm
