# PRD: Catraca MVP

Fonte de autoridade: [`docs/brief.md`](brief.md) (enunciado oficial). Se este PRD divergir do enunciado, o enunciado vence.
O estado de cada feature está em [`project-state.json`](../project-state.json), não neste documento.

## 1. Visão e problema

A Catraca vende ingressos para eventos pequenos. A primeira tentativa do MVP tinha features corretas isoladamente que falhavam juntas: evento cancelado admitia entrada, estorno contava como receita e um show de 100 lugares vendeu 112. Este MVP recomeça do zero e trata as fronteiras entre features como o principal objeto de especificação e teste.

## 2. Perfis

| Perfil | Pode | Não pode |
|---|---|---|
| Visitante | Ver a vitrine | Comprar; acessar a área de organizador |
| Participante | Criar conta, entrar, sair, comprar, ver os próprios ingressos | Acessar a área de organizador; ver ingressos de outros |
| Organizador (só via seed) | Criar e operar os próprios eventos | Ver ou operar eventos de outro organizador |
| Parceiro (chave de API) | Listar eventos à venda, comprar, consultar ingressos | Qualquer rota fora de `/api/partner` |

## 3. Escopo do MVP

Contas e sessões; ciclo de vida de eventos; venda pela vitrine e pela API de parceiros com lotação garantida; pagamento simulado assíncrono; cancelamento com estorno; check-in; painel; interface web; harness de subida, derrubada, gates e seed.

## 4. Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência pelo participante.
- Atualização em tempo real: recarregar a página basta.
- Tratamento de múltiplos fusos: o produto usa `America/Sao_Paulo`.
- Kafka, RabbitMQ, Redis, Kubernetes, motor de workflow e microsserviços.

## 5. Regras R01–R13

O texto normativo está em [`docs/brief.md`](brief.md). Resumo para navegação:

| Regra | Resumo | Dona |
|---|---|---|
| R01 | Dados do evento; início no futuro ao criar **e ao editar** | F02 |
| R02 | Nasce rascunho; só publicado e não cancelado aparece e vende | F02 |
| R03 | Lotação nunca abaixo das vagas ocupadas; preço novo só vale depois | F02 |
| R04 | Página de gestão com URL própria | F08 |
| R05 | Ocupadas = pendentes + confirmados; disponíveis = lotação − ocupadas; cancelado = 0 | Fundação |
| R06 | Um ingresso por compra; nasce pendente, ocupa vaga, responde sem esperar o gateway | F03 |
| R07 | Sem vaga, recusa; nunca acima da lotação, nem com simultaneidade | F03 |
| R08 | Aprovado confirma; recusado libera a vaga | F03 |
| R09 | Código único; "Meus ingressos" mostra evento, status e código | F03 |
| R10 | Cinco mensagens de check-in em ordem | F05 |
| R11 | Cancelar evento **publicado**; irreversível; efeitos em até 10 s; resposta tardia não muda status | F04 |
| R12 | Definições do painel | F06 |
| R13 | Isolamento entre organizadores e entre perfis | F01 |

### Interpretações registradas

| ID | Ponto | Decisão |
|---|---|---|
| I1 | Rascunho pode ser cancelado? | Não. R11 fala em "evento publicado". Resposta 409 |
| I2 | Evento publicado com início já passado vende? | Sim. O enunciado só condiciona a venda ao status (R02) |
| I3 | Evento com início passado pode ser editado? | Só informando nova data futura (R01 vale ao editar) |
| I4 | Evento esgotado sai da listagem do parceiro? | Não. Aparece com `availableSeats` 0 (passo 6 do fluxo) |
| I5 | Evento de outro organizador | 404, sem revelar que existe |
| I6 | Organizador pode comprar? | Não. R06 atribui a compra ao participante ou ao parceiro |
| I7 | Aprovação em até 5 s com gateway de 2 a 5 s | A latência rápida é sorteada entre 2 e 4 s, dentro da faixa, com folga para o worker. A lenta, entre 30 e 38 s |

## 6. Catálogo de features

