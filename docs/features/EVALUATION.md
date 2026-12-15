# Procedimento de avaliação

Vale para todos os contratos. O avaliador não conversa com o implementador nem usa o relato dele como prova.

## Entrada

ID da feature, SHA do commit e `docs/features/<ID>/contract.md`. Nada além disso é necessário.

## Ambiente

Shell Bash, a partir da raiz, com a árvore limpa no commit avaliado:

```bash
git status --porcelain        # vazio
./scripts/down.sh --purge     # só em ambiente de avaliação: apaga os dados locais
./scripts/up.sh
BASE=http://localhost:$(docker compose port web 80 | sed 's/.*://')
KEY=catraca-parceiro-local

login() { # login <arquivo-cookie> <email> <senha>
  curl -s -o /dev/null -w '%{http_code}\n' -c "$1" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$2\",\"password\":\"$3\"}" "$BASE/api/auth/login"; }
login a.txt organizador-a@catraca.local organizador-a-123
login b.txt organizador-b@catraca.local organizador-b-123
login p.txt participante@catraca.local participante-123

req() { # req <cookie> <método> <rota> [json]: imprime corpo e status
  curl -s -w '\n%{http_code}\n' -b "$1" -X "$2" ${4:+-H 'Content-Type: application/json' -d "$4"} "$BASE$3"; }
anon() { req /dev/null "$@"; }
sql() { docker compose exec -T db psql -U catraca -tA -c "$1"; }
evento() { # evento <cookie> <nome> <lotação> <centavos>: cria, publica e imprime o ID
  local id; id=$(req "$1" POST /api/organizer/events "{\"name\":\"$2\",\"venue\":\"Bar\",\"startsAt\":\"2030-01-15T21:00:00-03:00\",\"capacity\":$3,\"priceCents\":$4}" | grep -o 'evt_[a-z0-9]*' | head -1)
  req "$1" POST "/api/organizer/events/$id/publish" >/dev/null; echo "$id"; }
```

Avaliações simultâneas usam clones diferentes, cada um com o próprio `.env` (`COMPOSE_PROJECT_NAME` e `CATRACA_PORT`).

Salve os cookies fora do repositório. O login exige F01; `evento` exige F02.

## Veredito por item

- **PASS**: o resultado observado é exatamente o esperado, com evidência anexada.
- **FAIL**: o item foi executado e o resultado diverge.
- **BLOCK**: o item não pôde ser executado (ambiente, dependência ausente). Nunca vira PASS por suposição.

A feature é PASS somente com todos os itens PASS. Qualquer FAIL torna a feature FAIL; sem FAIL e com algum BLOCK, BLOCK.

## Relatório

Um arquivo novo por avaliação: `docs/features/<ID>/evaluations/AAAA-MM-DD-NN.md`. Depois de commitado, não é alterado; reavaliação gera outro arquivo.

```markdown
# Avaliação <ID>, rodada NN
- Data:
- Commit avaliado: <SHA completo>
- Ferramenta e modelo:
- Agente avaliador (contexto separado do implementador):
- Veredito: PASS | BLOCK | FAIL

| Item | Veredito | Evidência |
|---|---|---|
| Fxx-C01 | | comando e saída, resposta HTTP ou screenshot |

## Conclusão
```

Conferência de imutabilidade, que deve listar um único commit:

```bash
git log --format="%h %ad" --date=iso -- docs/features/<ID>/evaluations/<arquivo>.md
```
