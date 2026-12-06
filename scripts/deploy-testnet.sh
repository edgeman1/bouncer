#!/bin/sh
# Deploy BOUNCER and the Protected Vault to the Gno.land Onyx testnet.
# Usage: ./scripts/deploy-testnet.sh <gnokey-key-name>
# The key must exist in gnokey and hold Onyx testnet funds.
# This broadcasts signed testnet transactions. Run it only on purpose.
set -eu
KEY="${1:-}"
if [ -z "$KEY" ]; then
  echo "usage: $0 <gnokey key-name>" >&2
  exit 1
fi
cd "$(dirname "$0")/.."
export PATH="$HOME/.gno/bin-src:$HOME/.gno/bin:$PATH"
export GNOROOT="${GNOROOT:-$HOME/.gno/src}"
CHAINID="onyx-1"
REMOTE="https://rpc.onyx.testnets.gno.land:443"
ADDR="$(gnokey list 2>/dev/null | grep -F "$KEY (local)" | sed 's/.*addr: \(g1[0-9a-z]*\).*/\1/' | head -1)"
if [ -z "$ADDR" ]; then
  echo "key not found: $KEY" >&2
  exit 1
fi
echo "key: $KEY"
echo "address: $ADDR"
gnokey query bank/balances/"$ADDR" -remote "$REMOTE" || true
./scripts/test.sh
echo "deploying BOUNCER..."
gnokey maketx addpkg -pkgpath "gno.land/r/$ADDR/bouncer" -pkgdir ./realm/bouncer -gas-fee 200000ugnot -gas-wanted 120000000 -chainid "$CHAINID" -remote "$REMOTE" "$KEY"
echo "deploying Protected Vault..."
gnokey maketx addpkg -pkgpath "gno.land/r/$ADDR/bouncervault" -pkgdir ./realm/vault -gas-fee 200000ugnot -gas-wanted 120000000 -chainid "$CHAINID" -remote "$REMOTE" "$KEY"
echo "verify:"
echo "  https://onyx.testnets.gno.land/r/$ADDR/bouncer"
echo "  https://onyx.testnets.gno.land/r/$ADDR/bouncervault"