| ID | Feature | Wave | Depende de |
|---|---|---|---|
| F01 | Identity & Access | 1 | nenhuma |
| F02 | Event Lifecycle | 2 | F01 |
| F03 | Ticket Inventory & Payment Saga | 3 | F01, F02 |
| F04 | Cancellation & Refund | 4 | F01, F02, F03 |
| F05 | Check-in | 5 | F01, F02, F03, F04 |
| F07 | Partner API | 5 | F02, F03, F04 |
| F06 | Dashboard | 6 | F01, F02, F03, F04, F05 |
| F08 | Web Experience | 7 | F01, F02, F03, F04, F05, F06 |

## 7. Consumes / Provides

A fundação (Wave 0) provê a todas: esquema do banco, `withTransaction`, `lockEvent`, `countOccupiedSeats`, `availableSeats`, `newId`, funções de hash, `@catraca/contracts` e harness.

| ID | Provê | Consome | Modifica | Só consulta | Emite / consome | Invariantes |
|---|---|---|---|---|---|---|
| F01 | `/api/auth/*`; `requireParticipant`, `requireOrganizer` | Fundação | users, sessions | — | — | Cadastro só cria participante; senha só como hash |
| F02 | `/api/organizer/events`, `/api/events`; `getOwnedEvent`, `lockOwnedEvent`, `listOnSaleEvents` | F01: guardas | events | tickets (via `countOccupiedSeats`) | — | Data futura; lotação ≥ ocupadas; cancelado não é editado |
| F03 | `purchaseTicket`, `getTicketView`, `getTicketViewByCode`, `/api/events/:id/purchases`, `/api/me/tickets`; consumidor da Outbox e Saga | F01: `requireParticipant`. F02: status, preço e lotação | tickets, purchase_sagas, payment_attempts, outbox_events | events | Emite e consome `PaymentRequested` | Ocupadas ≤ lotação; compra ⇒ solicitação durável; transições válidas |
| F04 | `cancelEvent`, `/api/organizer/events/:id/cancel` | F01: guarda. F02: `getOwnedEvent`. F03: transições de ingresso e Saga | events, tickets, purchase_sagas | — | — | Cancelamento terminal; nenhum pendente ou confirmado após o commit |
| F05 | `checkInTicket`, `/api/organizer/events/:id/checkins` | F01: guarda. F02: `lockOwnedEvent`. F03: `getTicketViewByCode`. F04: estado cancelado | tickets (`checked_in_at`) | events | — | Um código admite no máximo uma entrada |
| F06 | `getDashboard`, `/api/organizer/events/:id/dashboard` | F01: guarda. F02: `getOwnedEvent`. F03: ingressos e preço histórico. F04: estornados. F05: `checked_in_at` | — | events, tickets | — | Única fórmula de receita |
| F07 | `/api/partner/*` | F02: `listOnSaleEvents`. F03: `purchaseTicket`, `getTicketView`. F04: estado cancelado | — (compra só via F03) | partner_api_keys, events, tickets | — | Contrato fixo; precedência 401, 422, 404, 409 |
| F08 | Páginas web | F01 a F06: rotas HTTP | — | — | — | Nenhuma regra de negócio na interface |

Regras críticas com dono único: contagem de vagas (fundação), compra (F03), interpretação do status do ingresso (F03), receita (F06).

## 8. Grafo de dependências

Aresta `A → B`: B consome A. Todas as 24 arestas:

```mermaid
flowchart TD
  F01 --> F02 & F03 & F04 & F05 & F06 & F08
  F02 --> F03 & F04 & F05 & F06 & F07 & F08
  F03 --> F04 & F05 & F06 & F07 & F08
  F04 --> F05 & F06 & F07 & F08
  F05 --> F06 & F08
  F06 --> F08
```

**Ciclo evitado.** R03 faz F02 depender das vagas ocupadas, e F03 depende de F02. A contagem e o lock do evento ficam na fundação (`apps/api/src/tickets/occupancy.ts`), e ambas consomem dali. O efeito com compras reais é verificado em XF-04.

**F05 e F07** não têm aresta entre si: ambas usam o `TicketView` de F03. O encontro das duas é verificado em XF-27 depois do merge.

## 9. Waves

| Wave | Conteúdo | Motivo |
|---|---|---|
| 0 | Fundação | Banco, contratos, harness, seed |
| 1 | F01 | Guardas usadas por quase todas |
| 2 | F02 | Evento é pré-requisito da venda |
| 3 | F03 | Núcleo transacional |
| 4 | F04 | Altera estados criados por F03 |
| **5** | **F05 + F07 em paralelo** | Todas as dependências satisfeitas; nenhuma consome a outra |
| 6 | F06 | Conta check-ins (F05), portanto não cabe na Wave 5 |
| 7 | F08 | Exibe o painel (F06) |

