-- E-Trolley phase 5: drivers and dispatch. Run in the Supabase SQL editor after phase4a.sql.
-- A "delivery leg" (public.deliveries) is one store's share of an order. Once the store marks it ready, it
-- sits unassigned on the job board until an approved driver takes it, or logistics assigns it.
-- Every state change goes through the SECURITY DEFINER functions below (granted to service_role only).

alter table public.drivers add column if not exists vehicle_reg text;
alter table public.drivers add column if not exists applied_at timestamptz not null default now();
alter table public.drivers add column if not exists decided_at timestamptz;
alter table public.drivers add column if not exists decision_note text;
alter table public.deliveries add column if not exists collected_at timestamptz;
alter table public.deliveries add column if not exists failure_reason text;

-- Order status is derived from all legs (store stage first, then delivery stage).
create or replace function public.recompute_order_status(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_cur public.order_state;
  v_min int;
  v_new public.order_state;
  v_msg text;
  v_dfail boolean;
begin
  select status into v_cur from public.orders where id = p_order for update;
  if v_cur is null or v_cur not in ('confirmed','retailer_accepted','picking','ready','driver_assigned','collected','en_route') then return; end if;

  select min(case
           when fulfilment_status = 'rejected' or status in ('failed','returned') then null
           when fulfilment_status = 'new' then 0
           when fulfilment_status = 'accepted' then 1
           when fulfilment_status = 'picking' then 2
           else case status when 'unassigned' then 3 when 'assigned' then 4 when 'collected' then 5 when 'en_route' then 6 when 'delivered' then 7 end
         end),
         coalesce(bool_or(status in ('failed','returned')), false)
    into v_min, v_dfail from public.deliveries where order_id = p_order;

  if v_min is null then
    v_new := 'failed';
    if v_dfail then
      v_msg := 'We could not complete your delivery. Our team will contact you.';
    else
      v_msg := 'None of the stores could fulfil this order. A refund will be arranged.';
      insert into public.audit_logs (action, entity_type, entity_id, metadata)
      values ('order_failed_needs_refund', 'order', p_order, '{}'::jsonb);
    end if;
  else
    v_new := case v_min when 0 then 'confirmed' when 1 then 'retailer_accepted' when 2 then 'picking' when 3 then 'ready'
                        when 4 then 'driver_assigned' when 5 then 'collected' when 6 then 'en_route' else 'delivered' end::public.order_state;
    v_msg := case v_new
      when 'retailer_accepted' then 'Your order was accepted by the store.'
      when 'picking' then 'Your order is being picked.'
      when 'ready' then case when v_cur in ('confirmed','retailer_accepted','picking') then 'Your order is packed and ready for the driver.' end
      when 'driver_assigned' then 'A driver has been assigned to your order.'
      when 'collected' then 'Your driver has collected your order.'
      when 'en_route' then 'Your driver is on the way.'
      when 'delivered' then case when v_dfail then 'The rest of your order was delivered.' else 'Your order was delivered. Enjoy!' end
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

-- assign_delivery: a driver takes a job (p_actor = p_driver) or logistics/admin assigns one.
create or replace function public.assign_delivery(p_actor uuid, p_delivery uuid, p_driver uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  drv record;
  leg record;
  v_ostatus public.order_state;
  v_active int;
begin
  if p_actor <> p_driver and not exists (select 1 from public.user_roles where user_id = p_actor and role in ('logistics','admin')) then
    raise exception 'FORBIDDEN|Only logistics can assign jobs to other drivers.';
  end if;

  select * into drv from public.drivers where user_id = p_driver for update;
  if not found or not drv.approved then raise exception 'DRIVER|That driver is not approved.'; end if;
  if p_actor = p_driver and not drv.available then raise exception 'DRIVER|Switch to available before taking jobs.'; end if;

  select count(*) into v_active from public.deliveries where driver_id = p_driver and status in ('assigned','collected','en_route');
  if v_active >= 3 then raise exception 'LIMIT|A driver can hold at most 3 active jobs.'; end if;

  select * into leg from public.deliveries where id = p_delivery for update;
  if not found or leg.driver_id is not null or leg.status <> 'unassigned' or leg.fulfilment_status <> 'ready' then
    raise exception 'TAKEN|That job was just taken or is no longer available.';
  end if;
  select status into v_ostatus from public.orders where id = leg.order_id;
  if v_ostatus not in ('ready','driver_assigned','collected','en_route') then
    raise exception 'TAKEN|That job was just taken or is no longer available.';
  end if;

  update public.deliveries set driver_id = p_driver, status = 'assigned', assigned_at = now() where id = p_delivery;
  insert into public.delivery_tracking (delivery_id, status) values (p_delivery, 'assigned');
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, case when p_actor = p_driver then 'driver_accepted_job' else 'dispatch_assigned_job' end, 'delivery', p_delivery,
          jsonb_build_object('driver_id', p_driver, 'order_id', leg.order_id));
  if p_actor <> p_driver then
    insert into public.notifications (user_id, message) values (p_driver, 'Logistics assigned you a delivery. Open the driver portal.');
  end if;
  perform public.recompute_order_status(leg.order_id);
end $$;

-- release_delivery: the driver hands back a job they have not collected yet, or logistics pulls any open job back.
create or replace function public.release_delivery(p_actor uuid, p_delivery uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  leg record;
  v_dispatch boolean;
begin
  v_dispatch := exists (select 1 from public.user_roles where user_id = p_actor and role in ('logistics','admin'));
  if coalesce(length(trim(p_reason)), 0) < 3 then raise exception 'NOTE|Please give a reason.'; end if;

  select * into leg from public.deliveries where id = p_delivery for update;
  if not found or leg.driver_id is null then raise exception 'STATE|This job is not assigned.'; end if;
  if not v_dispatch and (leg.driver_id <> p_actor or leg.status <> 'assigned') then
    raise exception 'FORBIDDEN|You can only hand back your own job before collecting it.';
  end if;
  if leg.status not in ('assigned','collected','en_route') then raise exception 'STATE|This job can no longer be released.'; end if;

  update public.deliveries set driver_id = null, status = 'unassigned', assigned_at = null, collected_at = null where id = p_delivery;
  insert into public.delivery_tracking (delivery_id, status) values (p_delivery, 'unassigned');
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_actor, 'delivery_released', 'delivery', p_delivery, jsonb_build_object('driver_id', leg.driver_id, 'reason', trim(p_reason), 'by_dispatch', v_dispatch));
  if v_dispatch and leg.driver_id <> p_actor then
    insert into public.notifications (user_id, message) values (leg.driver_id, 'Logistics took a delivery back from you: ' || trim(p_reason));
  end if;
  perform public.recompute_order_status(leg.order_id);
end $$;

-- driver_advance: collect | start_route | deliver | fail. Delivering needs a proof-of-delivery photo path.
create or replace function public.driver_advance(p_driver uuid, p_delivery uuid, p_action text, p_note text default null, p_proof text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  leg record;
  v_new public.delivery_state;
begin
  select * into leg from public.deliveries where id = p_delivery for update;
  if not found or leg.driver_id is distinct from p_driver then raise exception 'FORBIDDEN|This job is not assigned to you.'; end if;

  if p_action = 'collect' and leg.status = 'assigned' then v_new := 'collected';
  elsif p_action = 'start_route' and leg.status = 'collected' then v_new := 'en_route';
  elsif p_action = 'deliver' and leg.status = 'en_route' then
    if coalesce(length(p_proof), 0) < 5 then raise exception 'PROOF|A delivery photo is required.'; end if;
    v_new := 'delivered';
  elsif p_action = 'fail' and leg.status in ('collected','en_route') then
    if coalesce(length(trim(p_note)), 0) < 3 then raise exception 'NOTE|Please say why the delivery failed.'; end if;
    v_new := 'failed';
  else
    raise exception 'TRANSITION|That step is not available for this job right now.';
  end if;

  update public.deliveries set status = v_new,
    collected_at = case when v_new = 'collected' then now() else collected_at end,
    delivered_at = case when v_new = 'delivered' then now() else delivered_at end,
    failure_reason = case when v_new = 'failed' then trim(p_note) else failure_reason end
    where id = p_delivery;
  insert into public.delivery_tracking (delivery_id, status) values (p_delivery, v_new);

  if v_new = 'delivered' then
    insert into public.proof_of_delivery (delivery_id, storage_path) values (p_delivery, p_proof);
    -- Pilot assumption: the driver earns the whole delivery fee for the leg. Change the factor here to take a platform share.
    insert into public.settlements (driver_id, order_id, amount, status)
    values (p_driver, leg.order_id, round(coalesce(leg.fee, 0) * 1.0, 2), 'pending');
  elsif v_new = 'failed' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (p_driver, 'delivery_failed_needs_attention', 'delivery', p_delivery, jsonb_build_object('order_id', leg.order_id, 'reason', trim(p_note)));
    insert into public.notifications (user_id, message)
    select customer_id, 'We could not complete part of your delivery. Our team will contact you.' from public.orders where id = leg.order_id;
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_driver, 'delivery_' || p_action, 'delivery', p_delivery, jsonb_build_object('order_id', leg.order_id));

  perform public.recompute_order_status(leg.order_id);
  return v_new::text;
end $$;

revoke all on function public.recompute_order_status(uuid) from public, anon, authenticated;
revoke all on function public.assign_delivery(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.release_delivery(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.driver_advance(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.recompute_order_status(uuid) to service_role;
grant execute on function public.assign_delivery(uuid, uuid, uuid) to service_role;
grant execute on function public.release_delivery(uuid, uuid, text) to service_role;
grant execute on function public.driver_advance(uuid, uuid, text, text, text) to service_role;
