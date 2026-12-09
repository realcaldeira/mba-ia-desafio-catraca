#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

"$ROOT_DIR/scripts/ensure-env.sh"

compose_cmd() {
  if docker compose version >/dev/null 2>&1; then
    docker compose "$@"
  elif command -v docker-compose >/dev/null 2>&1; then
    docker-compose "$@"
  else
    echo "Erro: nem 'docker compose' nem 'docker-compose' encontrado." >&2
    exit 1
  fi
}

echo "[catraca] Derrubando todos os servicos do projeto..."
compose_cmd --profile test down --remove-orphans
echo "[catraca] Ambiente derrubado."