Protocolo da wave paralela: [ADR-008](architecture/ADR-008-agent-parallelism.md).

## 10. Critérios de aceite por feature

| ID | Regras | Critério |
|---|---|---|
| AC-F01-01 | R13 | Visitante cria conta de participante com nome, e-mail e senha, e fica autenticado |
| AC-F01-02 | R13 | Cadastro nunca cria organizador, mesmo que o corpo peça; e-mail repetido é recusado |
| AC-F01-03 | R13 | Entrar com credencial válida cria sessão; inválida responde 401 sem revelar qual campo errou |
| AC-F01-04 | R13 | Sair invalida a sessão no servidor |
| AC-F01-05 | R13 | Senha e token de sessão são persistidos somente como hash |
| AC-F02-01 | R01, R02 | Organizador cria evento válido, que nasce rascunho |
| AC-F02-02 | R01 | Nome, local, lotação < 1, preço ≤ 0 ou início no passado são recusados, ao criar e ao editar |
| AC-F02-03 | R02 | Publicar torna o evento visível na vitrine; rascunho não aparece nem por ID |
| AC-F02-04 | R03 | Lotação abaixo das vagas ocupadas é recusada; igual ou acima é aceita |
| AC-F02-05 | R03 | Alterar o preço não modifica ingressos existentes |
| AC-F03-01 | R06 | Compra responde 202 com ingresso pendente em menos de 1 s, sem esperar o gateway |
| AC-F03-02 | R05, R07 | Pendente ocupa vaga; sem vaga a compra é recusada com `sold_out` |
| AC-F03-03 | R07 | 30 compras simultâneas em 5 vagas resultam em exatamente 5 ingressos, em rodadas repetidas |
| AC-F03-04 | R08 | Final 0001 confirma em até 5 s, mesmo com pagamentos lentos em andamento |
| AC-F03-05 | R08 | Recusa leva a recusado e libera a vaga; cada final de cartão segue a tabela do gateway |
| AC-F03-06 | R06 | Cartão fora de 16 dígitos é rejeitado sem criar ingresso; o número completo nunca é persistido |
| AC-F03-07 | R06 | Compra, Saga e Outbox são persistidas juntas ou nenhuma é |
| AC-F03-08 | R08 | Worker interrompido e reiniciado conclui os pagamentos sem perda |
| AC-F03-09 | R08 | Entrega duplicada e lease expirado não duplicam cobrança nem transição |
| AC-F03-10 | R09 | Cada ingresso tem código único; o participante lista evento, status e código dos seus |
| AC-F04-01 | R11 | Cancelar evento publicado leva confirmados a estornado e pendentes a cancelado em até 10 s |
| AC-F04-02 | R11 | Rascunho não pode ser cancelado; cancelar de novo não produz novo efeito |
| AC-F04-03 | R11 | Evento cancelado não é editado nem republicado e não vende |
| AC-F04-04 | R11 | Aprovação ou recusa posterior ao cancelamento não muda o status do ingresso |
| AC-F04-05 | R11 | Compra e cancelamento simultâneos nunca deixam ingresso pendente ou confirmado em evento cancelado |
| AC-F05-01 | R10 | Cada uma das cinco situações responde a mensagem exata |
| AC-F05-02 | R10 | Com várias situações verdadeiras, vence a primeira da lista |
| AC-F05-03 | R10 | Check-ins simultâneos do mesmo código liberam exatamente uma entrada |
| AC-F06-01 | R12, R05 | Os seis números seguem as definições de R12 |
| AC-F06-02 | R12, R03 | Receita soma o preço pago em cada compra, não o preço atual |
| AC-F07-01 | R02 | Listagem devolve somente eventos à venda, com os cinco campos do contrato |
| AC-F07-02 | R06 | Compra responde 202 com `ticketId`, `code` e `status` pendente |
| AC-F07-03 | R07 | Erros seguem a precedência 401, 422, 404, 409, inclusive com várias condições verdadeiras |
| AC-F07-04 | R09 | Consulta devolve ingresso de qualquer canal com os cinco campos; inexistente responde 404 |
| AC-F07-05 | R13 | Sem chave ou com chave inválida, as três rotas respondem 401 `unauthorized` |
| AC-F08-01 | R02, R07 | Vitrine pública lista eventos à venda e exibe `Ingressos esgotados` quando não há vaga |
| AC-F08-02 | R06, R09 | Participante cria conta, entra, sai, compra e vê "Meus ingressos" pela interface |
| AC-F08-03 | R04 | Página de gestão com URL própria permite editar, publicar, cancelar, fazer check-in e ver o painel |
| AC-F08-04 | R13 | Área de organizador fica inacessível a visitante, participante e outro organizador, inclusive por URL direta |

