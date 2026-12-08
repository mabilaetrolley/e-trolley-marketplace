import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rand } from "@/lib/constants";
import { STATUS_LABEL } from "@/lib/status";
import { markNotificationsRead } from "./actions";

export const dynamic = "force-dynamic";

export default async function Orders() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/orders");
  const { data: orders } = await supabase
    .from("orders")
    .select("id,status,grand_total,created_at")
    .eq("customer_id", data.user.id)
    .order("created_at", { ascending: false });

  const { data: notes } = await supabase
    .from("notifications")
    .select("id,message,read_at,created_at")
    .eq("user_id", data.user.id)
    .order("created_at", { ascending: false })
    .limit(8);
  const unread = (notes ?? []).filter((n) => !n.read_at).length;

  return (
    <main className="page">
      <h1>My orders</h1>
      {(notes ?? []).length > 0 && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>Updates{unread ? ` (${unread} new)` : ""}</h3>
            {unread > 0 && (
              <form action={markNotificationsRead}><button className="btn-sm light" type="submit">Mark all read</button></form>
            )}
          </div>
          <table className="table">
            <tbody>
              {(notes ?? []).map((n) => (
                <tr key={n.id}>
                  <td>{n.read_at ? n.message : <b>{n.message}</b>}</td>
                  <td className="muted" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{new Date(n.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(orders ?? []).length === 0 ? (
        <div className="empty">
          <p><b>No orders yet.</b></p>
          <p><a className="chip" href="/#shop">Start shopping</a></p>
        </div>
      ) : (
        <div className="card">
          <table className="table">
            <tbody>
              {(orders ?? []).map((o) => (
                <tr key={o.id}>
                  <td>
                    <a href={`/orders/${o.id}`}><b>Order {o.id.slice(0, 8).toUpperCase()}</b></a>
                    <br />
                    <span className="muted">{new Date(o.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</span>
                  </td>
                  <td><span className={`tag ${o.status === "cancelled" ? "suspended" : o.status === "pending_payment" ? "pending" : "approved"}`}>{STATUS_LABEL[o.status] ?? o.status}</span></td>
                  <td style={{ textAlign: "right" }}><b>{rand(o.grand_total)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
