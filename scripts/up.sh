#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

"$ROOT_DIR/scripts/ensure-env.sh"

export API_PORT="${API_PORT:-3001}"
export WEB_PORT="${WEB_PORT:-3000}"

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

echo "[catraca] Subindo servicos (db, api, web)..."
compose_cmd up -d --build db api web

echo "[catraca] Aguardando API em http://localhost:${API_PORT}/health..."
for i in $(seq 1 45); do
  if curl -fsS http://localhost:${API_PORT}/health >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 45 ]; then
    echo "Erro: API nao respondeu a tempo." >&2
    compose_cmd logs api
    exit 1
  fi
  sleep 1
done

echo "[catraca] Executando migrations e seed idempotente..."
compose_cmd exec -T api node dist/db/migrate-and-seed.js

echo "[catraca] Aguardando Web em http://localhost:${WEB_PORT}..."
for i in $(seq 1 30); do
  if curl -fsS http://localhost:${WEB_PORT} >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "Erro: Web nao respondeu a tempo." >&2
    compose_cmd logs web
    exit 1
  fi
  sleep 1
done

echo "[catraca] Ambiente pronto:"
echo "  WEB: http://localhost:${WEB_PORT}"
echo "  API: http://localhost:${API_PORT}"
