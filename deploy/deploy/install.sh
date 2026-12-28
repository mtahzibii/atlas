#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ $# == 2 ]] || { echo "Usage: bash deploy/install.sh SERVER_IP /absolute/path/to/Atlas-transfer-140.key"; exit 2; }
ip=$1
key=$2
ctl(){ bash deploy/atlasctl "$@"; }
[[ -s "$key" && -s ../Atlas-140.enc ]] || { echo "Missing key or encrypted snapshot"; exit 1; }
docker info >/dev/null
docker compose version
if [[ ! -e .env.production ]]; then ctl init "$ip" internal admin; fi
grep -Fxq "ATLAS_HOST=$ip" .env.production || { echo "IP mismatch"; exit 1; }
image=hpds-atlas:1.4.0-production.1
if ! docker image inspect "$image" >/dev/null 2>&1; then ctl build; fi
transfer=$(mktemp -d "$PWD/../private-XXXXXXXX")
echo "Private transfer directory: $transfer"
docker run --rm --network none --user "$(id -u):$(id -g)" -i \
 -v "$PWD/../Atlas-140.enc:/snapshot:ro,Z" -v "$transfer:/out:Z" \
 -v "$PWD/deploy/seal.mjs:/seal.mjs:ro,Z" "$image" node /seal.mjs open /snapshot /out <"$key"
ctl import "$transfer"
ctl check
ctl status
ctl ca "$PWD/../Atlas-root.crt"
echo "Verify the CA fingerprint before distributing it:"
sha256sum ../Atlas-root.crt
echo "https://$ip"
