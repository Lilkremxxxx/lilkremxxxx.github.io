#!/bin/sh
# usage: stage.build.sh <folder with node_modules: esbuild@0.28.2 three@0.188.0>
set -e
cd "$(dirname "$0")"; mkdir -p build
for f in stage desk; do NODE_PATH="$1/node_modules" "$1/node_modules/.bin/esbuild" $f.js --bundle --format=iife --global-name=$f --minify --outfile=build/$f.js; done
