#!/bin/sh
# usage: deck.build.sh <clone of Your_own_stream_deck> <folder with node_modules: esbuild@0.28.2 motion@15.0.3 three@0.188.0>
# Last built against commit a10b894 of that repo.
set -e
cd "$(dirname "$0")"; mkdir -p build
NODE_PATH="$2/node_modules" "$2/node_modules/.bin/esbuild" deck.scene.js --bundle --format=iife --minify --alias:deck="$1/web" --outfile=build/deck.js
cp "$1/web/style.css" build/deck-app.css
