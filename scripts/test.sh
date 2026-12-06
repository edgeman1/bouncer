#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.gno/bin:$PATH"
export GNOROOT="${GNOROOT:-$HOME/.gno/src}"
gno fmt -w ./realm/bouncer ./realm/vault
gno lint ./realm/bouncer ./realm/vault
gno test ./realm/bouncer ./realm/vault -v
node --check web/app.js
node --check web/config.js
echo "ALL_CHECKS_OK"
