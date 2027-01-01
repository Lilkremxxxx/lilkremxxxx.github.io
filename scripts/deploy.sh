#!/usr/bin/env bash
# Publishes the committed state of this checkout to the folder that blog-backend.service serves (nblab.id.vn).
# Usage: bash scripts/deploy.sh          static files only, live at once
#        bash scripts/deploy.sh --server also build the Rust server and restart the service
set -euo pipefail

cd "$(dirname "$0")/.."
LIVE_DIR="${NBLAB_LIVE_DIR:-$HOME/nhatbang_web/nblab-live}"
CARGO_CACHE="$HOME/.cache/nblab-cargo"
mkdir -p "$LIVE_DIR" "$CARGO_CACHE"

if [ "${1:-}" = "--server" ]; then
  # Built in a container, so the machine needs no Rust toolchain; the result is a static binary.
  docker run --rm --cpu-shares 256 -u "$(id -u):$(id -g)" -e CARGO_HOME=/cargo \
    -v "$CARGO_CACHE:/cargo" -v "$PWD/server-rs:/src" -w /src rust:1-alpine \
    sh -c 'cargo test --locked && cargo build --release --locked'
  [ ! -f "$LIVE_DIR/nblab-server" ] || cp -p "$LIVE_DIR/nblab-server" "$LIVE_DIR/nblab-server.old"
  install -m 755 server-rs/target/release/nblab-server "$LIVE_DIR/nblab-server.new"
  mv "$LIVE_DIR/nblab-server.new" "$LIVE_DIR/nblab-server"
fi

# Only these paths are public. Keep the list in step with .github/workflows/pages.yml.
rm -rf "$LIVE_DIR/site.new" "$LIVE_DIR/site.old"
mkdir "$LIVE_DIR/site.new"
git archive HEAD index.html 404.html admin assets ':(glob)*.pdf' ':(glob)*.png' | tar -x -C "$LIVE_DIR/site.new"
[ ! -d "$LIVE_DIR/site" ] || mv "$LIVE_DIR/site" "$LIVE_DIR/site.old"
mv "$LIVE_DIR/site.new" "$LIVE_DIR/site"

[ "${1:-}" != "--server" ] || systemctl --user restart blog-backend.service
echo "Deployed $(git log -1 --format='%h %s') to $LIVE_DIR"
