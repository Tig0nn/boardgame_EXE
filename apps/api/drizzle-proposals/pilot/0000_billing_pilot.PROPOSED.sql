-- REVIEW ONLY. Dedicated empty billing project; NOT gameplay journal 0000..0005.
-- No passwords. Login roles remain password-disabled until separately approved provisioning.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';
SELECT pg_advisory_xact_lock(hashtextextended('exe-billing-pilot-bootstrap', 0));
CREATE ROLE exe_billing_api NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE exe_billing_fulfillment NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
-- PASSWORD NULL prevents password authentication until separately approved secret provisioning.
CREATE ROLE exe_billing_api_login LOGIN PASSWORD NULL NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE exe_billing_fulfillment_login LOGIN PASSWORD NULL NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
GRANT exe_billing_api TO exe_billing_api_login;
GRANT exe_billing_fulfillment TO exe_billing_fulfillment_login;
CREATE SCHEMA billing_pilot;
REVOKE ALL ON SCHEMA billing_pilot FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA billing_pilot TO exe_billing_api, exe_billing_fulfillment;

CREATE TABLE billing_pilot.settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  project_ref text NOT NULL CHECK (project_ref='whafkpoyjevhicmsfwtr'),
  issuer text NOT NULL CHECK (issuer='https://whafkpoyjevhicmsfwtr.supabase.co/auth/v1'),
  channel text NOT NULL DEFAULT 'UNCONFIGURED',
  epoch bigint NOT NULL DEFAULT 0 CHECK (epoch BETWEEN 0 AND 900719925474098),
  purchases_enabled boolean NOT NULL DEFAULT false,
  attempts_used integer NOT NULL DEFAULT 0 CHECK (attempts_used BETWEEN 0 AND 2),
  UNIQUE(epoch)
);
INSERT INTO billing_pilot.settings(project_ref,issuer) VALUES
 ('whafkpoyjevhicmsfwtr','https://whafkpoyjevhicmsfwtr.supabase.co/auth/v1');
CREATE TABLE billing_pilot.buyers (
  slot smallint PRIMARY KEY CHECK (slot IN (1,2)),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE(user_id,slot)
);
CREATE TABLE billing_pilot.orders (
  id uuid PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  slot smallint NOT NULL UNIQUE REFERENCES billing_pilot.buyers(slot),
  epoch bigint NOT NULL REFERENCES billing_pilot.settings(epoch),
  order_code bigint NOT NULL UNIQUE CHECK (order_code=epoch*10+slot AND order_code BETWEEN 1 AND 9007199254740991),
  sku text NOT NULL DEFAULT 'exe_premium_lifetime' CHECK(sku='exe_premium_lifetime'),
  amount_vnd integer NOT NULL DEFAULT 29000 CHECK(amount_vnd=29000),
  currency text NOT NULL DEFAULT 'VND' CHECK(currency='VND'),
  channel text NOT NULL,
  idempotency_key uuid NOT NULL,
  status text NOT NULL CHECK(status IN ('creating','pending','review','paid','refunded')),
  link_id text,
  checkout_url text,
  currency_verified boolean NOT NULL DEFAULT false,
  -- Owner backup checkpoint release; runtime roles cannot change this column.
  released boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  fulfilled_at timestamptz,
  receipt_key text,
  check_token uuid,
  lease_until timestamptz,
  next_check_at timestamptz,
  check_count integer NOT NULL DEFAULT 0 CHECK(check_count>=0),
  UNIQUE(user_id,idempotency_key),
  UNIQUE(id,user_id,sku,status),
  FOREIGN KEY(user_id,slot) REFERENCES billing_pilot.buyers(user_id,slot) DEFERRABLE INITIALLY DEFERRED,
  CHECK(status NOT IN ('paid','refunded') OR (fulfilled_at IS NOT NULL AND receipt_key IS NOT NULL))
);
CREATE TABLE billing_pilot.inbox (
  event_key text PRIMARY KEY,
  channel text NOT NULL,
  reference text NOT NULL,
  order_code bigint NOT NULL,
  proof jsonb NOT NULL,
  proof_hash text NOT NULL CHECK(length(proof_hash)=64),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','processed','review')),
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(channel,reference)
);
CREATE TABLE billing_pilot.receipts (
  event_key text PRIMARY KEY REFERENCES billing_pilot.inbox(event_key),
  order_id uuid NOT NULL REFERENCES billing_pilot.orders(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE billing_pilot.orders ADD FOREIGN KEY(receipt_key) REFERENCES billing_pilot.receipts(event_key) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE billing_pilot.entitlements (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sku text NOT NULL CHECK(sku='exe_premium_lifetime'),
  source_order_id uuid NOT NULL UNIQUE,
  source_status text NOT NULL DEFAULT 'paid',
  status text NOT NULL DEFAULT 'active',
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,sku),
  CHECK((status='active' AND source_status='paid') OR (status='revoked' AND source_status='refunded')),
  FOREIGN KEY(source_order_id,user_id,sku,source_status)
    REFERENCES billing_pilot.orders(id,user_id,sku,status) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE billing_pilot.migration_journal(id text PRIMARY KEY, source_sha256 text NOT NULL CHECK(length(source_sha256)=64));
-- Journal row must be written by an approved migration runner using the reviewed artifact hash.

ALTER TABLE billing_pilot.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_pilot.buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_pilot.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_pilot.inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_pilot.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_pilot.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_pilot.migration_journal ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON billing_pilot.settings TO exe_billing_api, exe_billing_fulfillment;
GRANT SELECT ON billing_pilot.buyers,billing_pilot.orders,billing_pilot.entitlements TO exe_billing_api;
CREATE POLICY api_buyers ON billing_pilot.buyers FOR SELECT TO exe_billing_api
 USING(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
CREATE POLICY api_orders ON billing_pilot.orders FOR SELECT TO exe_billing_api
 USING(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
CREATE POLICY api_entitlements ON billing_pilot.entitlements FOR SELECT TO exe_billing_api
 USING(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
CREATE POLICY settings_read ON billing_pilot.settings FOR SELECT TO exe_billing_api,exe_billing_fulfillment USING(true);
GRANT SELECT ON billing_pilot.buyers,billing_pilot.orders,billing_pilot.inbox,billing_pilot.receipts,billing_pilot.entitlements TO exe_billing_fulfillment;
GRANT INSERT ON billing_pilot.orders,billing_pilot.inbox,billing_pilot.receipts,billing_pilot.entitlements TO exe_billing_fulfillment;
GRANT UPDATE(attempts_used) ON billing_pilot.settings TO exe_billing_fulfillment;
GRANT UPDATE(status,link_id,checkout_url,currency_verified,fulfilled_at,receipt_key,check_token,lease_until,next_check_at,check_count)
 ON billing_pilot.orders TO exe_billing_fulfillment;
GRANT UPDATE(state) ON billing_pilot.inbox TO exe_billing_fulfillment;
CREATE POLICY writer_buyers ON billing_pilot.buyers FOR SELECT TO exe_billing_fulfillment USING(true);
CREATE POLICY writer_settings ON billing_pilot.settings FOR UPDATE TO exe_billing_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY writer_orders ON billing_pilot.orders TO exe_billing_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY writer_inbox ON billing_pilot.inbox TO exe_billing_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY writer_receipts ON billing_pilot.receipts TO exe_billing_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY writer_entitlements ON billing_pilot.entitlements TO exe_billing_fulfillment USING(true) WITH CHECK(true);
REVOKE ALL ON ALL TABLES IN SCHEMA billing_pilot FROM PUBLIC,anon,authenticated;
COMMIT;
