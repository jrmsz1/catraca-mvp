-- A regra da senha longa (docs/features/F01/spec.md) passa a valer para todas as contas, inclusive as anteriores
-- à 0003: a senha longa cujo SHA-256 é texto aceito é recusada no login de qualquer conta. Decisão do GATE08.
ALTER TABLE users DROP COLUMN password_rule;
