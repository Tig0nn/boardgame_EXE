-- REVIEW ONLY. Additive billing migration, not gameplay migration 0006.
-- Keeps 0000 intact; no roles, ownership, RLS, ACL or financial values change.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '60s';
ALTER TABLE billing_pilot.orders DROP CONSTRAINT orders_status_check;
ALTER TABLE billing_pilot.orders ADD CONSTRAINT orders_status_check
  CHECK(status IN ('creating','pending','review','paid','refunded','cancelled','failed','expired'));
COMMIT;
