import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { rand } from "@/lib/constants";
import { fulfil } from "./actions";

export const dynamic = "force-dynamic";

const LEG_LABEL: Record<string, string> = {
  new: "New order", accepted: "Accepted", picking: "Picking", ready: "Ready for driver", rejected: "Rejected",
};

type Leg = {
  id: string; order_id: string; store_id: string; fulfilment_status: string; fulfilment_note: string | null;
  orders: { id: string; status: string; created_at: string; customer_id: string; address_id: string | null } | { id: string; status: string; created_at: string; customer_id: string; address_id: string | null }[];
};

export default async function SellerOrders({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/sell/orders");

  const { data: memberships } = await supabase.from("store_members").select("store_id, stores(id,name)");
  const stores = (memberships ?? [])
    .map((m) => (Array.isArray(m.stores) ? m.stores[0] : m.stores))
    .filter(Boolean) as unknown as { id: string; name: string }[];
  const storeIds = stores.map((s) => s.id);
  if (storeIds.length === 0) redirect("/sell");

  // Retailer-safe view: only this store's lines, the customer's first name and delivery suburb. Nothing else.
  const admin = createAdminClient();
  const { data: legsRaw } = await admin
    .from("deliveries")
    .select("id,order_id,store_id,fulfilment_status,fulfilment_note,orders!inner(id,status,created_at,customer_id,address_id)")
    .in("store_id", storeIds)
    .not("orders.status", "in", "(pending_payment,cancelled)")
    .order("created_at", { ascending: false })
    .limit(60);
  const legs = (legsRaw ?? []) as unknown as Leg[];
  const orderIds = [...new Set(legs.map((l) => l.order_id))];
  const [{ data: items }, { data: profiles }, { data: addresses }] = orderIds.length
    ? await Promise.all([
        admin.from("order_items").select("order_id,store_id,product_name,quantity,unit_price").in("order_id", orderIds).in("store_id", storeIds),
        admin.from("profiles").select("id,full_name").in("id", legs.map((l) => (Array.isArray(l.orders) ? l.orders[0] : l.orders).customer_id)),
        admin.from("addresses").select("id,locality").in("id", legs.map((l) => (Array.isArray(l.orders) ? l.orders[0] : l.orders).address_id).filter(Boolean) as string[]),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const { data: pays } = await admin.from("settlements").select("amount,status,reference,paid_at,created_at").in("store_id", storeIds).order("created_at", { ascending: false }).limit(10);
  const owing = (pays ?? []).filter((p) => p.status === "pending").reduce((t, p) => t + Number(p.amount), 0);
  const paidOut = (pays ?? []).filter((p) => p.status === "paid").reduce((t, p) => t + Number(p.amount), 0);
  const rank = { new: 0, accepted: 1, picking: 2, ready: 3, rejected: 4 } as Record<string, number>;
  const sorted = [...legs].sort((a, b) => rank[a.fulfilment_status] - rank[b.fulfilment_status]);
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? "Store";

  const btn = (l: Leg, action: string, label: string, cls = "btn-sm") => (
    <form action={fulfil} key={action}>
      <input type="hidden" name="order_id" value={l.order_id} />
      <input type="hidden" name="store_id" value={l.store_id} />
      <input type="hidden" name="action" value={action} />
      <button className={cls} type="submit">{label}</button>
    </form>
  );

  return (
    <main className="page">
      <h1>Incoming orders</h1>
      <p><a href="/sell">← Back to products</a></p>
      <Notice error={sp.error} message={sp.message} />
      <div className="card"><div className="row" style={{ gap: 30 }}><div><div className="price">{rand(owing)}</div><span className="muted">owed to you (delivered orders)</span></div><div><div className="price">{rand(paidOut)}</div><span className="muted">paid out (latest 10)</span></div></div></div>
      {sorted.length === 0 && <div className="empty"><b>No paid orders yet.</b><p>New orders appear here as soon as the customer&apos;s payment is confirmed.</p></div>}
      {sorted.map((l) => {
        const o = Array.isArray(l.orders) ? l.orders[0] : l.orders;
        const lines = (items ?? []).filter((i) => i.order_id === l.order_id && i.store_id === l.store_id);
        const subtotal = lines.reduce((t, i) => t + i.quantity * Number(i.unit_price), 0);
        const first = (profiles ?? []).find((p) => p.id === o.customer_id)?.full_name?.split(" ")[0] ?? "Customer";
        const suburb = (addresses ?? []).find((a) => a.id === o.address_id)?.locality ?? "";
        const open = ["new", "accepted", "picking"].includes(l.fulfilment_status);
        return (
          <div className="card" key={l.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3 style={{ margin: 0 }}>Order {l.order_id.slice(0, 8).toUpperCase()} · {storeName(l.store_id)}</h3>
              <span className={`tag ${l.fulfilment_status === "rejected" ? "suspended" : l.fulfilment_status === "new" ? "pending" : "approved"}`}>{LEG_LABEL[l.fulfilment_status]}</span>
            </div>
            <p className="muted">
              {first}{suburb ? ` · deliver to ${suburb}` : ""} · {new Date(o.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}
            </p>
            <table className="table">
              <tbody>
                {lines.map((i, k) => (
                  <tr key={k}><td>{i.quantity} × {i.product_name}</td><td style={{ textAlign: "right" }}>{rand(i.quantity * Number(i.unit_price))}</td></tr>
                ))}
                <tr><td><b>Your goods total</b></td><td style={{ textAlign: "right" }}><b>{rand(subtotal)}</b></td></tr>
              </tbody>
            </table>
            {l.fulfilment_status === "rejected" && <p className="muted">Reason: {l.fulfilment_note}</p>}
            {open && (
              <div className="row" style={{ marginTop: 10 }}>
                {l.fulfilment_status === "new" && btn(l, "accept", "Accept order")}
                {l.fulfilment_status === "accepted" && btn(l, "start_picking", "Start picking")}
                {l.fulfilment_status === "picking" && btn(l, "mark_ready", "Mark ready for driver")}
                <form action={fulfil} className="row" style={{ flexWrap: "nowrap" }}>
                  <input type="hidden" name="order_id" value={l.order_id} />
                  <input type="hidden" name="store_id" value={l.store_id} />
                  <input type="hidden" name="action" value="reject" />
                  <input name="note" placeholder="Reason to reject" aria-label="Reason" style={{ padding: 7, border: "1px solid var(--line)", borderRadius: 8 }} />
                  <button className="btn-sm danger" type="submit">Reject</button>
                </form>
              </div>
            )}
          </div>
        );
      })}
    </main>
  );
}
