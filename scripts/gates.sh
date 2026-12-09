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

cleanup() {
  compose_cmd --profile test rm -sf api-test web-test db-test >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[gates] 1/4 Construindo imagens de teste e producao..."
compose_cmd build api web
compose_cmd --profile test build api-test web-test

echo "[gates] 2/4 Validando typecheck e build da Web..."
compose_cmd --profile test run --rm --no-deps web-test npm run typecheck

echo "[gates] 3/4 Validando typecheck da API..."
compose_cmd --profile test run --rm --no-deps api-test npm run typecheck

echo "[gates] 4/4 Subindo db-test e executando testes automatizados da API..."
compose_cmd --profile test up -d db-test
for i in $(seq 1 30); do
  if compose_cmd --profile test exec -T db-test pg_isready -U catraca -d catraca_test >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "Erro: db-test nao ficou pronto." >&2
    exit 1
  fi
  sleep 1
done

compose_cmd --profile test run --rm api-test npm test

echo "[gates] Todos os gates passaram."
