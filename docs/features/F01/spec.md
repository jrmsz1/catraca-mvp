# F01 Identity & Access: spec

**Objetivo.** Identificar participante e organizador e oferecer às demais features uma única forma de autorizar.
**Regras.** R13. **Dependências.** Fundação (`identity/secrets.ts`, tabelas `users` e `sessions`).

## Responsabilidades e limites
Cadastro de participante, entrada, saída, sessão atual e guardas de perfil. Fora: posse de evento (F02), chave de parceiro (F07), telas (F08).

## Domínio
`users.role` é `participant` ou `organizer`. A sessão é um token aleatório de 32 bytes; o banco guarda só o SHA-256. Validade de 7 dias.

## API
| Rota | Entrada | Sucesso | Erros |
|---|---|---|---|
| `POST /api/auth/signup` | `name`, `email`, `password` (mín. 8) | 201 `{id,name,email,role}` e cookie | 422 `invalid_request`, 409 `email_taken` |
| `POST /api/auth/login` | `email`, `password` | 200, mesmo corpo e cookie | 422, 401 `invalid_credentials` |
| `POST /api/auth/logout` | — | 204, cookie expirado | — |
| `GET /api/auth/me` | cookie | 200, mesmo corpo | 401 `unauthorized` |

Cookie `catraca_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`. Sem `Secure`, porque o produto roda em HTTP local.
Guardas para outras features: `requireParticipant` e `requireOrganizer`. Sem sessão, 401 `unauthorized`; perfil errado, 403 `forbidden`.

## Estados
Sessão: ativa → encerrada (linha removida) ou expirada (`expires_at`). Não há reativação.

## Validações e erros
E-mail normalizado com `trim` e minúsculas. Corpo com `role` é aceito, mas o campo é ignorado. A senha é usada exatamente como digitada, sem `trim` nem normalização. Com caractere nulo (`U+0000`), surrogate isolado ou `U+FFFD`, o cadastro responde 422 e o login, 401: o scrypt não distingue `senha` de `senha` seguida de nulos, nem um desses caracteres inválidos de outro. Pelo mesmo motivo, senha de mais de 64 bytes cujo SHA-256 bruto é texto UTF-8 válido, sem nulo nem `U+FFFD` (cerca de 1 em 120 milhões), responde 422 no cadastro e 401 no login de conta com `password_rule` 1: o HMAC dentro do scrypt (RFC 2104) usa esse SHA-256 no lugar da senha, e as duas strings dariam a mesma chave. A string curta continua aceita. Todo erro da API interna tem o formato `{"error":"codigo"}`.

## Segurança
**Credenciais anteriores à regra da senha longa.** `users.password_rule` (migração `0003`) é 1 em toda conta criada depois dela, e 0 nas que já existiam. O hash de uma conta 0 não diz se a senha cadastrada foi a longa ou o SHA-256 dela, então essas contas continuam aceitando as duas, como antes: não perdem acesso. Só uma conta cadastrada de propósito com uma senha desse tipo é afetada (cerca de 1 em 120 milhões das senhas longas ao acaso), e abri-la pela outra string exige já conhecer a senha ou o seu SHA-256. Antes de o produto receber usuários reais, é preciso uma política de atualização dessas credenciais, por exemplo novo cadastro de senha no próximo acesso.

Senha com scrypt e salt. Login de e-mail inexistente também executa scrypt, para não revelar contas pelo tempo. Rotas que mudam estado aceitam apenas JSON, o que, com `SameSite=Lax`, bloqueia formulário de outro site.

## Concorrência e idempotência
Cadastros simultâneos do mesmo e-mail: a constraint `UNIQUE` decide, e o perdedor recebe 409. Sair sem sessão também responde 204.

## Testes
Unitários de validação; integração das quatro rotas contra PostgreSQL; guarda exercitada com os dois perfis.
