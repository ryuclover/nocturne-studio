#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${DATA_DIR:-$APP_DIR/data}"

echo "[Nocturne Studio] Configurando ambiente Daytona em: $APP_DIR"
echo "[Nocturne Studio] DATA_DIR persistente: $DATA_DIR"

if ! command -v ffmpeg >/dev/null 2>&1 || ! command -v tmux >/dev/null 2>&1; then
  echo "[Nocturne Studio] Instalando ffmpeg e tmux..."
  sudo apt-get update -y
  sudo apt-get install -y ffmpeg tmux
fi

if [[ ! -x "$HOME/.local/bin/yt-dlp" ]] && ! command -v yt-dlp >/dev/null 2>&1; then
  echo "[Nocturne Studio] Instalando yt-dlp em $HOME/.local/bin/yt-dlp..."
  mkdir -p "$HOME/.local/bin"
  curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o "$HOME/.local/bin/yt-dlp"
  chmod a+rx "$HOME/.local/bin/yt-dlp"
fi

echo "[Nocturne Studio] Verificando Node.js..."
node -v
ffmpeg -version | head -n 2

mkdir -p "$DATA_DIR"

cd "$APP_DIR"
npm install --no-audit --no-fund
npm --prefix server install --no-audit --no-fund
npm --prefix web install --no-audit --no-fund
npm run build

echo "[Nocturne Studio] Setup concluído! Execute: bash deploy/start-daytona.sh"
