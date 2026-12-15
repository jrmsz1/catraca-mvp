-- Ingresso utilizado pode ser estornado depois (histórico preservado), mas ingresso que não está
-- confirmado não pode passar a utilizado. A regra de 0001 aceitava a marcação em ingresso já estornado.
CREATE OR REPLACE FUNCTION guard_ticket_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN (
    ('pending', 'confirmed'), ('pending', 'declined'), ('pending', 'cancelled'), ('confirmed', 'refunded')
  ) THEN
    RAISE EXCEPTION 'transição de ingresso inválida: % -> %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.event_id, NEW.code, NEW.channel, NEW.buyer_email, NEW.price_cents)
     IS DISTINCT FROM (OLD.event_id, OLD.code, OLD.channel, OLD.buyer_email, OLD.price_cents)
     OR NEW.participant_id IS DISTINCT FROM OLD.participant_id THEN
    RAISE EXCEPTION 'dados da compra são imutáveis' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.checked_in_at IS DISTINCT FROM OLD.checked_in_at THEN
    IF OLD.checked_in_at IS NOT NULL THEN
      RAISE EXCEPTION 'check-in não pode ser refeito nem desfeito' USING ERRCODE = 'check_violation';
    END IF;
    IF OLD.status <> 'confirmed' OR NEW.status <> 'confirmed' THEN
      RAISE EXCEPTION 'check-in exige ingresso confirmado' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
