# F08: contrato

**Pré-requisitos.** Ambiente de [`EVALUATION.md`](../EVALUATION.md) com F01 a F07 na main e um navegador real. Cada perfil em contexto próprio do navegador. Evidência: screenshot por item, além das respostas HTTP indicadas.

| Item | Procedimento | Esperado |
|---|---|---|
| F08-C01 | Sem login, abrir `/` com um evento à venda e um de lotação 1 já vendido | Ambos listados; o segundo exibe `Ingressos esgotados` e não permite comprar |
| F08-C02 | Criar conta em `/cadastro`, sair, entrar, comprar com `4000000000000001` e abrir `/meus-ingressos` | Evento, status `pendente` e código; tudo sem usar a API diretamente |
| F08-C03 | Como A: criar pela interface, abrir a página de gestão, copiar a URL, abrir em outra aba, editar, publicar, fazer check-in, ver o painel e cancelar | Todas as ações funcionam na mesma URL |
| F08-C04 | Abrir `/organizador` e a URL de gestão de A sem login, como participante e como B; inspecionar texto da página e respostas de rede | Nenhum dado do evento (nome, números, ingressos); o ID na URL não conta |
| F08-C05 | Dois participantes com uma compra cada; abrir `/meus-ingressos` em ambos; sair e reabrir | Cada um vê só o seu; após sair, pede login |
| F08-C06 | Criar rascunho e abrir `/` sem login; publicar e recarregar | Ausente; presente |
| F08-C07 | Comprar com 0001 e recarregar "Meus ingressos" por 5 s. Com a página de compra aberta, esgotar o evento por fora e tentar comprar | `pendente` e depois `confirmado` em até 5 s; a tentativa exibe `Ingressos esgotados` |
| F08-C08 | Abrir a gestão de um evento, vender por fora, e só então cancelar por essa página sem recarregar; abrir `/` | Cancelamento funciona; página sem edição; evento fora da vitrine |
| F08-C09 | Na gestão, informar os códigos que produzem cada situação de R10 | As cinco mensagens, exatas |
| F08-C10 | Comparar o painel da página com `GET .../dashboard` em evento com vendas a R$ 100,00, 100,00 e 150,00 | Números iguais; receita `R$ 350,00` |
| F08-C11 | Cartão com 15 dígitos, data passada, lotação abaixo das ocupadas, pela interface | Mensagem de erro visível; nada persistido |
| F08-C12 | Clone limpo da main em pasta vazia; executar os passos 1 a 17 do Fluxo do avaliador em `docs/brief.md`, na ordem e nos tempos indicados | Todos os resultados descritos no enunciado |
| F08-C13 | `./scripts/gate.sh` | Sai com 0 |

## Mapeamento
| Critério | Itens |
|---|---|
| AC-F08-01 | F08-C01 |
| AC-F08-02 | F08-C02, F08-C11 |
| AC-F08-03 | F08-C03 |
| AC-F08-04 | F08-C04 |
| XF-21 | F08-C02, F08-C05 |
| XF-22 | F08-C04, F08-C06 |
| XF-23 | F08-C07 |
| XF-24 | F08-C08 |
| XF-25 | F08-C09 |
| XF-26 | F08-C10 |
| XF-29 | F08-C12 |

**Veredito.** PASS, BLOCK e FAIL conforme [`EVALUATION.md`](../EVALUATION.md).
