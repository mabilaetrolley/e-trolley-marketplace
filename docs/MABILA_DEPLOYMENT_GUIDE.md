# E-Trolley deployment and integration guide

## Deliverables
- `mabila_marketplace.html`: clickable front-end prototype.
- The prototype uses browser memory only. Production must keep prices, stock, delivery quotes and payment verification on the server.

## Recommended production architecture
- **Frontend:** Next.js on Vercel.
- **Backend:** Supabase Postgres, Auth, Storage, Realtime and Edge Functions.
- **Payments:** Paystack South Africa. There is no setup or monthly charge; transaction charges still apply.
- **Maps:** Mapbox or Google Maps for address geocoding and route distance. Start with Mapbox's free allowance, then monitor usage.

## 1. Move the prototype into Next.js
1. Create a GitHub repository called `e-trolley`.
2. Run `npx create-next-app@latest e-trolley --typescript --tailwind --eslint --app`.
3. Convert the HTML sections into React components: `Header`, `ProductGrid`, `StoreVideo`, `CartDrawer`, `AuthModal`, `SellerPortal`, `Checkout`, `OrderTracker`.
4. Never place private Supabase or Paystack keys in browser code.

## 2. Connect Vercel and Supabase
1. Import the GitHub repository into Vercel.
2. In Vercel Marketplace, install Supabase and connect it to the project.
3. Confirm these public variables exist: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
4. Add private environment variables only to Vercel server environments: `SUPABASE_SECRET_KEY`, `PAYSTACK_SECRET_KEY` and `PAYSTACK_PUBLIC_KEY`.
5. Set separate Preview and Production values. Do not let preview deployments write to production customer data.

## 3. Core database model
Create: `profiles`, `stores`, `store_members`, `products`, `product_media`, `baskets`, `basket_items`, `addresses`, `orders`, `order_items`, `drivers`, `deliveries`, `payments`, `reviews`, `promotions` and `audit_logs`.

Minimum controls:
- Enable Row Level Security on every customer-facing table.
- Customers may read their own profile, addresses and orders.
- Retailers may update only stores and products linked through `store_members`.
- Drivers may see only assigned deliveries, with customer contact data minimised.
- Public users may read only approved, active products and stores.
- Use signed Storage URLs for private documents and proof-of-delivery media.

## 4. Product and video uploads
Create Storage buckets:
- `product-images`: public read, authenticated retailer write.
- `store-videos`: public read only after moderation.
- `compliance-docs`: private.
- `proof-of-delivery`: private, signed access.

Validate MIME type, size and duration server-side. Suggested launch limits: image 5 MB; video 100 MB or 90 seconds. Generate thumbnails and moderate content before publishing.

## 5. Delivery pricing model
The prototype uses **R25 base + R3/km after the first kilometre**, producing R37 at 5 km. This is a transparent pilot assumption, not a quoted industry tariff.

Recommended rules:
- 0–5 km: calculated fee, with R37 promotional cap during the pilot.
- 5–10 km: R37 + R4 per additional km.
- Over 10 km: scheduled delivery or merchant-specific quote.
- Add heavy-item, after-hours or multi-store surcharges only when shown before payment.
- Recalculate route distance server-side. Never trust kilometres supplied by the browser.
- Review monthly against rider pay, fuel, failed deliveries and local competitor checkout fees.

## 6. Paystack integration
1. Create a Paystack business account and complete FICA/merchant verification.
2. Add callback URL: `https://YOUR-DOMAIN.co.za/api/payments/callback`.
3. Add webhook URL: `https://YOUR-DOMAIN.co.za/api/webhooks/paystack`.
4. At checkout, post only the `order_id` to a Vercel server route.
5. Server reads authoritative order lines from Supabase, calculates goods, fees and VAT, and initializes a Paystack transaction in cents.
6. Redirect the customer to the returned authorization URL.
7. On webhook, verify Paystack's signature and independently verify the transaction reference before setting `payments.status='paid'` and `orders.status='confirmed'`.
8. Make webhook processing idempotent. One reference must never create two orders or driver jobs.
9. Do not store card numbers, CVVs or OTPs.

## 7. Logistics workflow
`pending payment -> confirmed -> accepted by store -> picking -> ready -> driver assigned -> collected -> on route -> delivered / failed / returned`

Each transition should write to `audit_logs`. Realtime can update the customer tracker. Capture driver GPS only during an active job and define a retention period.

## 8. Production readiness
- POPIA privacy notice, consent records, data-subject request process and retention schedule.
- Consumer Protection Act terms covering substitutions, refunds, delivery failures and displayed prices.
- Retailer vetting, moderation, prohibited-products rules and takedown process.
- Driver onboarding, licence checks where applicable, accident process and proof of delivery.
- Rate limiting, bot protection, input validation, backups and incident response.
- Test low-bandwidth and entry-level Android experiences; compress images and allow WhatsApp/SMS notifications.

## 9. Suggested pilot
Start with 3–5 retailers, 2–3 drivers and a 5 km service radius around Thohoyandou. Measure order acceptance, pick time, delivery time, fulfilment rate, substitutions, failed delivery rate, average basket, customer acquisition cost and contribution margin per order for 6–8 weeks before expanding.
