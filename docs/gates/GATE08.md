# GATE08: contrato de autenticação (AC-F01-03) e certificação final

**Situação.** Executado em 2026-12-18 e concluído em 2026-12-24. Fechamento publicado em `f3e8cfe`; revisão com regra única em seguida.
**Entrada.** `PASS_GATE07_FULL_FLOW`, com a main em `472e22d` publicada no GitHub.

## Achado

O scrypt deriva a chave com PBKDF2-HMAC-SHA256, e o HMAC troca uma chave com mais de 64 bytes pelo SHA-256 dela (RFC 2104). Quando esse SHA-256 bruto é texto UTF-8 válido, sem nulo e sem `U+FFFD`, ele vira uma segunda senha aceita para a mesma conta. Em `472e22d`, pela API: conta cadastrada com a senha longa entrava com a gêmea (`200` e cookie) e vice-versa. A chance de uma senha longa ter gêmea é de cerca de 1 em 121 milhões, mas um par é encontrado por busca em segundos.

AC-F01-03: "Entrar com credencial válida cria sessão; inválida responde 401 sem revelar qual campo errou". A gêmea não é a credencial cadastrada, então `472e22d` **falha** nesse critério. A rodada 06 de F01 tinha reproduzido e deixado a decisão ao operador.

## Correção

| Commit | Conteúdo |
|---|---|
| `d657199` | Cadastro recusa (`422`) a senha longa que tem gêmea; login com ela responde `401` |
| `7c5d60b` | Coluna `users.password_rule` (migração `0003`): `1` para contas novas, `0` para as que já existiam, que mantêm o login anterior |
| `96bc099` | Estado de F01 em avaliação |

A primeira versão deixava sem acesso uma conta antiga cadastrada com senha longa que tem gêmea. O operador escolheu manter a compatibilidade (alternativa B) e registrar o risco. Algoritmo, formato `scrypt$...` e senhas longas sem gêmea não mudaram.

Avaliação independente: [rodada 07, PASS](../features/F01/evaluations/2026-12-24-07.md) no commit `96bc099`, com a migração aplicada sobre um banco criado por `472e22d`. Antes dela, o gate completo de `96bc099` passou (`GATE APROVADO`, 372 s).

## Revisão: regra única

Sem dados reais a preservar, a exceção para contas com `password_rule` 0 foi retirada a pedido do operador (alternativa A). A regra da senha longa vale para todas as contas, e AC-F01-03 passa a valer sem exceção: cada chave aceita uma única senha válida. Fecha também o caso em que, em `f3e8cfe`, a senha longa entrava numa conta cadastrada com a string curta gêmea e regra 0.

| Commit | Conteúdo |
|---|---|
| `1c438ae` | Login recusa a senha longa com gêmea em qualquer conta; migração `0004` remove `users.password_rule`. A `0003` fica como foi aplicada |
| `c9b2879` | Estado de F01 em avaliação |

Avaliação independente: [rodada 08, PASS](../features/F01/evaluations/2026-12-24-08.md) no commit `c9b2879`, com as migrações aplicadas sobre bancos criados por `472e22d` e por `f3e8cfe`. Integrado em `50ca568`.

## Ocorrências de ambiente

- Com pouca memória livre no Windows (0,8 GB), o primeiro gate foi interrompido antes de qualquer teste e refeito depois.
- Após reinicializações, o relógio do WSL voltou a oscilar (monotônico cerca de 2,7% lento, ajustes a cada 30 s). Com autorização, o `systemd-timesyncd` do Ubuntu ficou parado durante as execuções e foi religado ao final; testes, limites e latências não mudaram. Maior confirmação rápida medida no gate: 4,3 s.
- Na revisão, o gate rodou com o `systemd-timesyncd` ligado: 12 saltos de relógio e monotônico cerca de 0,26% lento, o que encurta em cerca de 11 ms uma medida de 4,2 s. Maior confirmação rápida: 4,2 s.

## Limitações conhecidas

- Conta criada antes da regra com senha longa que tem gêmea deixa de entrar com a senha longa e só entra pela string curta equivalente, que é o SHA-256 bruto da senha e ninguém digita; sem redefinição de senha no produto, fica na prática sem acesso, como as contas com nulo ou Unicode inválido no reparo do GATE07. Aceito pelo operador por não haver dados reais. Num banco novo, como o do Fluxo do avaliador, não há conta assim.
- Continuam valendo as limitações do [GATE07](GATE07.md), exceto a da senha longa, tratada aqui.
