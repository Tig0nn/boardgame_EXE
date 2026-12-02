-- REVIEW ONLY. Additive to Phat's 20261202_playboard_auth_and_pro.sql.
-- No billing_pilot/payOS changes; do not apply without Owner approval.
begin;
-- Data API writes remain server-only; progress keeps the existing owner RLS.
grant select,insert,update on public.profiles,public.user_progress to authenticated;
revoke all on public.pro_orders,public.pro_processed_txs from anon,authenticated;
revoke insert,update,delete on public.pro_entitlements from anon,authenticated;
grant select on public.pro_entitlements to authenticated;
grant select,insert,update on public.pro_orders,public.pro_processed_txs,public.pro_entitlements to service_role;
create or replace function public.pro_settle_sepay(
 p_order text, p_user uuid, p_tx text, p_amount integer,
 p_token text, p_issued bigint, p_expires bigint
) returns text language plpgsql security invoker set search_path = '' as $$
declare o public.pro_orders%rowtype; prior text;
begin
 if p_tx !~ '^sepay:[1-9][0-9]*$' or p_token is null or length(p_token)<3
    or p_expires-p_issued<>2592000000 or p_amount<=0 then
   raise exception 'INVALID_SETTLEMENT';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tx,0));
 select order_code into prior from public.pro_processed_txs where tx_key=p_tx;
 if found then
   if prior<>p_order then raise exception 'TRANSACTION_REUSE'; end if;
   return 'duplicate';
 end if;
 select * into o from public.pro_orders where order_code=p_order for update;
 if not found or o.user_id is null or o.user_id<>p_user or o.plan_id<>'playboard-pro'
    or o.amount_vnd<>29000 or p_amount>29000 then return 'ignored'; end if;
 if o.status='paid' then return 'duplicate'; end if;
 if o.status not in ('pending','underpaid') or o.expires_at<=p_issued then return 'ignored'; end if;
 insert into public.pro_processed_txs(tx_key,order_code,created_at) values(p_tx,p_order,p_issued);
 update public.pro_orders set status=case when p_amount=29000 then 'paid' else 'underpaid' end,
   paid_amount_vnd=p_amount,transaction_id=p_tx,provider='sepay',
   paid_at=case when p_amount=29000 then p_issued else null end,
   license_token=case when p_amount=29000 then p_token else null end,
   license_expires_at=case when p_amount=29000 then p_expires else null end
 where order_code=p_order;
 if p_amount<>29000 then return 'underpaid'; end if;
 insert into public.pro_entitlements(user_id,order_code,license_token,expires_at)
 values(o.user_id,p_order,p_token,p_expires)
 on conflict(user_id) do update set order_code=excluded.order_code,
 license_token=excluded.license_token,expires_at=excluded.expires_at,updated_at=pg_catalog.now()
 where public.pro_entitlements.expires_at<=excluded.expires_at;
 return 'paid';
end $$;
revoke all on function public.pro_settle_sepay(text,uuid,text,integer,text,bigint,bigint) from public,anon,authenticated;
grant execute on function public.pro_settle_sepay(text,uuid,text,integer,text,bigint,bigint) to service_role;

create table public.pro_whatif_usage (
 subject text not null check(subject ~ '^(user|guest):[0-9a-f-]{36}$'),
 day date not null, request_id uuid not null, fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 primary key(subject,day,request_id)
);
alter table public.pro_whatif_usage enable row level security;
revoke all on public.pro_whatif_usage from public,anon,authenticated;
grant select,insert on public.pro_whatif_usage to service_role;

-- Server supplies only an authenticated user or HMAC-signed opaque guest ID.
create function public.pro_whatif_quota(p_subject text,p_request uuid default null,p_fingerprint text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare d date := (pg_catalog.now() at time zone 'Asia/Ho_Chi_Minh')::date;
 used integer; premium boolean:=false; old text; ms bigint:=(extract(epoch from pg_catalog.now())*1000)::bigint;
begin
 if p_subject !~ '^(user|guest):[0-9a-f-]{36}$' then raise exception 'INVALID_SUBJECT'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_subject,0));
 if p_subject like 'user:%' then
  select exists(select 1 from public.pro_entitlements e join public.pro_orders o on o.order_code=e.order_code
   where e.user_id=substring(p_subject from 6)::uuid and o.user_id=e.user_id and o.status='paid'
   and e.license_token=o.license_token and e.expires_at=o.license_expires_at and e.expires_at>ms) into premium;
 end if;
 select count(*) into used from public.pro_whatif_usage where subject=p_subject and day=d;
 if p_request is not null then
  if p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' then raise exception 'INVALID_FINGERPRINT'; end if;
  select fingerprint into old from public.pro_whatif_usage where subject=p_subject and day=d and request_id=p_request;
  if found then
   if old<>p_fingerprint then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  elsif premium or used<2 then
   insert into public.pro_whatif_usage values(p_subject,d,p_request,p_fingerprint);
   used:=used+1;
  else
   return pg_catalog.jsonb_build_object('allowed',false,'premium',false,'remaining',0,'day',d);
  end if;
 end if;
 return pg_catalog.jsonb_build_object('allowed',true,'premium',premium,'remaining',case when premium then null else greatest(0,2-used) end,'day',d);
end $$;
revoke all on function public.pro_whatif_quota(text,uuid,text) from public,anon,authenticated;
grant execute on function public.pro_whatif_quota(text,uuid,text) to service_role;
commit;
