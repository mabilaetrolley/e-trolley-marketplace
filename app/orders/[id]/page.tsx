import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isUuid, rand } from "@/lib/constants";
import { HAPPY_PATH, STATUS_LABEL } from "@/lib/status";
import { cancelUnpaidOrder } from "../actions";

export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ paid?: string; cancelled?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) redirect(`/login?next=/orders/${id}`);

  const { data: order } = await supabase
    .from("orders").select("id,status,goods_total,delivery_total,grand_total,created_at,customer_id").eq("id", id).maybeSingle();
  if (!order || order.customer_id !== u.user.id) notFound();

  const [{ data: items }, { data: deliveries }, { data: payments }, { data: history }] = await Promise.all([
    supabase.from("order_items").select("id,store_id,product_name,quantity,unit_price").eq("order_id", id),
    supabase.from("deliveries").select("id,store_id,distance_km,fee,status").eq("order_id", id),
    supabase.from("payments").select("status,amount,verified_at").eq("order_id", id).order("verified_at", { ascending: false, nullsFirst: false }),
    supabase.from("order_status_history").select("status,note,recorded_at").eq("order_id", id).order("recorded_at"),
  ]);
  const paid = (payments ?? []).some((p) => p.status === "paid");
  const waiting = order.status === "pending_payment" && sp.paid === "1";
  const stepIndex = HAPPY_PATH.indexOf(order.status);

  return (
    <main className="page">
      {waiting && <meta httpEquiv="refresh" content="4" />}
      <h1>Order {order.id.slice(0, 8).toUpperCase()}</h1>

      {order.status === "confirmed" && paid && <div className="alert ok">Payment received. Your order is confirmed. Thank you!</div>}
      {waiting && <div className="alert ok">Thanks. We are waiting for PayFast to confirm your payment. This page refreshes automatically.</div>}
      {order.status === "pending_payment" && !waiting && (
        <div className="alert error">
          {sp.cancelled === "1" ? "Payment was not completed. " : ""}This order is reserved for 30 minutes while awaiting payment.
          <div className="row" style={{ marginTop: 10 }}>
            <a className="btn-sm" href={`/pay/${order.id}`}>Pay now</a>
            <form action={cancelUnpaidOrder}>
              <input type="hidden" name="id" value={order.id} />
              <button className="btn-sm danger" type="submit">Cancel order</button>
            </form>
          </div>
        </div>
      )}
      {order.status === "cancelled" && <div className="alert error">This order was cancelled{paid ? ". If you were charged, contact support for a refund." : " and you were not charged."}</div>}

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>{STATUS_LABEL[order.status] ?? order.status}</h2>
          <span className="muted">{new Date(order.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</span>
        </div>
        {stepIndex >= 0 && (
          <div className="tracking" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
            {[["Confirmed", 0], ["Picking", 2], ["On route", 6], ["Delivered", 7]].map(([label, at]) => (
              <div key={label as string} className={"step" + (stepIndex >= (at as number) ? " done" : "")}>{label}</div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Items</h3>
        <table className="table">
          <tbody>
            {(items ?? []).map((i) => (
              <tr key={i.id}>
                <td>{i.quantity} × {i.product_name}</td>
                <td style={{ textAlign: "right" }}>{rand(i.unit_price * i.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="fee"><span>Goods</span><b>{rand(order.goods_total)}</b></div>
        <div className="fee">
          <span>Delivery ({(deliveries ?? []).length} {(deliveries ?? []).length === 1 ? "leg" : "legs"}{(deliveries ?? []).length ? `, ${(deliveries ?? []).map((d) => `${d.distance_km} km`).join(" + ")}` : ""})</span>
          <b>{rand(order.delivery_total)}</b>
        </div>
        <div className="total"><span>Total</span><span>{rand(order.grand_total)}</span></div>
      </div>

      <div className="card">
        <h3>Timeline</h3>
        <table className="table">
          <tbody>
            {(history ?? []).map((h, i) => (
              <tr key={i}>
                <td>{STATUS_LABEL[h.status] ?? h.status}</td>
                <td className="muted">{h.note}</td>
                <td className="muted" style={{ textAlign: "right" }}>{new Date(h.recorded_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p><a href="/orders">← All orders</a></p>
    </main>
  );
}
