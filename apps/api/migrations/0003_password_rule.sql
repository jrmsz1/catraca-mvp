-- Senha de mais de 64 bytes cujo SHA-256 é texto aceito dá a mesma chave que esse texto: o HMAC (RFC 2104)
-- usado pelo scrypt troca chave longa pelo seu hash. Conta nova é cadastrada sem essa ambiguidade (regra 1).
-- Conta anterior (regra 0) não pode ser classificada sem a senha: continua entrando como antes. Risco em
-- docs/features/F01/spec.md.
ALTER TABLE users ADD COLUMN password_rule smallint NOT NULL DEFAULT 0 CHECK (password_rule IN (0, 1));
ALTER TABLE users ALTER COLUMN password_rule SET DEFAULT 1;
