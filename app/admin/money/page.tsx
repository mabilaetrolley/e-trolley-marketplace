import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { rand } from "@/lib/constants";
import { completeRefund, generateStorePayouts, markPayoutPaid, recordRefund } from "./actions";

export const dynamic = "force-dynamic";

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" }) : "");
const input = { padding: 7, border: "1px solid var(--line)", borderRadius: 8 } as const;

export default async function Money({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/admin/money");
  if (!(await hasRole(data.user.id, "admin"))) notFound();
  const admin = createAdminClient();

  // Legs that need a refund: rejected by the store, or the delivery failed.
  const { data: badLegs } = await admin.from("deliveries").select("id,order_id,store_id,fee,status,fulfilment_status,failure_reason,fulfilment_note")
    .or("fulfilment_status.eq.rejected,status.in.(failed,returned)").limit(100);
  const { data: refunds } = await admin.from("refunds").select("id,order_id,delivery_id,amount,status,reason,provider_reference,created_at,processed_at").order("created_at", { ascending: false }).limit(60);
  const refunded = new Set((refunds ?? []).filter((r) => r.status !== "cancelled").map((r) => r.delivery_id));
  const needs = (badLegs ?? []).filter((l) => !refunded.has(l.id));

  const { data: settlements } = await admin.from("settlements").select("id,store_id,driver_id,order_id,amount,gross,status,reference,created_at,paid_at").order("created_at", { ascending: false }).limit(120);
  const { data: delivered } = await admin.from("deliveries").select("id").eq("status", "delivered");
  const { data: storeSettled } = await admin.from("settlements").select("delivery_id").not("store_id", "is", null).not("delivery_id", "is", null);
  const unsettled = (delivered ?? []).length - new Set((storeSettled ?? []).map((x) => x.delivery_id)).size;

  const orderIds = [...new Set([...needs.map((l) => l.order_id), ...(refunds ?? []).map((r) => r.order_id), ...(settlements ?? []).map((x) => x.order_id)].filter(Boolean))] as string[];
  const storeIds = [...new Set([...needs.map((l) => l.store_id), ...(settlements ?? []).map((x) => x.store_id)].filter(Boolean))] as string[];
  const driverIds = [...new Set((settlements ?? []).map((x) => x.driver_id).filter(Boolean))] as string[];
  const [{ data: items }, { data: stores }, { data: profs }, { data: orders }] = await Promise.all([
    needs.length ? admin.from("order_items").select("order_id,store_id,quantity,unit_price").in("order_id", needs.map((l) => l.order_id)) : { data: [] },
    storeIds.length ? admin.from("stores").select("id,name").in("id", storeIds) : { data: [] },
    driverIds.length ? admin.from("profiles").select("id,full_name").in("id", driverIds) : { data: [] },
    orderIds.length ? admin.from("orders").select("id,customer_id").in("id", orderIds) : { data: [] },
  ]);
  const { data: custs } = (orders ?? []).length ? await admin.from("profiles").select("id,full_name,phone").in("id", (orders ?? []).map((o) => o.customer_id)) : { data: [] };
  const ref = (id: string) => id.slice(0, 8).toUpperCase();
  const storeName = (id: string | null) => (stores ?? []).find((x) => x.id === id)?.name ?? "Store";
  const customer = (orderId: string) => (custs ?? []).find((c) => c.id === (orders ?? []).find((o) => o.id === orderId)?.customer_id);
  const goods = (l: { order_id: string; store_id: string }) => (items ?? []).filter((i) => i.order_id === l.order_id && i.store_id === l.store_id).reduce((t, i) => t + i.quantity * Number(i.unit_price), 0);

  const owed = (refunds ?? []).filter((r) => r.status === "requested");
  const pendingPay = (settlements ?? []).filter((x) => x.status === "pending");
  const sum = (a: { amount: number | string }[]) => a.reduce((t, x) => t + Number(x.amount), 0);

  return (
    <main className="page">
      <h1>Refunds and payouts</h1>
      <p><a href="/admin">← Back to admin</a></p>
      <Notice error={sp.error} message={sp.message} />
      <div className="card">
        <div className="row" style={{ gap: 30 }}>
          <div><div className="price">{needs.length}</div><span className="muted">need a refund decision</span></div>
          <div><div className="price">{rand(sum(owed))}</div><span className="muted">refunds to pay in PayFast</span></div>
          <div><div className="price">{rand(sum(pendingPay.filter((x) => x.store_id)))}</div><span className="muted">owed to stores</span></div>
          <div><div className="price">{rand(sum(pendingPay.filter((x) => x.driver_id)))}</div><span className="muted">owed to drivers</span></div>
        </div>
      </div>

      <div className="card">
        <h2>Needs a refund</h2>
        {needs.length === 0 && <p className="muted">Nothing needs a refund.</p>}
        <table className="table">
          <tbody>
            {needs.map((l) => {
              const max = goods(l) + Number(l.fee ?? 0);
              const c = customer(l.order_id);
              return (
                <tr key={l.id}>
                  <td>
                    <b>Order {ref(l.order_id)}</b> · {storeName(l.store_id)}{" "}
                    <span className="tag suspended">{l.fulfilment_status === "rejected" ? "store rejected" : "delivery failed"}</span>
                    <br /><span className="muted">{l.fulfilment_status === "rejected" ? l.fulfilment_note : l.failure_reason} · customer: {c?.full_name ?? "unknown"} {c?.phone ?? ""} · goods {rand(goods(l))} + delivery {rand(Number(l.fee ?? 0))}</span>
                  </td>
                  <td style={{ width: 360 }}>
                    <form action={recordRefund} className="row" style={{ flexWrap: "nowrap" }}>
                      <input type="hidden" name="delivery_id" value={l.id} />
                      <input name="amount" defaultValue={max.toFixed(2)} inputMode="decimal" aria-label="Amount" style={{ ...input, width: 90 }} />
                      <input name="reason" placeholder="Note (optional)" aria-label="Note" style={{ ...input, width: 140 }} />
                      <button className="btn-sm" type="submit">Record refund</button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted">Failed deliveries: confirm the parcel is back with the store before refunding. The suggested amount is goods plus the delivery fee for that part.</p>
      </div>

      <div className="card">
        <h2>Refunds</h2>
        {(refunds ?? []).length === 0 && <p className="muted">No refunds recorded yet.</p>}
        <table className="table">
          <tbody>
            {(refunds ?? []).map((r) => (
              <tr key={r.id}>
                <td>
                  <b>Order {r.order_id ? ref(r.order_id) : ""}</b> · {rand(Number(r.amount))} <span className={`tag ${r.status === "refunded" ? "approved" : "pending"}`}>{r.status === "refunded" ? "paid" : "to pay"}</span>
                  <br /><span className="muted">{r.reason ?? ""} {r.status === "refunded" ? `· ref ${r.provider_reference} · ${fmt(r.processed_at)}` : `· recorded ${fmt(r.created_at)}`}</span>
                </td>
                <td style={{ width: 330 }}>
                  {r.status === "requested" && (
                    <form action={completeRefund} className="row" style={{ flexWrap: "nowrap" }}>
                      <input type="hidden" name="id" value={r.id} />
                      <input name="reference" placeholder="PayFast reference" aria-label="Reference" style={{ ...input, width: 170 }} />
                      <button className="btn-sm" type="submit">Mark as paid</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Payouts to stores and drivers</h2>
          <form action={generateStorePayouts}><button className="btn-sm" type="submit">Create store payouts{unsettled > 0 ? ` (${unsettled} new)` : ""}</button></form>
        </div>
        <p className="muted">Store payout = the store&apos;s goods total for each delivered order, less the platform commission ({process.env.COMMISSION_PERCENT ?? "0"}%, set <code>COMMISSION_PERCENT</code> in Vercel). Driver payouts are created automatically when a job is delivered. Pay by EFT, then mark as paid with the reference.</p>
        {(settlements ?? []).length === 0 && <p className="muted">No payouts yet.</p>}
        <table className="table">
          <tbody>
            {(settlements ?? []).map((x) => (
              <tr key={x.id}>
                <td>
                  <b>{x.store_id ? storeName(x.store_id) : (profs ?? []).find((p) => p.id === x.driver_id)?.full_name ?? "Driver"}</b> <span className="tag">{x.store_id ? "store" : "driver"}</span>{" "}
                  <span className={`tag ${x.status === "paid" ? "approved" : "pending"}`}>{x.status}</span>
                  <br /><span className="muted">Order {x.order_id ? ref(x.order_id) : ""}{x.gross ? ` · goods ${rand(Number(x.gross))}` : ""} · {x.status === "paid" ? `ref ${x.reference} · ${fmt(x.paid_at)}` : fmt(x.created_at)}</span>
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}><b>{rand(Number(x.amount))}</b></td>
                <td style={{ width: 300 }}>
                  {x.status === "pending" && (
                    <form action={markPayoutPaid} className="row" style={{ flexWrap: "nowrap" }}>
                      <input type="hidden" name="id" value={x.id} />
                      <input name="reference" placeholder="EFT reference" aria-label="Reference" style={{ ...input, width: 150 }} />
                      <button className="btn-sm" type="submit">Mark paid</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
