-- Modelo inicial. Limites transacionais e ordem de locks: docs/architecture/ADR-003-postgresql-concurrency.md

CREATE TABLE users (
  id            text PRIMARY KEY,
  name          text NOT NULL CHECK (btrim(name) <> ''),
  email         text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND email <> ''),
  password_hash text NOT NULL,
  role          text NOT NULL CHECK (role IN ('participant', 'organizer')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE partner_api_keys (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  key_hash   text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id           text PRIMARY KEY,
  organizer_id text NOT NULL REFERENCES users (id),
  name         text NOT NULL CHECK (btrim(name) <> ''),
  venue        text NOT NULL CHECK (btrim(venue) <> ''),
  starts_at    timestamptz NOT NULL,
  capacity     integer NOT NULL CHECK (capacity >= 1),
  price_cents  integer NOT NULL CHECK (price_cents > 0),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  published_at timestamptz,
  cancelled_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_status_timestamps CHECK (
    (published_at IS NOT NULL) = (status <> 'draft') AND (cancelled_at IS NOT NULL) = (status = 'cancelled')
  )
);
CREATE INDEX events_organizer_idx ON events (organizer_id, created_at);
CREATE INDEX events_on_sale_idx ON events (starts_at) WHERE status = 'published';

CREATE TABLE tickets (
  id             text PRIMARY KEY,
  event_id       text NOT NULL REFERENCES events (id),
  code           text NOT NULL UNIQUE CHECK (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
  channel        text NOT NULL CHECK (channel IN ('web', 'partner')),
  buyer_email    text NOT NULL CHECK (buyer_email <> ''),
  participant_id text REFERENCES users (id),
  price_cents    integer NOT NULL CHECK (price_cents > 0),
  status         text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  checked_in_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tickets_channel_owner CHECK ((channel = 'web') = (participant_id IS NOT NULL)),
  -- Ingresso utilizado pode ser estornado depois, se o evento for cancelado.
  CONSTRAINT tickets_checkin_status CHECK (checked_in_at IS NULL OR status IN ('confirmed', 'refunded'))
);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_participant_idx ON tickets (participant_id, created_at) WHERE participant_id IS NOT NULL;

CREATE TABLE purchase_sagas (
  id           text PRIMARY KEY,
  ticket_id    text NOT NULL UNIQUE REFERENCES tickets (id),
  state        text NOT NULL DEFAULT 'requested'
               CHECK (state IN ('requested', 'processing', 'approved', 'declined', 'cancelled', 'compensated')),
  version      integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  last_error   text,
  -- 'cancelled' fica em aberto até o gateway responder; aprovação tardia leva a 'compensated'.
  CONSTRAINT sagas_completion CHECK (
    CASE WHEN state IN ('requested', 'processing') THEN completed_at IS NULL
         WHEN state IN ('approved', 'declined', 'compensated') THEN completed_at IS NOT NULL
         ELSE true END
  )
);

CREATE TABLE payment_attempts (
  id              text PRIMARY KEY,
  -- Uma cobrança por compra: retry reutiliza a linha, nunca cria outra.
  saga_id         text NOT NULL UNIQUE REFERENCES purchase_sagas (id),
  idempotency_key text NOT NULL UNIQUE,
  planned_outcome text NOT NULL CHECK (planned_outcome IN ('approved', 'declined')),
  status          text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'settled')),
  due_at          timestamptz NOT NULL,
  available_at    timestamptz NOT NULL,
  attempts        integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  completed_at    timestamptz,
  last_error      text,
  CHECK (available_at >= due_at),
  CHECK ((status = 'settled') = (completed_at IS NOT NULL))
);
CREATE INDEX payment_attempts_due_idx ON payment_attempts (available_at) WHERE status = 'scheduled';

CREATE TABLE outbox_events (
  id             text PRIMARY KEY,
  aggregate_type text NOT NULL,
  aggregate_id   text NOT NULL,
  event_type     text NOT NULL,
  payload        jsonb NOT NULL CHECK (NOT payload ? 'cardNumber'),
  status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed')),
  attempts       integer NOT NULL DEFAULT 0,
  available_at   timestamptz NOT NULL DEFAULT now(),
  locked_by      text,
  locked_until   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  processed_at   timestamptz,
  last_error     text,
  UNIQUE (aggregate_id, event_type),
  CHECK ((status = 'processing') = (locked_by IS NOT NULL AND locked_until IS NOT NULL)),
  CHECK ((status = 'processed') = (processed_at IS NOT NULL))
);
CREATE INDEX outbox_pending_idx ON outbox_events (available_at) WHERE status = 'pending';
CREATE INDEX outbox_lease_idx ON outbox_events (locked_until) WHERE status = 'processing';

-- Última barreira: a aplicação decide a transição, o banco recusa as impossíveis.
CREATE FUNCTION guard_event_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'evento cancelado é imutável' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> OLD.status AND (OLD.status, NEW.status) NOT IN (('draft', 'published'), ('published', 'cancelled')) THEN
    RAISE EXCEPTION 'transição de evento inválida: % -> %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.organizer_id <> OLD.organizer_id THEN
    RAISE EXCEPTION 'organizador do evento é imutável' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER events_guard BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION guard_event_update();

CREATE FUNCTION guard_ticket_update() RETURNS trigger LANGUAGE plpgsql AS $$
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
  IF OLD.checked_in_at IS NOT NULL AND NEW.checked_in_at IS DISTINCT FROM OLD.checked_in_at THEN
    RAISE EXCEPTION 'check-in não pode ser refeito nem desfeito' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tickets_guard BEFORE UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION guard_ticket_update();

-- Verificado no COMMIT: nenhuma compra persiste sem Saga e solicitação durável de pagamento.
CREATE FUNCTION require_payment_request() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM purchase_sagas s
    JOIN outbox_events o ON o.aggregate_id = s.id AND o.event_type = 'PaymentRequested'
    WHERE s.ticket_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'ingresso % sem solicitação durável de pagamento', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER tickets_require_payment_request AFTER INSERT ON tickets
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION require_payment_request();
