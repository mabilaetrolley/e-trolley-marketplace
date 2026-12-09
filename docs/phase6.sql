-- E-Trolley phase 6: refunds and payouts. Run in the Supabase SQL editor after phase5.sql.
-- Refunds are paid back manually in the PayFast dashboard; the app tracks the request and the reference.
-- Payouts (stores and drivers) are paid manually; the app tracks what is owed and what was paid.

alter table public.refunds add column if not exists order_id uuid references public.orders(id);
alter table public.refunds add column if not exists delivery_id uuid references public.deliveries(id);
alter table public.refunds add column if not exists reason text;
alter table public.refunds add column if not exists created_at timestamptz not null default now();
alter table public.refunds add column if not exists processed_at timestamptz;
create unique index if not exists refunds_one_per_leg on public.refunds(delivery_id) where delivery_id is not null and status <> 'cancelled';

alter table public.settlements add column if not exists delivery_id uuid references public.deliveries(id);
alter table public.settlements add column if not exists created_at timestamptz not null default now();
alter table public.settlements add column if not exists paid_at timestamptz;
alter table public.settlements add column if not exists reference text;
alter table public.settlements add column if not exists gross numeric(12,2);
create unique index if not exists settlements_one_store_per_leg on public.settlements(delivery_id) where store_id is not null and delivery_id is not null;

-- record_refund: admin records a refund owed for a rejected or failed leg (goods of that store + that leg's delivery fee at most).
create or replace function public.record_refund(p_actor uuid, p_delivery uuid, p_amount numeric, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  leg record;
  pay record;
  v_goods numeric(12,2);
  v_max numeric(12,2);
  v_used numeric(12,2);
  v_id uuid;
begin
  if not exists (select 1 from public.user_roles where user_id = p_actor and role = 'admin') then
    raise exception 'FORBIDDEN|Only an administrator can record refunds.';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'AMOUNT|Enter a refund amount above zero.'; end if;

  select * into leg from public.deliveries where id = p_delivery for update;
  if not found or not (leg.fulfilment_status = 'rejected' or leg.status in ('failed','returned')) then
    raise exception 'STATE|This part of the order does not need a refund.';
  end if;
  if exists (select 1 from public.refunds where delivery_id = p_delivery and status <> 'cancelled') then
    raise exception 'DUPLICATE|A refund was already recorded for this part.';
  end if;

  select * into pay from public.payments where order_id = leg.order_id and status in ('paid','refunded') order by verified_at desc nulls last limit 1;
  if not found then raise exception 'STATE|This order has no confirmed payment.'; end if;

  select coalesce(sum(quantity * unit_price), 0) into v_goods from public.order_items where order_id = leg.order_id and store_id = leg.store_id;
  v_max := v_goods + coalesce(leg.fee, 0);
  if p_amount > v_max then raise exception 'AMOUNT|The most you can refund for this part is R%.', v_max; end if;
  select coalesce(sum(amount), 0) into v_used from public.refunds where payment_id = pay.id and status <> 'cancelled';
  if v_used + p_amount > pay.amount then raise exception 'AMOUNT|That would refund more than the customer paid.'; end if;

  insert into public.refunds (payment_id, amount, status, order_id, delivery_id, reason)
  values (pay.id, p_amount, 'requested', leg.order_id, p_delivery, nullif(trim(p_reason), '')) returning id into v_id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'refund_recorded', 'order', leg.order_id, jsonb_build_object('refund_id', v_id, 'amount', p_amount, 'delivery_id', p_delivery));
  return v_id;
end $$;

revoke all on function public.record_refund(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.record_refund(uuid, uuid, numeric, text) to service_role;
