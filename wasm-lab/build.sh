#!/bin/sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
OUT="$SCRIPT_DIR/../assets/visual.wasm"

mkdir -p "$(dirname -- "$OUT")"

export PATH="$HOME/.blood/bin:/opt/homebrew/opt/lld/bin:$PATH"
cd "$SCRIPT_DIR"

blood check
blood build wasm_lab --target wasm32-unknown-unknown --emit cdylib --opt 2 -o "$OUT"

RAW_BYTES=$(wc -c < "$OUT" | tr -d ' ')
GZ_BYTES=$(gzip -c "$OUT" | wc -c | tr -d ' ')
echo "Built $OUT — raw: ${RAW_BYTES} bytes, gzip: ${GZ_BYTES} bytes"
