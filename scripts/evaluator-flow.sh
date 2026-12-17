#!/usr/bin/env bash
# Fluxo do avaliador (docs/brief.md), passos 1 a 18, no produto deste checkout. Rode em um clone limpo.
# Usa só os comandos do README; termina com o produto no ar. Leva cerca de 12 minutos.
set -euo pipefail
. "$(dirname "$0")/project.sh"

step() { printf '\n== %s\n' "$*"; }
fail() { echo "FLUXO REPROVADO: $*" >&2; exit 1; }
containers() { docker ps --all --quiet --filter "label=com.docker.compose.project=${project}"; }
login() { curl -s -o /dev/null -w '%{http_code}' -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" "$url/api/auth/login"; }

step "Passo 1: subida"
[ -z "$(git status --porcelain)" ] || fail "a árvore não está limpa"
git log -1 --format='commit %H, tree %T'
./scripts/up.sh
url="$(web_url)"

step "Passos 1 a 16: navegador e API de parceiros"
./scripts/browser.sh --project=fluxo-do-avaliador

step "Passo 17: gates, derrubada e nova subida"
./scripts/gate.sh
./scripts/down.sh
[ -z "$(containers)" ] || fail "containers restantes depois de down.sh"
if curl -s --max-time 3 -o /dev/null "$url"; then fail "$url ainda responde depois de down.sh"; fi
echo "Nenhum container do projeto e nenhuma resposta em $url"
./scripts/up.sh
url="$(web_url)"
for account in organizador-a@catraca.local:organizador-a-123 organizador-b@catraca.local:organizador-b-123 participante@catraca.local:participante-123; do
  [ "$(login "${account%%:*}" "${account#*:}")" = 200 ] || fail "login de ${account%%:*}"
done
curl -fsS -o /dev/null -H 'X-Api-Key: catraca-parceiro-local' "$url/api/partner/events" || fail "chave de parceiro"
echo "Credenciais da seed continuam valendo"

step "Passo 18: artefatos"
docker compose run --rm --no-deps test npm run test:foundation
[ "$(grep -c '"status": "done"' project-state.json)" = "$(ls -d docs/features/F* | wc -l)" ] || fail "há feature não concluída em project-state.json"
grep -q '"crossFeaturePending": \[\]' project-state.json || fail "há critério cross-feature pendente"
for report in docs/features/F*/evaluations/*.md; do
  [ "$(git log --format=%h -- "$report" | wc -l)" = 1 ] || fail "$report foi alterado depois de commitado"
done
echo "$(ls docs/features/F*/evaluations/*.md | wc -l) relatórios, cada um em um único commit"
# Commits exclusivos de cada PR da wave paralela, pelos merges na main.
f05="$(git log --merges --format=%H --grep='^Merge pull request #1 ' | head -1)"
f07="$(git log --merges --format=%H --grep='^Merge pull request #2 ' | head -1)"
[ -n "$f05" ] && [ -n "$f07" ] || fail "merges dos PRs #1 e #2 não encontrados"
first() { git log --format=%ct "$1^1..$1^2" | sort -n | head -1; }
last() { git log --format=%ct "$1^1..$1^2" | sort -n | tail -1; }
[ "$(first "$f05")" -lt "$(last "$f07")" ] && [ "$(first "$f07")" -lt "$(last "$f05")" ] || fail "os PRs não se sobrepõem no tempo"
echo "PRs #1 e #2: o primeiro commit de cada um é anterior ao último do outro"

printf '\nFLUXO DO AVALIADOR APROVADO\nProduto no ar em %s\n' "$url"
