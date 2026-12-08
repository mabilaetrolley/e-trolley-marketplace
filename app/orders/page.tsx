import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { rand } from "@/lib/constants";
import { STATUS_LABEL } from "@/lib/status";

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

  return (
    <main className="page">
      <h1>My orders</h1>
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
