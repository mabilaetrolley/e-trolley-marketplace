-- E-Trolley proposed Supabase schema, pilot baseline. Review/test in staging before production.
-- Run in a NEW Supabase project. All money amounts are ZAR numeric(12,2).
create extension if not exists pgcrypto;
create type public.app_role as enum ('customer','retailer','driver','logistics','admin');
create type public.store_status as enum ('pending','approved','suspended');
create type public.order_state as enum ('pending_payment','confirmed','retailer_accepted','picking','ready','driver_assigned','collected','en_route','delivered','cancelled','failed','returned');
create type public.payment_state as enum ('initiated','paid','failed','refunded');
create type public.delivery_state as enum ('unassigned','assigned','collected','en_route','delivered','failed','returned');

create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text, phone text, language text default 'en', created_at timestamptz default now());
create table public.user_roles (user_id uuid references auth.users(id) on delete cascade, role public.app_role not null, primary key(user_id,role));
create table public.addresses (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), label text, line1 text not null, locality text, latitude numeric(10,7), longitude numeric(10,7), is_default boolean default false);
create table public.stores (id uuid primary key default gen_random_uuid(), name text not null, category text not null default 'grocery', status public.store_status not null default 'pending', address text, latitude numeric(10,7), longitude numeric(10,7), opening_hours jsonb default '{}'::jsonb, created_at timestamptz default now());
create table public.store_members (store_id uuid references public.stores(id) on delete cascade, user_id uuid references auth.users(id) on delete cascade, member_role text not null default 'owner' check(member_role in ('owner','manager','staff')), primary key(store_id,user_id));
create table public.products (id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id), name text not null, category text, description text, price numeric(12,2) not null check(price>=0), stock integer not null default 0 check(stock>=0), is_published boolean not null default false, created_at timestamptz default now());
create table public.product_variants (id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete cascade, label text not null, sku text, price_delta numeric(12,2) default 0, stock integer not null default 0 check(stock>=0));
create table public.product_media (id uuid primary key default gen_random_uuid(), product_id uuid references public.products(id), store_id uuid not null references public.stores(id), storage_path text not null, media_type text not null check(media_type in ('image','video')), approved boolean not null default false);
create table public.baskets (id uuid primary key default gen_random_uuid(), store_id uuid references public.stores(id), owner_id uuid references auth.users(id), name text not null, kind text not null check(kind in ('preset','custom')), is_published boolean default false);
create table public.basket_items (basket_id uuid references public.baskets(id) on delete cascade, product_id uuid references public.products(id), quantity integer not null check(quantity>0), primary key(basket_id,product_id));
create table public.carts (id uuid primary key default gen_random_uuid(), customer_id uuid not null references auth.users(id), updated_at timestamptz default now());
create table public.cart_items (id uuid primary key default gen_random_uuid(), cart_id uuid not null references public.carts(id) on delete cascade, product_id uuid not null references public.products(id), variant_id uuid references public.product_variants(id), quantity integer not null check(quantity>0));
create table public.orders (id uuid primary key default gen_random_uuid(), customer_id uuid not null references auth.users(id), address_id uuid references public.addresses(id), status public.order_state not null default 'pending_payment', goods_total numeric(12,2) not null check(goods_total>=0), delivery_total numeric(12,2) not null check(delivery_total>=0), grand_total numeric(12,2) generated always as (goods_total+delivery_total) stored, created_at timestamptz default now());
create table public.order_items (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade, store_id uuid not null references public.stores(id), product_id uuid references public.products(id), product_name text not null, quantity integer not null check(quantity>0), unit_price numeric(12,2) not null check(unit_price>=0));
create table public.order_status_history (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id), status public.order_state not null, actor_id uuid references auth.users(id), recorded_at timestamptz default now(), note text);
create table public.payments (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id), provider text not null default 'paystack', provider_reference text unique, amount numeric(12,2) not null check(amount>=0), status public.payment_state not null default 'initiated', verified_at timestamptz);
create table public.refunds (id uuid primary key default gen_random_uuid(), payment_id uuid not null references public.payments(id), amount numeric(12,2) not null check(amount>0), status text not null default 'requested', provider_reference text);
create table public.drivers (user_id uuid primary key references auth.users(id), approved boolean not null default false, available boolean not null default false, vehicle_type text);
create table public.deliveries (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id), store_id uuid not null references public.stores(id), driver_id uuid references public.drivers(user_id), status public.delivery_state not null default 'unassigned', distance_km numeric(8,2), fee numeric(12,2), assigned_at timestamptz, delivered_at timestamptz);
create table public.delivery_tracking (id uuid primary key default gen_random_uuid(), delivery_id uuid not null references public.deliveries(id), recorded_at timestamptz default now(), latitude numeric(10,7), longitude numeric(10,7), status public.delivery_state);
create table public.proof_of_delivery (id uuid primary key default gen_random_uuid(), delivery_id uuid not null references public.deliveries(id), storage_path text not null, recorded_at timestamptz default now());
create table public.promotions (id uuid primary key default gen_random_uuid(), store_id uuid references public.stores(id), code text, discount_percent numeric(5,2) check(discount_percent between 0 and 100), active boolean default false);
create table public.reviews (id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id), customer_id uuid not null references auth.users(id), rating integer not null check(rating between 1 and 5), comment text);
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), message text not null, read_at timestamptz, created_at timestamptz default now());
create table public.settlements (id uuid primary key default gen_random_uuid(), store_id uuid references public.stores(id), driver_id uuid references public.drivers(user_id), order_id uuid references public.orders(id), amount numeric(12,2) not null, status text not null default 'pending');
create table public.audit_logs (id uuid primary key default gen_random_uuid(), actor_id uuid references auth.users(id), action text not null, entity_type text not null, entity_id uuid, metadata jsonb default '{}'::jsonb, created_at timestamptz default now());
create index on public.products(store_id); create index on public.order_items(order_id,store_id); create index on public.orders(customer_id,created_at); create index on public.deliveries(driver_id,status); create index on public.store_members(user_id,store_id);

