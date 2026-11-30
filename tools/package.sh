#!/bin/sh
# Builds the installable zip (runtime files only, at the zip root) plus a copy of module.json in dist/.
set -e
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
zip -qr dist/darkstar-solar-line.zip module.json README.md LICENSE CHANGELOG.md scripts styles lang assets
cp module.json dist/module.json
echo dist/darkstar-solar-line.zip
