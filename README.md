# E-Trolley

Community grocery and last-mile delivery marketplace (Thohoyandou pilot).

- `app/`, `components/`, `lib/` – Next.js (App Router) + Supabase app deployed on Vercel
- `docs/` – Supabase schema (`supabase-schema.sql`) and Kofi's deployment guide
- `prototype/index.html` – original clickable HTML prototype

## Phase 1 (built)
Customer sign-up / sign-in / password reset, profile and addresses, public catalogue with search and filters,
retailer store registration and product management, administrator store approval (audited).

## Environment variables (set in Vercel)
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public) and `SUPABASE_SECRET_KEY` (server only).

Roles are only ever assigned by server code. To make someone an administrator, run in the Supabase SQL editor:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'person@example.com'
on conflict do nothing;
```

## Next phases
Cart and checkout, Paystack payments and webhooks, fulfilment, dispatch and driver portal, logistics and admin reporting.
