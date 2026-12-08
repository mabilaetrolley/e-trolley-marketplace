-- E-Trolley phase 4a: retailer fulfilment. Run in the Supabase SQL editor after phase2.sql.
-- Each store's share of an order is its "delivery leg" (one row in public.deliveries per store).
-- Fulfilment state lives on the leg; the order status is derived from the legs.

alter table public.deliveries add column if not exists fulfilment_status text not null default 'new'
  check (fulfilment_status in ('new','accepted','picking','ready','rejected'));
alter table public.deliveries add column if not exists fulfilment_note text;

-- Derive the order status from its legs (only while the order is still in store hands).
create or replace function public.recompute_order_status(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_cur public.order_state;
  v_min int;
  v_new public.order_state;
  v_msg text;
begin
  select status into v_cur from public.orders where id = p_order for update;
  if v_cur is null or v_cur not in ('confirmed','retailer_accepted','picking','ready') then return; end if;

  select min(case fulfilment_status when 'new' then 0 when 'accepted' then 1 when 'picking' then 2 when 'ready' then 3 end)
    into v_min from public.deliveries where order_id = p_order and fulfilment_status <> 'rejected';

  if v_min is null then
    v_new := 'failed'; v_msg := 'None of the stores could fulfil this order. A refund will be arranged.';
    insert into public.audit_logs (action, entity_type, entity_id, metadata)
    values ('order_failed_needs_refund', 'order', p_order, '{}'::jsonb);
  else
    v_new := case v_min when 0 then 'confirmed' when 1 then 'retailer_accepted' when 2 then 'picking' else 'ready' end::public.order_state;
    v_msg := case v_new
      when 'retailer_accepted' then 'Your order was accepted by the store.'
      when 'picking' then 'Your order is being picked.'
      when 'ready' then 'Your order is packed and ready for the driver.'
      else null end;
  end if;

  if v_new <> v_cur then
    update public.orders set status = v_new where id = p_order;
    insert into public.order_status_history (order_id, status, note) values (p_order, v_new, v_msg);
    if v_msg is not null then
      insert into public.notifications (user_id, message)
      select customer_id, v_msg from public.orders where id = p_order;
    end if;
  end if;
end $$;

-- advance_fulfilment: the only way a store moves its leg forward.
-- p_action: accept | reject | start_picking | mark_ready
create or replace function public.advance_fulfilment(p_actor uuid, p_order uuid, p_store uuid, p_action text, p_note text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_status public.order_state;
  leg record;
  v_new text;
  v_store_name text;
  v_amount numeric(12,2);
begin
  if not exists (select 1 from public.store_members where store_id = p_store and user_id = p_actor) then
    raise exception 'FORBIDDEN|You can only manage orders for your own stores.';
  end if;

  select status into v_status from public.orders where id = p_order for update;
  if not found or v_status not in ('confirmed','retailer_accepted','picking','ready') then
    raise exception 'STATE|This order is not open for fulfilment.';
  end if;

  select * into leg from public.deliveries where order_id = p_order and store_id = p_store for update;
  if not found then raise exception 'FORBIDDEN|This order has nothing for your store.'; end if;

  if p_action = 'accept' and leg.fulfilment_status = 'new' then v_new := 'accepted';
  elsif p_action = 'start_picking' and leg.fulfilment_status = 'accepted' then v_new := 'picking';
  elsif p_action = 'mark_ready' and leg.fulfilment_status = 'picking' then v_new := 'ready';
  elsif p_action = 'reject' and leg.fulfilment_status in ('new','accepted','picking') then
    if coalesce(length(trim(p_note)), 0) < 3 then raise exception 'NOTE|Please give a reason for rejecting the order.'; end if;
    v_new := 'rejected';
  else
    raise exception 'TRANSITION|That step is not available for this order right now.';
  end if;

  update public.deliveries set fulfilment_status = v_new,
    fulfilment_note = case when v_new = 'rejected' then trim(p_note) else fulfilment_note end
    where id = leg.id;

  if v_new = 'rejected' then
    select coalesce(sum(quantity * unit_price), 0) into v_amount from public.order_items where order_id = p_order and store_id = p_store;
    -- give the unfulfilled stock back
    update public.products pr set stock = pr.stock + oi.qty
      from (select product_id, sum(quantity)::int as qty from public.order_items
            where order_id = p_order and store_id = p_store and product_id is not null group by product_id) oi
      where pr.id = oi.product_id;
    select name into v_store_name from public.stores where id = p_store;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (p_actor, 'retailer_rejected_needs_refund', 'order', p_order,
            jsonb_build_object('store_id', p_store, 'goods_amount', v_amount, 'delivery_fee', leg.fee, 'reason', trim(p_note)));
    insert into public.notifications (user_id, message)
    select customer_id, coalesce(v_store_name, 'A store') || ' could not fulfil part of your order. We will arrange a refund for that part.'
      from public.orders where id = p_order;
  else
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (p_actor, 'fulfilment_' || p_action, 'order', p_order, jsonb_build_object('store_id', p_store));
  end if;

  perform public.recompute_order_status(p_order);
  return v_new;
end $$;

revoke all on function public.recompute_order_status(uuid) from public, anon, authenticated;
revoke all on function public.advance_fulfilment(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.recompute_order_status(uuid) to service_role;
grant execute on function public.advance_fulfilment(uuid, uuid, uuid, text, text) to service_role;
