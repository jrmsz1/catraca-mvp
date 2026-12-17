#!/usr/bin/env bash
# Roda todos os gates em um projeto Compose próprio, com banco próprio e porta livre:
# não toca no produto que estiver no ar nem no gate de outro worktree.
set -euo pipefail
. "$(dirname "$0")/project.sh"
export COMPOSE_PROJECT_NAME="${project}-gate"
export CATRACA_PORT="${CATRACA_GATE_PORT:-0}" # 0: o Docker escolhe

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
url="$(web_url)/api/health"
curl -fsS "$url" >/dev/null || fail "produto não responde em $url"
step "Testes de integração"
in_tests npm run test:integration
step "Testes de concorrência"
in_tests npm run test:concurrency

step "Pagamento, cancelamento e painel no modo padrão (cerca de 1 min)"
in_tests npm run test:e2e

step "Telas e Fluxo do avaliador, passos 1 a 16, em Chromium (cerca de 3 min)"
./scripts/browser.sh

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
if curl -fsS --max-time 3 "$url" >/dev/null 2>&1; then fail "$url ainda responde após down.sh"; fi
./scripts/up.sh
in_tests npm run test:integration

printf '\nGATE APROVADO\n'
