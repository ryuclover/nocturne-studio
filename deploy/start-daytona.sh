#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ -f "$APP_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$APP_DIR/.env"
  set +a
fi

export DATA_DIR="${DATA_DIR:-$APP_DIR/data}"
export PORT="${PORT:-3001}"
SESSION_NAME="nocturne-studio"

mkdir -p "$DATA_DIR"

if command -v tmux >/dev/null 2>&1; then
  if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
    echo "[Nocturne Studio] Sessão tmux '$SESSION_NAME' já existe. Reiniciando..."
    tmux kill-session -t "$SESSION_NAME"
  fi
  tmux new-session -d -s "$SESSION_NAME" "cd '$APP_DIR' && exec node server/dist/index.js"
  echo "[Nocturne Studio] Rodando em background no tmux '$SESSION_NAME' na porta $PORT."
else
  pkill -f "$APP_DIR/server/dist/index.js" 2>/dev/null || true
  cd "$APP_DIR"
  nohup node server/dist/index.js > "$APP_DIR/server.log" 2>&1 < /dev/null &
  echo "[Nocturne Studio] Rodando em background (nohup) na porta $PORT."
fi
