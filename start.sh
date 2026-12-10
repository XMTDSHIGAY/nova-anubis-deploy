#!/bin/sh
# Start nginx (backend, port 80) + Anubis (PoW gate, port $PORT)
# Traffic flow: client -> Anubis (:$PORT) -> [PoW check] -> nginx (:80) -> site

set -e

# --- Resolve Anubis binary ---
ANUBIS_BIN=""
for p in /usr/local/bin/anubis /usr/bin/anubis /bin/anubis anubis; do
  if command -v "$p" >/dev/null 2>&1; then ANUBIS_BIN="$p"; break; fi
done
if [ -z "$ANUBIS_BIN" ]; then
  echo "[start] ERROR: anubis binary not found" >&2
  exit 1
fi
echo "[start] anubis binary: $ANUBIS_BIN"

# --- Render PORT (default 8080) ---
PORT="${PORT:-8080}"

# --- Start nginx in background on port 80 ---
echo "[start] starting nginx on :80 ..."
nginx -g 'daemon off;' &
NGINX_PID=$!

# Wait for nginx to be ready
i=0
while ! (command -v curl >/dev/null 2>&1 && curl -s -o /dev/null http://127.0.0.1:80/) || [ $i -lt 20 ]; do
  sleep 0.2
  i=$((i+1))
done
echo "[start] nginx ready (pid $NGINX_PID)"

# --- Configure Anubis gate ---
export TARGET="http://127.0.0.1:80"
export LISTEN="0.0.0.0:${PORT}"
# Stable signing key so PoW cookies survive restarts (change for production)
export TARGET_SIGNING_KEY="${SIGNING_KEY:-nova-anubis-signing-key-3f9a2b7c}"
# PoW difficulty (higher = harder for bots, slower for humans). 4 = ~1s
export DIFFICULTY="${DIFFICULTY:-4}"
# Optional: customize the message shown on the challenge page
export MESSAGE="Verifying you are human — this site blocks AI scrapers."

echo "[start] starting Anubis gate on :${PORT} -> ${TARGET} (difficulty ${DIFFICULTY})"
exec "$ANUBIS_BIN"
