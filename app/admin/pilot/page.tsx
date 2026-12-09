import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

type Check = { label: string; ok: boolean; detail: string; fix?: string };

export default async function Pilot() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/admin/pilot");
  if (!(await hasRole(data.user.id, "admin"))) notFound();
  const admin = createAdminClient();

  const head = { count: "exact" as const, head: true };
  const [stores, products, drivers, pendingStores, pendingDrivers, delivered, openRefunds, pendingPay, admins] = await Promise.all([
    admin.from("stores").select("id", head).eq("status", "approved"),
    admin.from("products").select("id", head).eq("is_published", true),
    admin.from("drivers").select("user_id", head).eq("approved", true),
    admin.from("stores").select("id", head).eq("status", "pending"),
    admin.from("drivers").select("user_id", head).eq("approved", false).is("decided_at", null),
    admin.from("deliveries").select("id", head).eq("status", "delivered"),
    admin.from("refunds").select("id", head).eq("status", "requested"),
    admin.from("settlements").select("id", head).eq("status", "pending"),
    admin.from("user_roles").select("user_id", head).eq("role", "admin"),
  ]);
  const n = (r: { count: number | null }) => r.count ?? 0;

  const mode = process.env.PAYFAST_MODE ?? "sandbox";
  const mid = process.env.PAYFAST_MERCHANT_ID ?? "";
  const sandboxIds = ["10000100", "10004002", ""];
  const live = mode === "live" && !sandboxIds.includes(mid) && !!process.env.PAYFAST_MERCHANT_KEY;
  const pct = process.env.COMMISSION_PERCENT;

  const checks: Check[] = [
    { label: "PayFast is in live mode with your merchant keys", ok: live, detail: live ? "Live payments are on." : `Mode: ${mode}. Customers can only pay with test money.`, fix: "In Vercel, set PAYFAST_MODE=live, PAYFAST_MERCHANT_ID, PAYFAST_MERCHANT_KEY and PAYFAST_PASSPHRASE, then redeploy." },
    { label: "At least 3 approved stores", ok: n(stores) >= 3, detail: `${n(stores)} approved, ${n(pendingStores)} waiting for review.`, fix: "Invite stores to register at /sell, then approve them above." },
    { label: "Products are published", ok: n(products) >= 15, detail: `${n(products)} published products (aim for 15 or more).`, fix: "Ask each store to add and publish its products." },
    { label: "At least 2 approved drivers", ok: n(drivers) >= 2, detail: `${n(drivers)} approved, ${n(pendingDrivers)} applications waiting.`, fix: "Have drivers apply at /driver, upload their documents, then approve them." },
    { label: "An administrator account exists", ok: n(admins) >= 1, detail: `${n(admins)} admin account(s).`, fix: "Tell the developer which email should be admin." },
    { label: "Platform commission is decided", ok: pct !== undefined, detail: pct !== undefined ? `Platform keeps ${pct}% of store goods.` : "Not set, so the platform keeps 0%.", fix: "Set COMMISSION_PERCENT in Vercel (for example 10)." },
    { label: "A full test order has been delivered", ok: n(delivered) >= 1, detail: `${n(delivered)} delivered job(s) so far.`, fix: "Run the dry run below with real accounts." },
    { label: "No refunds or payouts left unpaid", ok: n(openRefunds) === 0 && n(pendingPay) === 0, detail: `${n(openRefunds)} refund(s) to pay, ${n(pendingPay)} payout(s) pending.`, fix: "Clear them on the Refunds and payouts page." },
  ];
  const manual = [
    "Customer sign-up emails: connect an email provider in Supabase (Authentication, Emails, SMTP) so confirmation and reset emails always arrive.",
    "PayFast account is verified and a small real payment has been made and refunded as a test.",
    "Bank details collected from each store and driver for EFT payouts.",
    "Terms, privacy notice and returns policy reviewed by a legal adviser, and an Information Officer named for POPIA.",
    "Each driver has a phone with data, and knows to use Go online, Take job, Collected, Start, and the delivery photo.",
    "A support phone number or WhatsApp line is ready, because the Help page currently only offers email.",
  ];
  const done = checks.filter((c) => c.ok).length;

  return (
    <main className="page">
      <h1>Pilot readiness</h1>
      <p><a href="/admin">← Back to admin</a></p>
      <div className="card">
        <div className="price">{done} of {checks.length} automatic checks passed</div>
        <table className="table">
          <tbody>
            {checks.map((c) => (
              <tr key={c.label}>
                <td style={{ width: 90 }}><span className={`tag ${c.ok ? "approved" : "pending"}`}>{c.ok ? "Ready" : "To do"}</span></td>
                <td><b>{c.label}</b><br /><span className="muted">{c.detail}{!c.ok && c.fix ? ` ${c.fix}` : ""}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Things only you can confirm</h2>
        <ul>{manual.map((m) => <li key={m} style={{ margin: "6px 0" }}>{m}</li>)}</ul>
      </div>

      <div className="card">
        <h2>Dry run (30 minutes, before opening to the public)</h2>
        <ol>
          <li>Three stores register at <a href="/sell">/sell</a>, upload documents and add products. You approve them.</li>
          <li>Two drivers apply at <a href="/driver">/driver</a> and upload ID and licence. You approve them.</li>
          <li>A friend orders from two stores, to an address in Thohoyandou. Check the delivery fee matches the distance.</li>
          <li>Each store accepts, picks and marks ready. One store rejects its part to test the refund.</li>
          <li>Drivers go online, take a job each, collect, start and deliver with a photo. One reports a failed delivery.</li>
          <li>Check the customer sees every step and the delivery photo, and gets the refund note.</li>
          <li>On <a href="/admin/money">Refunds and payouts</a>: record and pay the refund, create store payouts, mark them paid.</li>
        </ol>
      </div>
    </main>
  );
}
