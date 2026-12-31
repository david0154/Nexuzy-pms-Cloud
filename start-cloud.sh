#!/usr/bin/env sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20.6 or newer is required. Download it from https://nodejs.org"
  exit 1
fi
node scripts/start-easy.mjs
