#!/usr/bin/env bash
# Usage: bash deploy/update.sh   (pull latest code, build, backup, migrate, restart)
set -Eeuo pipefail
die(){ printf 'ERROR: %s\n' "$*" >&2; exit 1; }
value(){ grep -m1 "^$1=" .env.production | cut -d= -f2-; }

# Everything is inside main() because git pull may rewrite this file while it runs.
main(){
  cd -- "$(dirname -- "$0")/.."
  [[ -f .env.production ]] || die ".env.production is missing"
  [[ -f "deploy/tls/$(value ATLAS_TLS_MODE).caddy" ]] || die "deploy/tls is missing"
  [[ -z "$(git status --porcelain --untracked-files=no)" ]] || die "Files were edited on the server. Check: git status"
  git pull --ff-only

  local version tag current app
  version=$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' package.json | head -n1)
  [[ -n "$version" ]] || die "No version in package.json"
  tag="hpds-atlas:$version-$(git rev-parse --short=10 HEAD)"
  current=$(value ATLAS_IMAGE)

  if [[ "$tag" == "$current" ]]; then
    app=$(docker ps -q --filter label=com.docker.compose.project=atlas-production \
      --filter label=com.docker.compose.service=app --filter health=healthy)
    if [[ -n "$app" ]]; then echo "Already up to date: $tag"; return; fi
    bash deploy/atlasctl start
    return
  fi

  # The old version keeps running while the new image is built.
  docker image inspect "$tag" >/dev/null 2>&1 ||
    docker build --pull --tag "$tag" -f Dockerfile.production .

  bash deploy/atlasctl upgrade "$tag" ||
    die "Upgrade failed. To go back: bash deploy/atlasctl rollback <path after 'Backup completed:'> --confirm"
  echo "Deployed: $tag"
}
main "$@"; exit