## 11. Critérios cross-feature

Cada aresta do grafo tem ao menos um critério. As linhas com `×` não são arestas: cobrem encontros entre features sem dependência direta.

| ID | Aresta | Regras | Critério | Contrato |
|---|---|---|---|---|
| XF-01 | F01→F02 | R13 | Organizador A cria e lista seus eventos; B recebe 404 no evento de A e não o vê na lista; participante 403; visitante 401 | F02 |
| XF-02 | F01→F03 | R06, R13 | A compra web pertence ao participante da sessão; visitante recebe 401 e organizador 403 | F03 |
| XF-03 | F02→F03 | R02, R03 | Rascunho recusa compra, publicado aceita, e o ingresso guarda o preço vigente na compra | F03 |
| XF-04 | F02→F03 | R03 | Com compras reais, reduzir a lotação abaixo das ocupadas é recusado e aumentar libera vagas | F03 |
| XF-05 | F01→F04 | R11, R13 | Somente o dono cancela; B recebe 404 e nada muda | F04 |
| XF-06 | F02→F04 | R02, R11 | Cancelado sai da vitrine, e editar ou publicar responde 409 | F04 |
| XF-07 | F03→F04 | R08, R11 | Cancelar durante pagamento lento: pendente vira cancelado, confirmado vira estornado, e nada muda após a resposta tardia | F04 |
| XF-08 | F01→F05 | R10, R13 | B não faz check-in em evento de A (404); participante recebe 403 | F05 |
| XF-09 | F02→F05 | R10 | Código de outro evento responde `Ingresso inválido para este evento` | F05 |
| XF-10 | F03→F05 | R08, R10 | Pendente e recusado respondem `Ingresso não confirmado`; só confirmado entra | F05 |
| XF-11 | F04→F05 | R10, R11 | Ingresso estornado de evento cancelado responde `Evento cancelado` | F05 |
| XF-12 | F01→F06 | R12, R13 | Painel de evento alheio responde 404; participante 403 | F06 |
| XF-13 | F02→F06 | R03, R12 | Aumentar lotação muda vagas disponíveis; mudar preço não muda a receita já obtida | F06 |
| XF-14 | F03→F06 | R05, R12 | Painel reflete pendente, confirmado e recusado de compras reais | F06 |
| XF-15 | F04→F06 | R11, R12 | Após cancelar, tudo é zero exceto estornados; estorno não é receita | F06 |
| XF-16 | F05→F06 | R10, R12 | Check-in incrementa só o contador de check-ins | F06 |
| XF-17 | F02→F07 | R02 | Rascunho ausente da listagem; publicado presente com preço e vagas corretos | F07 |
| XF-18 | F03→F07 | R05, R07 | Vitrine e parceiro disputam a mesma lotação; 30 compras simultâneas em 5 vagas dão 5 respostas 202 e 25 respostas 409, em duas rodadas | F07 |
| XF-19 | F03→F07 | R08 | Consulta do parceiro acompanha pendente até confirmado ou recusado, inclusive de ingresso da vitrine | F07 |
| XF-20 | F04→F07 | R11 | Cancelado sai da listagem, compra responde 404 `event_not_available`, e ingressos aparecem estornados ou cancelados | F07 |
| XF-21 | F01→F08 | R09, R13 | Cadastro, entrada e saída pela interface; cada participante vê só os próprios ingressos | F08 |
| XF-22 | F02→F08 | R02, R04, R13 | Vitrine reflete publicação; a URL de gestão de A não exibe dado algum a B, participante ou visitante | F08 |
| XF-23 | F03→F08 | R06, R07, R08 | Compra aparece pendente e, ao recarregar em até 5 s, confirmada; sem vaga exibe `Ingressos esgotados` | F08 |
| XF-24 | F04→F08 | R04, R11 | Cancelar pela página tira o evento da vitrine e remove a edição | F08 |
| XF-25 | F05→F08 | R04, R10 | A página exibe a mensagem exata de cada situação | F08 |
| XF-26 | F06→F08 | R04, R12 | Os números da página são os da API, com receita em reais | F08 |
| XF-27 | F05×F07 | R10 | Ingresso vendido pelo parceiro faz check-in e a consulta passa a mostrar `checkedIn` verdadeiro | F07 |
| XF-28 | F06×F07 | R12 | Vendas do parceiro contam no painel como as da vitrine | F06 |
| XF-29 | F07×F08 | R01–R13 | O Fluxo do avaliador, passos 1 a 17, passa na main a partir de um clone limpo | F08 |

