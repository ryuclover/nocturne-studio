#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATA_DIR="${DATA_DIR:-$APP_DIR/data}"
BACKUP_DIR="${BACKUP_DIR:-$HOME/nocturne-backups}"
CMD="${1:-}"
ARCHIVE="${2:-}"

mkdir -p "$BACKUP_DIR"

case "$CMD" in
  backup)
    STAMP="$(date +%Y%m%d_%H%M%S)"
    OUT="$BACKUP_DIR/nocturne_data_${STAMP}.tar.gz"
    echo "[Backup] Compactando $DATA_DIR -> $OUT"
    tar -czf "$OUT" -C "$(dirname "$DATA_DIR")" "$(basename "$DATA_DIR")"
    ls -lh "$OUT"
    ;;
  restore)
    if [[ -z "$ARCHIVE" || ! -f "$ARCHIVE" ]]; then
      echo "Uso: $0 restore /caminho/nocturne_data_YYYYMMDD_HHMMSS.tar.gz"
      exit 1
    fi
    echo "[Restore] Extraindo $ARCHIVE em $(dirname "$DATA_DIR")"
    tar -xzf "$ARCHIVE" -C "$(dirname "$DATA_DIR")"
    echo "[Restore] Concluído!"
    ;;
  *)
    echo "Uso: $0 {backup|restore <arquivo.tar.gz>}"
    exit 1
    ;;
esac
