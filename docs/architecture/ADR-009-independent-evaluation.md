# ADR-009: Avaliação independente

**Status.** Aceita no desenho. Não há relatórios, porque não há feature implementada.

**Contexto.** Na primeira tentativa, cada agente declarou a própria parte pronta.

**Problema.** Quem implementa tende a confirmar o que já acredita.

**Alternativas.** Revisão pelo mesmo agente (viés). Só testes automatizados (escritos pelo implementador, com os mesmos pontos cegos).

**Decisão.** O avaliador é uma sessão nova ou um subagente de contexto vazio. Recebe ID, commit e contrato; não recebe conversa nem relato do implementador. Executa cada item e grava um relatório novo, com evidência. Não corrige código.

**Ciclo.** Implementar → avaliar → corrigir → nova avaliação, até o relatório mais recente aprovar todos os itens. Só então `project-state.json` marca a feature como `done`.

**Imutabilidade.** Relatório commitado nunca é alterado. `git log -- <arquivo>` deve listar um único commit.

**Justificativa.** O contrato é escrito antes do código, portanto não descreve o que foi feito, e sim o que foi pedido.

**Consequências.** Contrato ambíguo é defeito do contrato: corrige-se na main, com justificativa, antes de reavaliar.

**Riscos.** Avaliador usar o subagente que herda contexto (fork). Proibido em AGENTS.md.

**Evidência esperada.** Relatórios em `docs/features/<ID>/evaluations/` e Fluxo do avaliador na main ao final.
