#!/usr/bin/env bash
# Testes em Chromium contra o produto que já está no ar neste projeto Compose. O navegador existe só na imagem
# de testes. Argumentos vão para o Playwright, por exemplo: --project=fluxo-do-avaliador
set -euo pipefail
. "$(dirname "$0")/project.sh"
container="${project}-browser-tests"
evidence="test-results/${project}"

docker compose build browser
docker rm --force "$container" >/dev/null 2>&1 || true
code=0
docker compose run --name "$container" browser npm run test:browser -- "$@" || code=$?
# Copiadas, e não gravadas por volume: assim pertencem a quem rodou, e não ao root do container.
rm -rf "$evidence" && mkdir -p "$evidence"
docker cp --quiet "$container:/app/test-results/." "$evidence" || true
docker rm --force "$container" >/dev/null
echo "Evidências em $evidence"
exit "$code"
