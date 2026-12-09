import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import ProofPhoto from "@/components/ProofPhoto";
import { rand } from "@/lib/constants";
import { VEHICLES, legStage, mapsLink } from "@/lib/legs";
import DocUpload from "@/components/DocUpload";
import { DRIVER_DOCS, listDocs } from "@/lib/docs";
import { advanceJob, applyAsDriver, releaseJob, setAvailability, takeJob } from "./actions";

export const dynamic = "force-dynamic";

type Leg = { id: string; order_id: string; store_id: string; status: string; fulfilment_status: string; distance_km: number | null; fee: number | null; delivered_at: string | null };
type OrderRow = { id: string; customer_id: string; address_id: string | null; created_at: string; status: string };

export default async function DriverPortal({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/driver");
  const uid = data.user.id;
  const admin = createAdminClient();

  const { data: drv } = await admin.from("drivers").select("*").eq("user_id", uid).maybeSingle();

  // 1. Not a driver yet: application form.
  if (!drv || (!drv.approved && !drv.decided_at)) {
    const { data: prof } = await admin.from("profiles").select("phone").eq("id", uid).maybeSingle();
    const myDocs = drv ? await listDocs("drivers", uid) : [];
    return (
      <main className="page">
        <h1>Drive with E-Trolley</h1>
        <Notice error={sp.error} message={sp.message} />
        {drv && <div className="alert ok">Your application is with our team. We will notify you when it is approved. You can update your details below.</div>}
        <div className="card narrow" style={{ maxWidth: 520, margin: "0 0 18px" }}>
          <h2>{drv ? "Your application" : "Apply to deliver"}</h2>
          <p className="muted">Deliver groceries around Thohoyandou (up to 10 km). You earn the delivery fee for each job you complete.</p>
          <form action={applyAsDriver} className="stack">
            <label className="field">Phone number<input name="phone" defaultValue={prof?.phone ?? ""} required placeholder="e.g. 082 123 4567" autoComplete="tel" /></label>
            <label className="field">Vehicle
              <select name="vehicle_type" defaultValue={drv?.vehicle_type ?? ""} required>
                <option value="" disabled>Choose…</option>
                {VEHICLES.map((v) => <option key={v}>{v}</option>)}
              </select>
            </label>
            <label className="field">Vehicle registration (leave empty for bicycle or on foot)<input name="vehicle_reg" defaultValue={drv?.vehicle_reg ?? ""} /></label>
            <button className="primary" type="submit">{drv ? "Update details" : "Submit application"}</button>
          </form>
          {drv ? <DocUpload subject="driver" kinds={DRIVER_DOCS} uploaded={myDocs} /> : <p className="muted">After you submit, you can upload your ID and licence here.</p>}
        </div>
      </main>
    );
  }

  // 2. Suspended.
  if (!drv.approved) {
    return (
      <main className="page">
        <h1>Driver portal</h1>
        <div className="alert error">Your driver account is not active.{drv.decision_note ? ` Reason: ${drv.decision_note}` : ""} Please contact support.</div>
      </main>
    );
  }

  // 3. Approved driver.
  const { data: mineRaw } = await admin
    .from("deliveries")
    .select("id,order_id,store_id,status,fulfilment_status,distance_km,fee,delivered_at")
    .eq("driver_id", uid).in("status", ["assigned", "collected", "en_route"]).order("assigned_at");
  const mine = (mineRaw ?? []) as Leg[];

  const { data: boardRaw } = drv.available
    ? await admin.from("deliveries").select("id,order_id,store_id,status,fulfilment_status,distance_km,fee,delivered_at")
        .eq("status", "unassigned").eq("fulfilment_status", "ready").is("driver_id", null).order("created_at").limit(30)
    : { data: [] };
  const { data: doneRaw } = await admin
    .from("deliveries").select("id,order_id,store_id,status,fulfilment_status,distance_km,fee,delivered_at")
    .eq("driver_id", uid).eq("status", "delivered").order("delivered_at", { ascending: false }).limit(8);
  const { data: settle } = await admin.from("settlements").select("amount,status").eq("driver_id", uid);

  const board = (boardRaw ?? []) as Leg[];
  const done = (doneRaw ?? []) as Leg[];
  const all = [...mine, ...board, ...done];
  const orderIds = [...new Set(all.map((l) => l.order_id))];
  const storeIds = [...new Set(all.map((l) => l.store_id))];
  const [{ data: ordersRaw }, { data: stores }, { data: itemRows }] = orderIds.length
    ? await Promise.all([
        admin.from("orders").select("id,customer_id,address_id,created_at,status").in("id", orderIds),
        admin.from("stores").select("id,name,address,latitude,longitude").in("id", storeIds),
        admin.from("order_items").select("order_id,store_id,quantity,product_name").in("order_id", orderIds),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const orders = (ordersRaw ?? []) as OrderRow[];
  const { data: addrs } = orders.length
    ? await admin.from("addresses").select("id,line1,locality,latitude,longitude").in("id", orders.map((o) => o.address_id).filter(Boolean) as string[])
    : { data: [] };
  const mineOrders = orders.filter((o) => mine.some((m) => m.order_id === o.id));
  const { data: profs } = mineOrders.length
    ? await admin.from("profiles").select("id,full_name,phone").in("id", mineOrders.map((o) => o.customer_id))
    : { data: [] };

  const order = (id: string) => orders.find((o) => o.id === id);
  const addr = (id: string) => (addrs ?? []).find((a) => a.id === order(id)?.address_id);
  const store = (id: string) => (stores ?? []).find((x) => x.id === id);
  const lines = (l: Leg) => (itemRows ?? []).filter((i) => i.order_id === l.order_id && i.store_id === l.store_id);
  const pending = (settle ?? []).filter((x) => x.status === "pending").reduce((t, x) => t + Number(x.amount), 0);
  const ref = (id: string) => id.slice(0, 8).toUpperCase();

  return (
    <main className="page">
      <h1>Driver portal</h1>
      <Notice error={sp.error} message={sp.message} />

      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <span className={`tag ${drv.available ? "approved" : "pending"}`}>{drv.available ? "Online" : "Offline"}</span>{" "}
            <span className="muted">{drv.vehicle_type}{drv.vehicle_reg ? ` · ${drv.vehicle_reg}` : ""}</span>
          </div>
          <form action={setAvailability}>
            <input type="hidden" name="available" value={drv.available ? "off" : "on"} />
            <button className={drv.available ? "btn-sm light" : "btn-sm"} type="submit">{drv.available ? "Go offline" : "Go online"}</button>
          </form>
        </div>
        <div className="row" style={{ gap: 30, marginTop: 12 }}>
          <div><div className="price">{mine.length}</div><span className="muted">active jobs</span></div>
          <div><div className="price">{rand(pending)}</div><span className="muted">earned, awaiting payout</span></div>
        </div>
      </div>

      <h2>My jobs</h2>
      {mine.length === 0 && <div className="empty">No active jobs. {drv.available ? "Take one from the board below." : "Go online to see open jobs."}</div>}
      {mine.map((l) => {
        const a = addr(l.order_id);
        const st = store(l.store_id);
        const o = order(l.order_id);
        const cust = (profs ?? []).find((p) => p.id === o?.customer_id);
        const stage = legStage(l.fulfilment_status, l.status);
        const dropoff = a ? `${a.line1}${a.locality ? `, ${a.locality}` : ""}` : "Address not available";
        const hidden = (action: string) => (
          <>
            <input type="hidden" name="delivery_id" value={l.id} />
            <input type="hidden" name="action" value={action} />
          </>
        );
        return (
          <div className="card" key={l.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3 style={{ margin: 0 }}>Order {ref(l.order_id)}</h3>
              <span className={`tag ${stage.tone}`}>{stage.label}</span>
            </div>
            <p><b>Pickup:</b> {st?.name} · {st?.address} · <a href={mapsLink(st?.address ?? "", st?.latitude, st?.longitude)} target="_blank" rel="noreferrer">Navigate</a></p>
            <p><b>Drop-off:</b> {dropoff} · <a href={mapsLink(dropoff, a?.latitude, a?.longitude)} target="_blank" rel="noreferrer">Navigate</a></p>
            <p className="muted">
              {cust?.full_name?.split(" ")[0] ?? "Customer"}
              {l.status === "assigned" ? " · phone shows after you collect" : cust?.phone ? <> · <a href={`tel:${cust.phone}`}>{cust.phone}</a></> : " · no phone on file"}
              {" · "}{l.distance_km} km · you earn {rand(Number(l.fee ?? 0))}
            </p>
            <ul className="muted" style={{ margin: "6px 0 10px 18px" }}>
              {lines(l).map((i, k) => <li key={k}>{i.quantity} × {i.product_name}</li>)}
            </ul>

            {l.status === "assigned" && (
              <div className="row">
                <form action={advanceJob}>{hidden("collect")}<button className="btn-sm" type="submit">I have collected the order</button></form>
                <form action={releaseJob} className="row" style={{ flexWrap: "nowrap" }}>
                  <input type="hidden" name="delivery_id" value={l.id} />
                  <input name="note" placeholder="Reason to hand back" aria-label="Reason" style={{ padding: 7, border: "1px solid var(--line)", borderRadius: 8 }} />
                  <button className="btn-sm light" type="submit">Hand back</button>
                </form>
              </div>
            )}
            {l.status === "collected" && (
              <form action={advanceJob}>{hidden("start_route")}<button className="btn-sm" type="submit">Start the delivery</button></form>
            )}
            {(l.status === "collected" || l.status === "en_route") && (
              <div className="stack" style={{ marginTop: 10 }}>
                {l.status === "en_route" && (
                  <form action={advanceJob} className="stack">
                    {hidden("deliver")}
                    <ProofPhoto />
                    <button className="btn-sm" type="submit">Confirm delivered</button>
                  </form>
                )}
                <form action={advanceJob} className="row" style={{ flexWrap: "nowrap" }}>
                  {hidden("fail")}
                  <input name="note" placeholder="Why could it not be delivered?" aria-label="Failure reason" style={{ padding: 7, border: "1px solid var(--line)", borderRadius: 8, flex: 1 }} />
                  <button className="btn-sm danger" type="submit">Could not deliver</button>
                </form>
              </div>
            )}
          </div>
        );
      })}

      <h2>Open jobs</h2>
      {!drv.available && <div className="empty">You are offline. Go online to see jobs ready for collection.</div>}
      {drv.available && board.length === 0 && <div className="empty">No jobs are waiting right now. This page shows new jobs when you refresh.</div>}
      {board.map((l) => {
        const st = store(l.store_id);
        const a = addr(l.order_id);
        const n = lines(l).reduce((t, i) => t + i.quantity, 0);
        return (
          <div className="card" key={l.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <div>
                <b>{st?.name}</b> → {a?.locality ?? "customer"} <span className="muted">· {l.distance_km} km · {n} item{n === 1 ? "" : "s"}</span>
              </div>
              <div className="row">
                <b>{rand(Number(l.fee ?? 0))}</b>
                <form action={takeJob}><input type="hidden" name="delivery_id" value={l.id} /><button className="btn-sm" type="submit">Take job</button></form>
              </div>
            </div>
          </div>
        );
      })}

      {done.length > 0 && (
        <div className="card">
          <h3>Recently delivered</h3>
          <table className="table">
            <tbody>
              {done.map((l) => (
                <tr key={l.id}>
                  <td>Order {ref(l.order_id)} · {store(l.store_id)?.name}</td>
                  <td className="muted">{l.delivered_at ? new Date(l.delivered_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" }) : ""}</td>
                  <td style={{ textAlign: "right" }}>{rand(Number(l.fee ?? 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
