# E-Trolley

Community grocery and last-mile delivery marketplace (Thohoyandou pilot).

- `app/`, `components/`, `lib/` – Next.js (App Router) + Supabase app deployed on Vercel
- `docs/` – Supabase schema (`supabase-schema.sql`) and Kofi's deployment guide
- `prototype/index.html` – original clickable HTML prototype

## Phase 1 (built)
Customer sign-up / sign-in / password reset, profile and addresses, public catalogue with search and filters,
retailer store registration and product management, administrator store approval (audited).

## Phase 2 (built)
Trolley, checkout, server-side delivery quote (R25 + R3/km, capped R37 to 5 km, +R4/km to 10 km, one leg per store),
atomic order placement with stock reservation (docs/phase2.sql), PayFast hosted payment, verified ITN webhook
(/api/payfast/notify: signature, source IP, merchant, PayFast server confirmation, amount match, idempotent), order tracking.
Unpaid orders release their stock after 30 minutes or when cancelled.

## Phase 4a (built)
Retailer fulfilment (`/sell/orders`): accept, start picking, mark ready, reject with a reason (stock returned, refund flagged on the admin page).
Each store fulfils its own leg; the order status is derived from the legs (`docs/phase4a.sql`). Customers see per-store progress and in-app updates.

## Phase 5 (built)
Drivers and dispatch (`docs/phase5.sql`): driver applications at `/driver` with admin approval, an open job board, accept or hand back, collect, start, deliver with a proof photo (private bucket, signed links), or report a failed delivery. Logistics and admin use `/logistics` to assign, take back and watch jobs. Order status follows the slowest leg. Driver earnings are recorded in `settlements` (pilot: 100% of the leg fee, change the factor in `driver_advance`).

## Environment variables (set in Vercel)
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (public) and `SUPABASE_SECRET_KEY` (server only).

PayFast: leave `PAYFAST_MODE` unset for the sandbox (uses PayFast's public test merchant, no real money). For real payments set
`PAYFAST_MODE=live`, `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY` and `PAYFAST_PASSPHRASE` (the passphrase must also be set in the PayFast dashboard) and redeploy.

Roles are only ever assigned by server code. To make someone an administrator, run in the Supabase SQL editor:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'person@example.com'
on conflict do nothing;
```

## Next phases
Dispatch and driver portal, proof of delivery, refunds and settlements, logistics and admin reporting, product images/videos.
