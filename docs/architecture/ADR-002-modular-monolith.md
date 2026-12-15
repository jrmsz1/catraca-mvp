# ADR-002: Monólito modular

**Status.** Aceita. A fronteira entre módulos será comprovada feature a feature.

**Contexto.** Oito features compartilham evento e ingresso, e as falhas da primeira tentativa surgiram nas fronteiras.

**Problema.** Isolar o trabalho dos agentes sem separar dados que precisam mudar na mesma transação.

**Alternativas.** Microsserviços (exigiriam consistência distribuída para R07 e R11). Monólito sem módulos (conflitos constantes entre agentes).

**Decisão.** Um banco e um código. Módulos em `apps/api/src/<módulo>`, cada um com dono único. O worker (`apps/worker`) é outro processo do mesmo monólito e importa o código de `@catraca/api`; não tem regra própria.

**Justificativa.** Transações locais resolvem lotação e cancelamento. O dono único evita duas versões da mesma regra.

**Consequências.** Uma feature usa outra por função exportada ou rota, nunca por escrita direta na tabela alheia. A tabela Consumes/Provides do PRD é a lista de permissões.

**Riscos.** Importação indevida entre módulos. Mitigação: o avaliador confere o diff contra a tabela.

**Evidência esperada.** Contratos cross-feature XF-01 a XF-29.
