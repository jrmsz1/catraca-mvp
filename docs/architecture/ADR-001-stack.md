# ADR-001: Stack

**Status.** Aceita. Comprovada na fundação: subida, migração, seed, health e testes.

**Contexto.** A máquina do avaliador tem só Linux ou macOS, Docker, Git e Node.js LTS. O produto precisa subir com um comando.

**Problema.** Escolher ferramentas com poucas peças e garantias transacionais fortes.

**Alternativas.** NestJS (estrutura pronta, mais peso do que o domínio pede). ORM como Prisma (esconde locks explícitos, que são o centro de R07). SQLite (sem `SKIP LOCKED` nem lock por linha). Vitest (mais uma dependência; o runner do Node basta).

**Decisão.**
- Node.js 26 LTS em container, executando TypeScript diretamente por remoção de tipos. Sem build em API e worker.
- Fastify 5, PostgreSQL 18, driver `pg` com SQL explícito, Vue 3 com Vite, nginx servindo a web e encaminhando `/api`.
- Testes com `node:test`. Tipos verificados por `tsc` e `vue-tsc`.

**Justificativa.** SQL visível torna locks e transições auditáveis. Uma origem única (`localhost:8080`) dispensa CORS e simplifica o cookie.

**Consequências.** TypeScript só com sintaxe removível: sem `enum`, `namespace` ou propriedades de construtor (`erasableSyntaxOnly` garante). Imports usam a extensão `.ts`.

**Riscos.** `vue-tsc` 3.4.1 não funciona com TypeScript 7 (observado nesta fundação), por isso a linha 6 está em uso. Vite está fixado em 8.4.3 porque o registro anunciava 8.4.4 sem o pacote disponível.

**Evidência esperada.** `./scripts/gate.sh` em clone limpo.
