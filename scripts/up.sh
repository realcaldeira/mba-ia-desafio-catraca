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

echo "[catraca] Subindo servicos (db, api, web)..."
compose_cmd up -d --build db api web

echo "[catraca] Aguardando API em http://localhost:3001/health..."
for i in $(seq 1 45); do
  if curl -fsS http://localhost:3001/health >/dev/null 2>&1; then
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

echo "[catraca] Aguardando Web em http://localhost:3000..."
for i in $(seq 1 30); do
  if curl -fsS http://localhost:3000 >/dev/null 2>&1; then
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
echo "  WEB: http://localhost:3000"
echo "  API: http://localhost:3001"
