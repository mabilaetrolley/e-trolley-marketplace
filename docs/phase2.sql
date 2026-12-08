-- E-Trolley phase 2: checkout and payments (PayFast).
-- Run once in the Supabase SQL editor after supabase-schema.sql.

alter table public.payments add column if not exists provider_payment_id text unique;
alter table public.payments add column if not exists provider_payload jsonb;
alter table public.payments alter column provider set default 'payfast';
alter table public.deliveries add column if not exists created_at timestamptz default now();

-- ---------------------------------------------------------------------------
-- place_order: atomic checkout. Re-reads price and stock under row locks,
-- reserves stock, creates the order, its lines and one delivery leg per store.
-- p_items: [{"product_id": uuid, "quantity": int}]
-- p_legs:  [{"store_id": uuid, "distance_km": numeric, "fee": numeric}]
-- ---------------------------------------------------------------------------
create or replace function public.place_order(p_customer uuid, p_address uuid, p_items jsonb, p_legs jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
  v_goods numeric(12,2) := 0;
  v_delivery numeric(12,2) := 0;
  r record;
  p record;
  l record;
begin
  if not exists (select 1 from public.addresses where id = p_address and user_id = p_customer) then
    raise exception 'ADDRESS|Choose one of your saved addresses.';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY|Your trolley is empty.';
  end if;

  insert into public.orders (customer_id, address_id, status, goods_total, delivery_total)
  values (p_customer, p_address, 'pending_payment', 0, 0) returning id into v_order;

  for r in
    select (e->>'product_id')::uuid as pid, sum((e->>'quantity')::int)::int as qty
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    select pr.id, pr.name, pr.price, pr.stock, pr.store_id, pr.is_published, s.status as store_status
      into p
      from public.products pr join public.stores s on s.id = pr.store_id
      where pr.id = r.pid for update of pr;
    if not found or not p.is_published or p.store_status <> 'approved' then
      raise exception 'UNAVAILABLE|%', coalesce(p.name, 'An item') || ' is no longer available.';
    end if;
    if r.qty < 1 or p.stock < r.qty then
      raise exception 'STOCK|Only % of % left in stock.', p.stock, p.name;
    end if;
    update public.products set stock = stock - r.qty where id = r.pid;
    insert into public.order_items (order_id, store_id, product_id, product_name, quantity, unit_price)
    values (v_order, p.store_id, p.id, p.name, r.qty, p.price);
    v_goods := v_goods + p.price * r.qty;
  end loop;

  for l in select (e->>'store_id')::uuid as sid, (e->>'distance_km')::numeric as km, (e->>'fee')::numeric as fee
           from jsonb_array_elements(p_legs) e
  loop
    if not exists (select 1 from public.order_items where order_id = v_order and store_id = l.sid) then
      raise exception 'LEG|Invalid delivery leg.';
    end if;
    insert into public.deliveries (order_id, store_id, status, distance_km, fee)
    values (v_order, l.sid, 'unassigned', l.km, l.fee);
    v_delivery := v_delivery + l.fee;
  end loop;
  if (select count(distinct store_id) from public.order_items where order_id = v_order)
     <> (select count(*) from public.deliveries where order_id = v_order) then
    raise exception 'LEG|Every store needs a delivery quote.';
  end if;

  update public.orders set goods_total = v_goods, delivery_total = v_delivery where id = v_order;
  insert into public.order_status_history (order_id, status, actor_id, note)
  values (v_order, 'pending_payment', p_customer, 'Order placed, awaiting payment');
  return v_order;
end $$;

-- release_order: cancel an UNPAID order and return its stock.
create or replace function public.release_order(p_order uuid, p_note text default 'Cancelled')
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_status public.order_state;
begin
  select status into v_status from public.orders where id = p_order for update;
  if not found or v_status <> 'pending_payment' then return false; end if;
  update public.products pr set stock = pr.stock + oi.qty
    from (select product_id, sum(quantity)::int as qty from public.order_items
          where order_id = p_order and product_id is not null group by product_id) oi
    where pr.id = oi.product_id;
  delete from public.deliveries where order_id = p_order;
  update public.orders set status = 'cancelled' where id = p_order;
  update public.payments set status = 'failed' where order_id = p_order and status = 'initiated';
  insert into public.order_status_history (order_id, status, note) values (p_order, 'cancelled', p_note);
  return true;
end $$;

-- release_stale_orders: abandoned checkouts free their reserved stock.
create or replace function public.release_stale_orders(p_minutes int default 30)
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0;
begin
  for r in select id from public.orders
           where status = 'pending_payment' and created_at < now() - make_interval(mins => p_minutes)
  loop
    if public.release_order(r.id, 'Payment not completed in time') then n := n + 1; end if;
  end loop;
  return n;
end $$;

-- confirm_payment: idempotent, called only after the PayFast ITN has been verified.
-- Returns: ok | already | unknown | amount_mismatch | late_payment
create or replace function public.confirm_payment(p_reference text, p_provider_id text, p_amount numeric, p_payload jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare pay record; v_status public.order_state;
begin
  select * into pay from public.payments where provider_reference = p_reference for update;
  if not found then return 'unknown'; end if;
  if pay.status = 'paid' then return 'already'; end if;
  if round(pay.amount, 2) <> round(p_amount, 2) then
    insert into public.audit_logs (action, entity_type, entity_id, metadata)
    values ('payment_amount_mismatch', 'payment', pay.id, jsonb_build_object('expected', pay.amount, 'received', p_amount));
    return 'amount_mismatch';
  end if;
  select status into v_status from public.orders where id = pay.order_id for update;
  update public.payments set status = 'paid', verified_at = now(), provider_payment_id = p_provider_id, provider_payload = p_payload
    where id = pay.id;
  if v_status = 'pending_payment' then
    update public.orders set status = 'confirmed' where id = pay.order_id;
    insert into public.order_status_history (order_id, status, note) values (pay.order_id, 'confirmed', 'Payment verified');
    insert into public.notifications (user_id, message)
      select o.customer_id, 'Payment received. Your order is confirmed.' from public.orders o where o.id = pay.order_id;
    return 'ok';
  end if;
  -- Paid after the order was cancelled/expired: needs a manual refund.
  insert into public.audit_logs (action, entity_type, entity_id, metadata)
  values ('late_payment_needs_refund', 'payment', pay.id, jsonb_build_object('order_status', v_status));
  return 'late_payment';
end $$;

-- fail_payment: PayFast reported FAILED / CANCELLED.
create or replace function public.fail_payment(p_reference text, p_payload jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare pay record;
begin
  select * into pay from public.payments where provider_reference = p_reference for update;
  if not found or pay.status <> 'initiated' then return false; end if;
  update public.payments set status = 'failed', provider_payload = p_payload where id = pay.id;
  return true;
end $$;

-- Server-only: browsers (anon/authenticated) can never call these.
revoke all on function public.place_order(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.release_order(uuid, text) from public, anon, authenticated;
revoke all on function public.release_stale_orders(int) from public, anon, authenticated;
revoke all on function public.confirm_payment(text, text, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.fail_payment(text, jsonb) from public, anon, authenticated;
grant execute on function public.place_order(uuid, uuid, jsonb, jsonb) to service_role;
grant execute on function public.release_order(uuid, text) to service_role;
grant execute on function public.release_stale_orders(int) to service_role;
grant execute on function public.confirm_payment(text, text, numeric, jsonb) to service_role;
grant execute on function public.fail_payment(text, jsonb) to service_role;

-- Order timeline and own addresses are readable by the order's customer (existing policies cover orders/items/payments).
-- One open cart line per product.
create unique index if not exists cart_items_cart_product_uniq on public.cart_items (cart_id, product_id) where variant_id is null;
create unique index if not exists carts_customer_uniq on public.carts (customer_id);

-- FIX (8 Dec 2026): the original orders/order_items/deliveries policies referenced each other and caused
-- "infinite recursion detected in policy". Membership checks now go through SECURITY DEFINER helpers.
create or replace function public.is_order_store_member(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.order_items oi where oi.order_id = p_order and public.manages_store(oi.store_id)) $$;
create or replace function public.is_order_driver(p_order uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.deliveries d where d.order_id = p_order and d.driver_id = (select auth.uid())) $$;
revoke all on function public.is_order_store_member(uuid), public.is_order_driver(uuid) from public, anon;
grant execute on function public.is_order_store_member(uuid), public.is_order_driver(uuid) to authenticated;
drop policy if exists order_parties on public.orders;
create policy order_parties on public.orders for select to authenticated using (
  customer_id = (select auth.uid()) or public.has_role('admin') or public.has_role('logistics')
  or public.is_order_store_member(id) or public.is_order_driver(id));
