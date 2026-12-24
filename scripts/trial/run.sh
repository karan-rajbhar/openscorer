#!/usr/bin/env bash
set -euo pipefail
node scripts/seed-emulator.mjs
docker run -d --name built --network host --memory 512m --memory-swap 512m --cpus 1 \
  -v "$PWD/.next/standalone:/app:ro" -w /app \
  -e PORT=3099 -e HOSTNAME=127.0.0.1 -e NODE_ENV=production \
  -e NEXT_PUBLIC_FIREBASE_USE_EMULATOR=true -e NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-openscorer \
  -e FIRESTORE_EMULATOR_HOST=127.0.0.1:8088 -e FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 -e FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 \
  node:22-slim node server.js
node scripts/trial/ask.mjs || true
echo "--- the server's own words"; docker logs built 2>&1 | tail -40
