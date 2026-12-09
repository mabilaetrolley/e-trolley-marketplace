import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { rand } from "@/lib/constants";
import { legStage } from "@/lib/legs";
import { assignJob, pullBack } from "./actions";

export const dynamic = "force-dynamic";

type Leg = { id: string; order_id: string; store_id: string; driver_id: string | null; status: string; fulfilment_status: string; distance_km: number | null; fee: number | null; failure_reason: string | null; assigned_at: string | null; delivered_at: string | null };
const COLS = "id,order_id,store_id,driver_id,status,fulfilment_status,distance_km,fee,failure_reason,assigned_at,delivered_at";

export default async function Logistics({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/logistics");
  if (!(await hasRole(data.user.id, "logistics")) && !(await hasRole(data.user.id, "admin"))) notFound();

  const admin = createAdminClient();
  const [{ data: openRaw }, { data: activeRaw }, { data: failedRaw }, { data: doneRaw }, { data: drivers }] = await Promise.all([
    admin.from("deliveries").select(COLS).eq("status", "unassigned").eq("fulfilment_status", "ready").order("created_at"),
    admin.from("deliveries").select(COLS).in("status", ["assigned", "collected", "en_route"]).order("assigned_at"),
    admin.from("deliveries").select(COLS).eq("status", "failed").order("assigned_at", { ascending: false }).limit(10),
    admin.from("deliveries").select(COLS).eq("status", "delivered").order("delivered_at", { ascending: false }).limit(8),
    admin.from("drivers").select("user_id,approved,available,vehicle_type,vehicle_reg").eq("approved", true),
  ]);
  const open = (openRaw ?? []) as Leg[];
  const active = (activeRaw ?? []) as Leg[];
  const failed = (failedRaw ?? []) as Leg[];
  const done = (doneRaw ?? []) as Leg[];
  const all = [...open, ...active, ...failed, ...done];
  const orderIds = [...new Set(all.map((l) => l.order_id))];
  const storeIds = [...new Set(all.map((l) => l.store_id))];
  const driverIds = (drivers ?? []).map((d) => d.user_id);
  const [{ data: orders }, { data: stores }, { data: profs }] = await Promise.all([
    orderIds.length ? admin.from("orders").select("id,customer_id,address_id,created_at").in("id", orderIds) : { data: [] },
    storeIds.length ? admin.from("stores").select("id,name").in("id", storeIds) : { data: [] },
    driverIds.length ? admin.from("profiles").select("id,full_name,phone").in("id", driverIds) : { data: [] },
  ]);
  const { data: addrs } = (orders ?? []).length
    ? await admin.from("addresses").select("id,locality").in("id", (orders ?? []).map((o) => o.address_id).filter(Boolean) as string[])
    : { data: [] };

  const ref = (id: string) => id.slice(0, 8).toUpperCase();
  const storeName = (id: string) => (stores ?? []).find((x) => x.id === id)?.name ?? "Store";
  const suburb = (orderId: string) => (addrs ?? []).find((a) => a.id === (orders ?? []).find((o) => o.id === orderId)?.address_id)?.locality ?? "";
  const ordered = (orderId: string) => {
    const o = (orders ?? []).find((x) => x.id === orderId);
    return o ? Math.max(0, Math.round((Date.now() - new Date(o.created_at).getTime()) / 60000)) : 0;
  };
  const driverName = (id: string | null) => {
    const p = (profs ?? []).find((x) => x.id === id);
    return p?.full_name || "Driver";
  };
  const load = (id: string) => active.filter((a) => a.driver_id === id).length;
  const sortedDrivers = [...(drivers ?? [])].sort((a, b) => Number(b.available) - Number(a.available) || load(a.user_id) - load(b.user_id));
  const online = sortedDrivers.filter((d) => d.available).length;

  return (
    <main className="page">
      <h1>Dispatch</h1>
      <Notice error={sp.error} message={sp.message} />
      <div className="card">
        <div className="row" style={{ gap: 30 }}>
          <div><div className="price">{open.length}</div><span className="muted">waiting for a driver</span></div>
          <div><div className="price">{active.length}</div><span className="muted">in progress</span></div>
          <div><div className="price">{online}/{sortedDrivers.length}</div><span className="muted">drivers online</span></div>
          <div><div className="price">{failed.length}</div><span className="muted">failed deliveries</span></div>
        </div>
      </div>

      <div className="card">
        <h2>Waiting for a driver</h2>
        {open.length === 0 && <p className="muted">Nothing is waiting. Ready orders appear here and on the drivers&apos; job board.</p>}
        <table className="table">
          <tbody>
            {open.map((l) => (
              <tr key={l.id}>
                <td>
                  <b>Order {ref(l.order_id)}</b> · {storeName(l.store_id)} → {suburb(l.order_id) || "customer"}
                  <br /><span className="muted">{l.distance_km} km · fee {rand(Number(l.fee ?? 0))} · ordered {ordered(l.order_id)} min ago</span>
                </td>
                <td style={{ width: 340 }}>
                  <form action={assignJob} className="row" style={{ flexWrap: "nowrap" }}>
                    <input type="hidden" name="delivery_id" value={l.id} />
                    <select name="driver_id" required defaultValue="" aria-label="Driver">
                      <option value="" disabled>Choose driver…</option>
                      {sortedDrivers.map((d) => (
                        <option key={d.user_id} value={d.user_id}>{driverName(d.user_id)} · {d.available ? "online" : "offline"} · {load(d.user_id)} active</option>
                      ))}
                    </select>
                    <button className="btn-sm" type="submit">Assign</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>In progress</h2>
        {active.length === 0 && <p className="muted">No jobs in progress.</p>}
        <table className="table">
          <tbody>
            {active.map((l) => (
              <tr key={l.id}>
                <td>
                  <b>Order {ref(l.order_id)}</b> · {storeName(l.store_id)} → {suburb(l.order_id)}{" "}
                  <span className={`tag ${legStage(l.fulfilment_status, l.status).tone}`}>{legStage(l.fulfilment_status, l.status).label}</span>
                  <br /><span className="muted">Driver: {driverName(l.driver_id)} · {l.distance_km} km</span>
                </td>
                <td style={{ width: 340 }}>
                  <form action={pullBack} className="row" style={{ flexWrap: "nowrap" }}>
                    <input type="hidden" name="delivery_id" value={l.id} />
                    <input name="note" placeholder="Reason to take back" aria-label="Reason" />
                    <button className="btn-sm light" type="submit">Take back</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Failed deliveries</h2>
        {failed.length === 0 && <p className="muted">None. Failed deliveries also appear on the admin page so the customer can be contacted and refunded.</p>}
        <table className="table">
          <tbody>
            {failed.map((l) => (
              <tr key={l.id}>
                <td><b>Order {ref(l.order_id)}</b> · {storeName(l.store_id)} → {suburb(l.order_id)}<br /><span className="muted">Driver {driverName(l.driver_id)}: {l.failure_reason}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Drivers</h2>
        {sortedDrivers.length === 0 && <p className="muted">No approved drivers yet. Approve applications on the admin page.</p>}
        <table className="table">
          <tbody>
            {sortedDrivers.map((d) => (
              <tr key={d.user_id}>
                <td><b>{driverName(d.user_id)}</b> <span className={`tag ${d.available ? "approved" : "pending"}`}>{d.available ? "online" : "offline"}</span></td>
                <td className="muted">{d.vehicle_type}{d.vehicle_reg ? ` · ${d.vehicle_reg}` : ""}</td>
                <td className="muted">{(profs ?? []).find((p) => p.id === d.user_id)?.phone}</td>
                <td style={{ textAlign: "right" }}>{load(d.user_id)} active</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {done.length > 0 && (
        <div className="card">
          <h3>Recently delivered</h3>
          <table className="table">
            <tbody>
              {done.map((l) => (
                <tr key={l.id}>
                  <td>Order {ref(l.order_id)} · {storeName(l.store_id)} → {suburb(l.order_id)}</td>
                  <td className="muted">{driverName(l.driver_id)}</td>
                  <td className="muted" style={{ textAlign: "right" }}>{l.delivered_at ? new Date(l.delivered_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" }) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
