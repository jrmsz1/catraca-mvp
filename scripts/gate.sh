#!/usr/bin/env bash
# Roda todos os gates em um projeto Compose próprio, com banco e porta próprios:
# não toca no produto que estiver no ar.
set -euo pipefail
cd "$(dirname "$0")/.."
export COMPOSE_PROJECT_NAME=catraca-gate
export CATRACA_PORT="${CATRACA_GATE_PORT:-18080}"
url="http://localhost:${CATRACA_PORT}/api/health"

step() { printf '\n== %s\n' "$*"; }
fail() { echo "GATE FALHOU: $*" >&2; exit 1; }
in_tests() { docker compose run --rm test "$@"; }
cleanup() { ./scripts/down.sh --purge >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

step "Build da imagem de testes"
docker compose build test
step "Tipos"
docker compose run --rm --no-deps test npm run typecheck
step "Testes unitários"
docker compose run --rm --no-deps test npm run test:unit
step "Documentos, rastreabilidade e segredos"
docker compose run --rm --no-deps test npm run test:foundation

step "Subida em ambiente limpo"
./scripts/up.sh
curl -fsS "$url" >/dev/null || fail "produto não responde em $url"
step "Testes de integração"
in_tests npm run test:integration
step "Testes de concorrência"
in_tests npm run test:concurrency

step "Pagamento e cancelamento no modo padrão (cerca de 50 s)"
in_tests npm run test:e2e

step "Queda do worker: parado antes de processar e morto durante um pagamento lento"
docker compose stop worker
in_tests node --test tests/recovery/1-worker-stopped.test.ts
docker compose up -d --wait worker
in_tests node --test tests/recovery/2-worker-back.test.ts
docker compose kill --signal SIGKILL worker
in_tests node --test tests/recovery/3-cancel-without-worker.test.ts
docker compose up -d --wait worker
in_tests node --test tests/recovery/4-worker-killed.test.ts

step "Seed repetida, derrubada e nova subida"
./scripts/seed.sh
./scripts/down.sh
[ -z "$(docker ps --all --quiet --filter "label=com.docker.compose.project=${COMPOSE_PROJECT_NAME}")" ] || fail "containers restantes após down.sh"
if curl -fsS --max-time 3 "$url" >/dev/null 2>&1; then fail "porta ${CATRACA_PORT} ainda responde após down.sh"; fi
./scripts/up.sh
in_tests npm run test:integration

printf '\nGATE APROVADO\n'
