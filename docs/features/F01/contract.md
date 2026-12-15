# F01: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md). Use um e-mail novo em `$E` (ex.: `E=nova-$(date +%s)@example.com`).

| Item | Procedimento | Esperado |
|---|---|---|
| F01-C01 | `curl -i -c n.txt -H 'Content-Type: application/json' -d "{\"name\":\"Nova\",\"email\":\"$E\",\"password\":\"senha-nova-1\"}" $BASE/api/auth/signup`, depois `req n.txt GET /api/auth/me` | 201 com `role` `participant` e cookie `HttpOnly`; `me` responde 200 com o mesmo e-mail |
| F01-C02 | Cadastro com `"role":"organizer"` e e-mail novo; repetir C01 com o mesmo e-mail; `sql "select role,count(*) from users group by 1"` | Criado como `participant`; repetição 409 `email_taken`; organizadores continuam 2 |
| F01-C03 | `login` com senha certa, senha errada e e-mail inexistente | 200; 401 `invalid_credentials`; 401 com corpo idêntico |
| F01-C04 | Copiar `n.txt` para `velho.txt`; `req n.txt POST /api/auth/logout`; `req velho.txt GET /api/auth/me` | 204; depois 401 `unauthorized`, mesmo com o cookie antigo |
| F01-C05 | `sql "select password_hash from users"` e `sql "select token_hash from sessions"` | Senhas no formato `scrypt$...`; nenhum token igual ao valor dos cookies |
| F01-C06 | `./scripts/gate.sh` | Sai com 0 |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F01-01 | F01-C01 |
| AC-F01-02 | F01-C02 |
| AC-F01-03 | F01-C03 |
| AC-F01-04 | F01-C04 |
| AC-F01-05 | F01-C05 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md). As arestas que saem de F01 são verificadas nos contratos das consumidoras.