## 12. Matriz de rastreabilidade

| Regra | Critérios de feature | Critérios cross-feature |
|---|---|---|
| R01 | AC-F02-01, AC-F02-02 | XF-29 |
| R02 | AC-F02-01, AC-F02-03, AC-F07-01, AC-F08-01 | XF-03, XF-06, XF-17, XF-22 |
| R03 | AC-F02-04, AC-F02-05, AC-F06-02 | XF-03, XF-04, XF-13 |
| R04 | AC-F08-03 | XF-22, XF-24, XF-25, XF-26 |
| R05 | AC-F03-02, AC-F06-01 | XF-14, XF-18 |
| R06 | AC-F03-01, AC-F03-06, AC-F03-07, AC-F07-02, AC-F08-02 | XF-02, XF-23 |
| R07 | AC-F03-02, AC-F03-03, AC-F07-03, AC-F08-01 | XF-18, XF-23 |
| R08 | AC-F03-04, AC-F03-05, AC-F03-08, AC-F03-09 | XF-07, XF-10, XF-19, XF-23 |
| R09 | AC-F03-10, AC-F07-04, AC-F08-02 | XF-21 |
| R10 | AC-F05-01, AC-F05-02, AC-F05-03 | XF-08, XF-09, XF-10, XF-11, XF-16, XF-25, XF-27 |
| R11 | AC-F04-01, AC-F04-02, AC-F04-03, AC-F04-04, AC-F04-05 | XF-05, XF-06, XF-07, XF-11, XF-15, XF-20, XF-24 |
| R12 | AC-F06-01, AC-F06-02 | XF-12, XF-13, XF-14, XF-15, XF-16, XF-26, XF-28 |
| R13 | AC-F01-01, AC-F01-02, AC-F01-03, AC-F01-04, AC-F01-05, AC-F07-05, AC-F08-04 | XF-01, XF-02, XF-05, XF-08, XF-12, XF-21, XF-22 |

## 13. Riscos

| Risco | Efeito | Mitigação | Prova |
|---|---|---|---|
| Contar vagas com snapshot antigo | Venda acima da lotação | Lock do evento e contagem em comandos separados (ADR-003) | F03-C03, F07-C09 |
| Latência de 2 a 5 s e limite de 5 s | Confirmação atrasada | Sorteio até 4 s e polling curto (I7) | F03-C04 |
| Pagamento lento bloquear rápido | Idem | Espera é `due_at` no banco, não processo ocupado (ADR-007) | F03-C04 |
| Resposta tardia reverter cancelamento | Viola R11 | Transição condicional e trigger no banco | F04-C04 |
| Features da wave paralela divergirem | Regressão no merge | Contratos congelados e XF-27 após o merge | F07-C12 |
| F08 tardia concentrar a integração | Descoberta tardia de falhas | Contratos HTTP avaliados antes; fluxo completo em F08 | F08-C12 |

## 14. Critérios de integração

Uma feature só entra na main quando: o gate passa na branch atualizada com a main; o relatório independente mais recente aprova todos os itens; o gate passa de novo na main após o merge. Após o último merge, o Fluxo do avaliador roda inteiro a partir de um clone limpo (XF-29).

## 15. Avaliação independente

Quem implementa não avalia. O avaliador é um agente de contexto vazio que recebe o ID da feature, o commit e o contrato. Procedimento, formato do relatório e vereditos: [`docs/features/EVALUATION.md`](features/EVALUATION.md). Justificativa: [ADR-009](architecture/ADR-009-independent-evaluation.md).
