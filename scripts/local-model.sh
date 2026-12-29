#!/bin/bash
# usage: scripts/local-model.sh [stop]
# Makes sure the local model (MiniCPM5 on llama.cpp, port 8080) is up, starting it if needed.
# Settings come from the phase bench (Dec 2026): 69k window, full-precision KV cache, one request at a time.
set -uo pipefail
PORT=8080
URL="http://127.0.0.1:$PORT/v1/models"
SERVER="${LLAMA_SERVER:-$HOME/llama.cpp/build/bin/llama-server}"
MODEL="openbmb/MiniCPM5-15B-A2.5B-GGUF:Q4_K_M"
LOG="$HOME/do-logs/llama-server.log"

up() { curl -sf -m 3 -H "Authorization: Bearer local" "$URL" >/dev/null; }

if [ "${1:-}" = stop ]; then
  pkill -f "llama-server.*--port $PORT" && echo "Stopped the local model." || echo "The local model wasn't running."
  exit 0
fi

if up; then echo "Local model is up on port $PORT."; exit 0; fi

if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT is taken by something that isn't the local model:" >&2
  lsof -nP -iTCP:$PORT -sTCP:LISTEN >&2
  exit 1
fi
[ -x "$SERVER" ] || { echo "llama-server not found at $SERVER" >&2; exit 1; }

mkdir -p "$HOME/do-logs"
nohup "$SERVER" -hf "$MODEL" --jinja --min-p 0 -ngl 99 -c 69632 -fa on -ctk f16 -ctv f16 -np 1 \
  --api-key local --host 127.0.0.1 --port $PORT > "$LOG" 2>&1 &
echo "Starting the local model (log: $LOG)..."

for _ in $(seq 1 90); do
  sleep 2
  if up; then echo "Local model is up on port $PORT."; exit 0; fi
  kill -0 $! 2>/dev/null || { echo "llama-server exited. Last lines of its log:" >&2; tail -20 "$LOG" >&2; exit 1; }
done
echo "llama-server didn't answer within 3 minutes. Last lines of its log:" >&2
tail -20 "$LOG" >&2
exit 1