-- Helper functions: SECURITY DEFINER bypasses role-table RLS safely; never accept caller-supplied user id.
create function public.has_role(required_role public.app_role) returns boolean language sql stable security definer set search_path = '' as $$select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role=required_role)$$;
create function public.manages_store(target_store uuid) returns boolean language sql stable security definer set search_path = '' as $$select exists(select 1 from public.store_members where store_id=target_store and user_id=(select auth.uid()))$$;
revoke all on function public.has_role(public.app_role) from public,anon;
revoke all on function public.manages_store(uuid) from public,anon;
grant execute on function public.has_role(public.app_role),public.manages_store(uuid) to authenticated;

-- RLS default-deny for every application table. Service-side workflows use a protected server credential.
do $$declare t text; begin foreach t in array array['profiles','user_roles','addresses','stores','store_members','products','product_variants','product_media','baskets','basket_items','carts','cart_items','orders','order_items','order_status_history','payments','refunds','drivers','deliveries','delivery_tracking','proof_of_delivery','promotions','reviews','notifications','settlements','audit_logs'] loop execute format('alter table public.%I enable row level security',t); execute format('revoke all on public.%I from anon, authenticated',t); end loop; end $$;

-- Explicit Data API grants; all omitted writes are server-only.
grant select,update on public.profiles to authenticated;
grant select,insert,update,delete on public.addresses to authenticated;
grant select on public.stores,public.products,public.product_variants,public.product_media,public.baskets,public.basket_items,public.promotions to anon,authenticated;
grant select on public.store_members,public.user_roles,public.orders,public.order_items,public.order_status_history,public.payments,public.refunds,public.drivers,public.deliveries,public.delivery_tracking,public.proof_of_delivery,public.settlements to authenticated;
grant select,insert,update,delete on public.carts,public.cart_items to authenticated;
grant select,insert on public.reviews to authenticated;
grant select,update on public.notifications to authenticated;
-- Avoid client UPDATE of privileged fields, even on rows they own.
revoke update on public.profiles from authenticated;
grant update(full_name,phone,language) on public.profiles to authenticated;
revoke update on public.notifications from authenticated;
grant update(read_at) on public.notifications to authenticated;

