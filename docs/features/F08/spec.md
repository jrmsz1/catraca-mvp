# F08 Web Experience: spec

**Objetivo.** Permitir que visitante, participante e organizador façam tudo que o enunciado pede pelo navegador.
**Regras.** R02, R04, R06, R07, R09, R10, R12, R13. **Dependências.** F01 a F06, somente por HTTP.

## Responsabilidades e limites
Apresentação e navegação em Vue 3. Nenhuma regra de negócio: a interface mostra o que a API decide. Qualidade visual não é critério. Fora: atualização em tempo real.

## Páginas
| Rota | Conteúdo | Acesso |
|---|---|---|
| `/` | Vitrine; `Ingressos esgotados` no lugar da compra quando `availableSeats` é 0 | Todos |
| `/eventos/:id` | Detalhe e compra com número do cartão | Ver: todos; comprar: participante |
| `/cadastro`, `/entrar` | Cadastro de participante e entrada | Visitante |
| `/meus-ingressos` | Evento, status (rótulo em português) e código | Participante |
| `/organizador` | Lista e criação de eventos | Organizador |
| `/organizador/eventos/:id` | Página de gestão: editar, publicar, cancelar, check-in e painel | Dono |

## Contratos consumidos
Rotas HTTP das specs de F01 a F06. Textos e rótulos vêm de `@catraca/contracts`; nenhum é redigitado.

## Estados e erros
- Compra com 409 `sold_out` exibe `Ingressos esgotados`, mesmo que a página mostrasse vaga.
- 401 leva a `/entrar`; 403 e 404 exibem "Página não encontrada", sem dado do evento.
- Página de gestão aberta antes de vendas ou cancelamento continua utilizável: cada ação usa a resposta da API e recarrega evento e painel (passo 12 do fluxo).
- Evento cancelado: sem formulário de edição, publicação ou cancelamento. O campo de check-in permanece, e a API responde `Evento cancelado`.

## Validações
Preço digitado em reais e convertido para centavos sem ponto flutuante. Data e hora interpretadas em `America/Sao_Paulo`. Validação de tela é conveniência; a da API decide.

## Segurança
A autorização é da API. O roteador apenas evita telas inúteis e não carrega dado antes da resposta autorizada. Nada de sessão em `localStorage`.

## Concorrência e idempotência
Botões ficam desabilitados durante o envio, para evitar compra dupla acidental.

## Testes
Unitários de conversão de moeda e data; fluxo do avaliador automatizado com navegador real em container, em `tests/evaluator-flow`.
