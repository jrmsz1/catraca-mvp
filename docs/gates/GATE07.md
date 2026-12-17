# GATE07: Web Experience (F08) e certificação final (proposta)

**Situação.** Proposta. Só começa com autorização do operador.
**Entrada.** `PASS_GATE06`, com a main certificada em `project-state.json`.
**Escopo.** F08, em `feature/F08-web-experience` e worktree próprio, com `.env` próprio. Última feature do MVP.
**Autoridade.** `docs/brief.md` (R02, R04, R06, R07, R09, R10, R12, R13 e o Fluxo do avaliador), depois a [spec](../features/F08/spec.md), o [plano](../features/F08/plan.md) e o [contrato](../features/F08/contract.md) de F08.

## Ponto de partida

Todas as regras existem na API e estão aprovadas. F08 só apresenta: se uma tela precisar de regra ou rota nova, parar e relatar. `apps/web` tem hoje apenas a página inicial vazia.

## Decisões do operador antes de começar

| Decisão | Recomendação |
|---|---|
| Publicar no GitHub a main local dos gates 06 e 07 | Autorizar um push sem force no início, e outro no fechamento |
| Senha com caractere nulo no login (F01) | Corrigir no início, em commit próprio, com reavaliação de F01 |
| `GET /api` em HTML e conexões reaproveitadas no nginx | Corrigir junto com a etapa 1, que já altera o `nginx.conf` para as rotas da página |
| Navegador real nos testes | Autorizar a dependência de desenvolvimento, só na imagem de testes |

## Etapas

| Etapa | Entrega | Prova para avançar |
|---|---|---|
| 1 | Roteador, cliente HTTP, sessão; nginx devolve a página em endereço aberto diretamente | 401 leva a `/entrar`; 403 e 404 mostram "Página não encontrada", sem dado |
| 2 | Conversão de reais e de data, sem ponto flutuante e em `America/Sao_Paulo` | `150,00` vira 15000; ida e volta de data |
| 3 | Cadastro, entrada, saída, vitrine, compra e "Meus ingressos" | F08-C01, C02, C05, C07 |
| 4 | Área de organizador: lista, criação e página de gestão com URL estável, edição, publicação, cancelamento, check-in e painel | F08-C03, C04, C06, C08 a C11 |
| 5 | Fluxo do avaliador com navegador real em `tests/evaluator-flow`, dentro do gate | Passos 1 a 16 automáticos, com as esperas do enunciado |
| 6 | Avaliação independente, com screenshot por item | F08-C01 a C13 |
| 7 | Merge, README final, estado final | Todas as features `done`; nenhum critério pendente |
| 8 | Os 18 passos em clone limpo, na ordem e nos tempos do enunciado | XF-29 |

## Cuidados

- Textos e rótulos vêm de `@catraca/contracts`: `Ingressos esgotados` e as cinco mensagens de check-in, exatos.
- A página de gestão não mostra nada do evento, nem o nome, antes da resposta autorizada. O endereço de A aberto por B, participante ou visitante não exibe dado algum.
- Página aberta antes de vendas continua utilizável (passo 12): cada ação usa a resposta da API e recarrega evento e painel.
- Evento cancelado não tem formulário de edição. O campo de check-in pode ficar, com a resposta da API.
- O número do cartão não vai para log, armazenamento do navegador nem endereço.
- Sem `localStorage` para sessão. Sem tempo real: recarregar basta.
- Nenhuma regra refeita na tela: validação local é conveniência.

## Decisão

- **PASS**: F08 aprovada por avaliador de contexto vazio, XF-21 a XF-26 e XF-29 verificados, todas as features `done`, os 18 passos cumpridos em clone limpo e o README com todas as seções do Entregável.
- **BLOCK**: avaliação independente impossível, item não executado ou passo do fluxo não reproduzível.
- **FAIL**: dado de evento alheio exibido, regra alterada para a tela passar, relatório editado ou conclusão declarada sem prova.
