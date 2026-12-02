-- LOCAL REHEARSAL / CLOUD REVIEW ONLY. Never alters billing_pilot or legacy records.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='30s';
SELECT pg_advisory_xact_lock(hashtextextended('exe-premium30-bootstrap',0));
CREATE ROLE exe_p30_api NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE exe_p30_fulfillment NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE SCHEMA premium30;
REVOKE ALL ON SCHEMA premium30 FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA premium30 TO exe_p30_api,exe_p30_fulfillment;
CREATE TABLE premium30.settings(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 channel text NOT NULL DEFAULT 'EXE_30D_LOCAL_SIGNED_MOCK',
 purchases_enabled boolean NOT NULL DEFAULT false,
 attempts_used int NOT NULL DEFAULT 0 CHECK(attempts_used BETWEEN 0 AND 1),
 next_order_code bigint NOT NULL DEFAULT 7000000000000000 CHECK(next_order_code BETWEEN 7000000000000000 AND 9007199254740990)
);
INSERT INTO premium30.settings DEFAULT VALUES;
CREATE TABLE premium30.products(
 sku text PRIMARY KEY CHECK(sku='exe_premium_30d'),
 amount_vnd int NOT NULL,currency text NOT NULL CHECK(currency='VND'),
 duration_hours int NOT NULL CHECK(duration_hours=720),purpose text NOT NULL,
 CHECK(amount_vnd=29000 AND purpose='retail'),
 UNIQUE(sku,amount_vnd,currency)
);
INSERT INTO premium30.products VALUES('exe_premium_30d',29000,'VND',720,'retail');
CREATE TABLE premium30.buyers(slot int PRIMARY KEY CHECK(slot IN(1,2)),user_id uuid UNIQUE NOT NULL REFERENCES auth.users(id));
CREATE TABLE premium30.orders(
 id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),
 sku text NOT NULL,amount_vnd int NOT NULL,currency text NOT NULL,
 order_code bigint UNIQUE NOT NULL CHECK(order_code BETWEEN 7000000000000000 AND 9007199254740991 AND order_code<>202612020107431),
 channel text NOT NULL,idempotency_key uuid NOT NULL,status text NOT NULL CHECK(status IN('creating','pending','paid','review')),
 link_id text UNIQUE CHECK(link_id<>'40bea3189f4c448e951e4e42bdb4ad0b'),checkout_url text,
 checkout_account text,checkout_bin text,checkout_verified boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),fulfilled_at timestamptz,
 FOREIGN KEY(sku,amount_vnd,currency) REFERENCES premium30.products(sku,amount_vnd,currency),
 UNIQUE(user_id,idempotency_key),UNIQUE(id,user_id,sku,status),
 CHECK((status='paid')=(fulfilled_at IS NOT NULL))
);
CREATE UNIQUE INDEX one_unsettled_order ON premium30.orders(user_id) WHERE status IN('creating','pending','review');
CREATE TABLE premium30.inbox(
 event_key text PRIMARY KEY,proof_hash text NOT NULL CHECK(length(proof_hash)=64),
 order_code bigint NOT NULL,link_id text NOT NULL,channel text NOT NULL,
 amount_vnd int NOT NULL,currency text NOT NULL CHECK(currency='VND'),
 currency_evidence text NOT NULL CHECK(currency_evidence='signed_webhook'),
 received_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE premium30.receipts(
 order_id uuid PRIMARY KEY REFERENCES premium30.orders(id),event_key text UNIQUE NOT NULL REFERENCES premium30.inbox(event_key),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE premium30.entitlements(
 order_id uuid PRIMARY KEY REFERENCES premium30.receipts(order_id),
 user_id uuid NOT NULL,sku text NOT NULL,source_status text NOT NULL DEFAULT 'paid' CHECK(source_status='paid'),
 starts_at timestamptz NOT NULL,expires_at timestamptz NOT NULL,revoked_at timestamptz,
 FOREIGN KEY(order_id,user_id,sku,source_status) REFERENCES premium30.orders(id,user_id,sku,status) DEFERRABLE INITIALLY DEFERRED,
 CHECK(expires_at=starts_at+interval '720 hours')
);
CREATE TABLE premium30.whatif_usage(
 user_id uuid NOT NULL REFERENCES auth.users(id),request_id uuid NOT NULL,day date NOT NULL,charged boolean NOT NULL,fingerprint text NOT NULL,
 PRIMARY KEY(user_id,request_id)
);
CREATE INDEX whatif_daily ON premium30.whatif_usage(user_id,day) WHERE charged;
CREATE TABLE premium30.guest_usage(guest_id uuid NOT NULL,request_id uuid NOT NULL,day date NOT NULL,fingerprint text NOT NULL,PRIMARY KEY(guest_id,request_id));
CREATE INDEX guest_daily ON premium30.guest_usage(guest_id,day);
CREATE TABLE premium30.migration_journal(id text PRIMARY KEY,sha256 text NOT NULL CHECK(length(sha256)=64));
-- No journal entry or Cloud authorization is fabricated by this proposal.
ALTER TABLE premium30.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.whatif_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.guest_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE premium30.migration_journal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA premium30 FROM PUBLIC,anon,authenticated;
GRANT SELECT ON premium30.settings,premium30.products TO exe_p30_api,exe_p30_fulfillment;
CREATE POLICY settings_read ON premium30.settings FOR SELECT TO exe_p30_api,exe_p30_fulfillment USING(true);
CREATE POLICY products_read ON premium30.products FOR SELECT TO exe_p30_api,exe_p30_fulfillment USING(true);
GRANT SELECT ON premium30.orders,premium30.entitlements,premium30.whatif_usage TO exe_p30_api;
GRANT INSERT ON premium30.whatif_usage TO exe_p30_api;
GRANT SELECT,INSERT ON premium30.guest_usage TO exe_p30_api;
CREATE POLICY own_guest_read ON premium30.guest_usage FOR SELECT TO exe_p30_api USING(guest_id=nullif(current_setting('exe.billing_guest',true),'')::uuid);
CREATE POLICY own_guest_insert ON premium30.guest_usage FOR INSERT TO exe_p30_api WITH CHECK(guest_id=nullif(current_setting('exe.billing_guest',true),'')::uuid);
CREATE POLICY own_orders ON premium30.orders FOR SELECT TO exe_p30_api USING(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
CREATE POLICY own_entitlements ON premium30.entitlements FOR SELECT TO exe_p30_api USING(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
CREATE POLICY own_usage_read ON premium30.whatif_usage FOR SELECT TO exe_p30_api USING(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
CREATE POLICY own_usage_insert ON premium30.whatif_usage FOR INSERT TO exe_p30_api WITH CHECK(user_id=nullif(current_setting('exe.billing_owner',true),'')::uuid);
GRANT SELECT ON premium30.buyers,premium30.orders,premium30.inbox,premium30.receipts,premium30.entitlements TO exe_p30_fulfillment;
GRANT INSERT ON premium30.orders,premium30.inbox,premium30.receipts,premium30.entitlements TO exe_p30_fulfillment;
GRANT UPDATE(status,link_id,checkout_url,checkout_account,checkout_bin,checkout_verified,fulfilled_at) ON premium30.orders TO exe_p30_fulfillment;
GRANT UPDATE(attempts_used,next_order_code) ON premium30.settings TO exe_p30_fulfillment;
CREATE POLICY settings_write ON premium30.settings FOR UPDATE TO exe_p30_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY buyers_read ON premium30.buyers FOR SELECT TO exe_p30_fulfillment USING(true);
CREATE POLICY orders_write ON premium30.orders TO exe_p30_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY inbox_write ON premium30.inbox TO exe_p30_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY receipts_write ON premium30.receipts TO exe_p30_fulfillment USING(true) WITH CHECK(true);
CREATE POLICY entitlements_write ON premium30.entitlements TO exe_p30_fulfillment USING(true) WITH CHECK(true);
COMMIT;