create policy profile_self on public.profiles for select to authenticated using(id=(select auth.uid()) or public.has_role('admin'));
create policy profile_update_self on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy roles_self on public.user_roles for select to authenticated using(user_id=(select auth.uid()) or public.has_role('admin'));
create policy address_owner on public.addresses for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy approved_stores on public.stores for select to anon,authenticated using(status='approved' or (select auth.uid()) is not null and (public.manages_store(id) or public.has_role('admin')));
create policy member_self on public.store_members for select to authenticated using(user_id=(select auth.uid()) or public.has_role('admin'));
create policy published_products on public.products for select to anon,authenticated using((is_published and exists(select 1 from public.stores s where s.id=store_id and s.status='approved')) or (select auth.uid()) is not null and (public.manages_store(store_id) or public.has_role('admin')));
create policy public_variants on public.product_variants for select to anon,authenticated using(exists(select 1 from public.products p where p.id=product_id));
create policy approved_media on public.product_media for select to anon,authenticated using((approved and exists(select 1 from public.stores s where s.id=store_id and s.status='approved')) or (select auth.uid()) is not null and (public.manages_store(store_id) or public.has_role('admin')));
create policy visible_baskets on public.baskets for select to anon,authenticated using(is_published or owner_id=(select auth.uid()) or ((select auth.uid()) is not null and (public.manages_store(store_id) or public.has_role('admin'))));
create policy visible_basket_items on public.basket_items for select to anon,authenticated using(exists(select 1 from public.baskets b where b.id=basket_id));
create policy active_promotions on public.promotions for select to anon,authenticated using(active or ((select auth.uid()) is not null and (public.manages_store(store_id) or public.has_role('admin'))));
create policy own_cart on public.carts for all to authenticated using(customer_id=(select auth.uid())) with check(customer_id=(select auth.uid()));
create policy own_cart_items on public.cart_items for all to authenticated using(exists(select 1 from public.carts c where c.id=cart_id and c.customer_id=(select auth.uid()))) with check(exists(select 1 from public.carts c where c.id=cart_id and c.customer_id=(select auth.uid())));
create policy order_parties on public.orders for select to authenticated using(customer_id=(select auth.uid()) or public.has_role('admin') or public.has_role('logistics') or exists(select 1 from public.order_items oi where oi.order_id=id and public.manages_store(oi.store_id)) or exists(select 1 from public.deliveries d where d.order_id=id and d.driver_id=(select auth.uid())));
create policy order_items_parties on public.order_items for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())) or public.manages_store(store_id) or public.has_role('admin') or public.has_role('logistics'));
create policy order_history_parties on public.order_status_history for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())) or public.has_role('admin') or public.has_role('logistics'));
create policy own_payments on public.payments for select to authenticated using(exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())) or public.has_role('admin'));
create policy own_refunds on public.refunds for select to authenticated using(exists(select 1 from public.payments p join public.orders o on o.id=p.order_id where p.id=payment_id and o.customer_id=(select auth.uid())) or public.has_role('admin'));
create policy driver_self on public.drivers for select to authenticated using(user_id=(select auth.uid()) or public.has_role('admin') or public.has_role('logistics'));
create policy delivery_parties on public.deliveries for select to authenticated using(driver_id=(select auth.uid()) or public.manages_store(store_id) or public.has_role('admin') or public.has_role('logistics') or exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid())));
-- Raw GPS is restricted to assigned driver and authorised logistics, not broadly exposed to customers.
create policy tracking_internal on public.delivery_tracking for select to authenticated using(public.has_role('admin') or public.has_role('logistics') or exists(select 1 from public.deliveries d where d.id=delivery_id and d.driver_id=(select auth.uid())));
create policy pod_parties on public.proof_of_delivery for select to authenticated using(exists(select 1 from public.deliveries d join public.orders o on o.id=d.order_id where d.id=delivery_id and (d.driver_id=(select auth.uid()) or o.customer_id=(select auth.uid()) or public.manages_store(d.store_id))) or public.has_role('admin') or public.has_role('logistics'));
create policy own_reviews on public.reviews for select to authenticated using(customer_id=(select auth.uid()) or public.has_role('admin'));
create policy create_review_on_own_order on public.reviews for insert to authenticated with check(customer_id=(select auth.uid()) and exists(select 1 from public.orders o where o.id=order_id and o.customer_id=(select auth.uid()) and o.status='delivered'));
create policy own_notifications on public.notifications for select to authenticated using(user_id=(select auth.uid()));
create policy mark_notification_read on public.notifications for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create policy settlement_parties on public.settlements for select to authenticated using(driver_id=(select auth.uid()) or public.manages_store(store_id) or public.has_role('admin'));
-- No policies for audit_logs: only privileged server-side code may write/read it.

-- Storage: create private buckets. Serve approved public media through a controlled application endpoint,
-- or move approved assets to a separate public bucket after moderation.
insert into storage.buckets(id,name,public,file_size_limit) values
('product-images','product-images',false,5242880),('store-videos','store-videos',false,104857600),
('compliance-docs','compliance-docs',false,10485760),('proof-of-delivery','proof-of-delivery',false,10485760)
on conflict (id) do nothing;
-- No client storage policies in baseline: signed upload/download URLs issued by authenticated
-- server endpoints after store membership, moderation and order-party checks.
-- Before enabling client uploads, implement storage.objects RLS for scoped paths and test carefully.

-- PATCH (applied 8 Dec 2026): anon-readable policies call these helpers, so anon needs EXECUTE or public reads fail with 'permission denied for function manages_store'. Both return false when auth.uid() is null.
grant execute on function public.has_role(public.app_role), public.manages_store(uuid) to anon;
