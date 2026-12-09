import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { categoryLabel } from "@/lib/constants";
import { listDocs, DOC_LABEL } from "@/lib/docs";
import { decideDriver, decideStore, grantLogistics } from "./actions";

export const dynamic = "force-dynamic";

export default async function Admin({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/admin");
  if (!(await hasRole(data.user.id, "admin"))) notFound();

  const admin = createAdminClient();
  const [{ data: stores }, { count: customers }, { count: products }] = await Promise.all([
    admin.from("stores").select("id,name,category,address,status,created_at").order("created_at", { ascending: false }),
    admin.from("user_roles").select("user_id", { count: "exact", head: true }).eq("role", "customer"),
    admin.from("products").select("id", { count: "exact", head: true }),
  ]);
  const { data: attention } = await admin
    .from("audit_logs")
    .select("id,action,entity_id,metadata,created_at")
    .in("action", ["retailer_rejected_needs_refund", "order_failed_needs_refund", "late_payment_needs_refund", "payment_amount_mismatch", "delivery_failed_needs_attention"])
    .order("created_at", { ascending: false })
    .limit(20);
  const { data: driverRows } = await admin.from("drivers").select("user_id,approved,available,vehicle_type,vehicle_reg,applied_at,decided_at,decision_note").order("applied_at", { ascending: false });
  const dIds = (driverRows ?? []).map((d) => d.user_id);
  const { data: dProfs } = dIds.length ? await admin.from("profiles").select("id,full_name,phone").in("id", dIds) : { data: [] };
  const dState = (d: { approved: boolean; decided_at: string | null }) => (d.approved ? "approved" : d.decided_at ? "suspended" : "pending");
  const dRank = { pending: 0, approved: 1, suspended: 2 } as Record<string, number>;
  const dSorted = [...(driverRows ?? [])].sort((a, b) => dRank[dState(a)] - dRank[dState(b)]);
  const driverDocs: Record<string, { kind: string; name: string; url: string }[]> = {};
  for (const d of driverRows ?? []) driverDocs[d.user_id] = await listDocs("drivers", d.user_id);
  const storeDocs: Record<string, { kind: string; name: string; url: string }[]> = {};
  for (const st of stores ?? []) storeDocs[st.id] = await listDocs("stores", st.id);
  const docLinks = (docs: { kind: string; name: string; url: string }[]) => docs.length === 0
    ? <span className="muted"> · no documents</span>
    : <><br /><span className="muted">Documents: </span>{docs.map((x) => <a key={x.name} href={x.url} target="_blank" rel="noreferrer" style={{ marginRight: 10 }}>{(DOC_LABEL[x.kind] ?? x.kind).split(" (")[0]}</a>)}</>;
  const order = { pending: 0, approved: 1, suspended: 2 } as Record<string, number>;
  const sorted = [...(stores ?? [])].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <main className="page">
      <h1>Administrator</h1>
      <p><a className="primary" style={{ display: "inline-block" }} href="/admin/money">Refunds and payouts</a> <a className="ghost" style={{ display: "inline-block", border: "1px solid var(--line)", borderRadius: 8, padding: "8px 14px" }} href="/admin/pilot">Pilot readiness</a></p>
      <Notice error={sp.error} message={sp.message} />
      <div className="card">
        <div className="row" style={{ gap: 30 }}>
          <div><div className="price">{customers ?? 0}</div><span className="muted">customers</span></div>
          <div><div className="price">{(stores ?? []).length}</div><span className="muted">stores</span></div>
          <div><div className="price">{products ?? 0}</div><span className="muted">products</span></div>
        </div>
      </div>
      <div className="card">
        <h2>Needs attention (refunds)</h2>
        {(attention ?? []).length === 0 && <p className="muted">Nothing needs a refund or review.</p>}
        <table className="table">
          <tbody>
            {(attention ?? []).map((a) => (
              <tr key={a.id}>
                <td><span className="tag pending">{a.action.replace(/_/g, " ")}</span></td>
                <td className="muted">{a.entity_id ? `Ref ${String(a.entity_id).slice(0, 8).toUpperCase()}` : ""} {JSON.stringify(a.metadata)}</td>
                <td className="muted" style={{ whiteSpace: "nowrap" }}>{new Date(a.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">Record and track these on the <a href="/admin/money">Refunds and payouts</a> page, then pay the refund in your PayFast dashboard.</p>
      </div>
      <div className="card">
        <h2>Drivers</h2>
        {dSorted.length === 0 && <p className="muted">No driver applications yet.</p>}
        <table className="table">
          <tbody>
            {dSorted.map((d) => {
              const p = (dProfs ?? []).find((x) => x.id === d.user_id);
              const st = dState(d);
              return (
                <tr key={d.user_id}>
                  <td>
                    <b>{p?.full_name || "Unnamed"}</b> <span className={`tag ${st}`}>{st}</span>
                    <br />
                    <span className="muted">{d.vehicle_type}{d.vehicle_reg ? ` · ${d.vehicle_reg}` : ""} · {p?.phone ?? "no phone"}{d.decision_note ? ` · ${d.decision_note}` : ""}</span>
                    {docLinks(driverDocs[d.user_id] ?? [])}
                  </td>
                  <td style={{ width: 380 }}>
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      {st !== "approved" && (
                        <form action={decideDriver}>
                          <input type="hidden" name="id" value={d.user_id} />
                          <input type="hidden" name="decision" value="approve" />
                          <button className="btn-sm" type="submit">Approve</button>
                        </form>
                      )}
                      {st !== "suspended" && (
                        <form action={decideDriver} className="row" style={{ flexWrap: "nowrap" }}>
                          <input type="hidden" name="id" value={d.user_id} />
                          <input type="hidden" name="decision" value="suspend" />
                          <input name="reason" placeholder="Reason (required)" aria-label="Reason" />
                          <button className="btn-sm danger" type="submit">{st === "pending" ? "Decline" : "Suspend"}</button>
                        </form>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <form action={grantLogistics} className="row" style={{ marginTop: 14 }}>
          <input name="email" type="email" placeholder="Give dispatch access to (email)" aria-label="Email" style={{ padding: 8, border: "1px solid var(--line)", borderRadius: 8, minWidth: 260 }} />
          <button className="btn-sm" type="submit">Grant dispatch access</button>
        </form>
      </div>
      <div className="card">
        <h2>Stores</h2>
        {sorted.length === 0 && <p className="muted">No stores have applied yet.</p>}
        <table className="table">
          <tbody>
            {sorted.map((s) => (
              <tr key={s.id}>
                <td>
                  <b>{s.name}</b> <span className={`tag ${s.status}`}>{s.status}</span>
                  <br />
                  <span className="muted">{categoryLabel(s.category)} · {s.address}</span>
                  {docLinks(storeDocs[s.id] ?? [])}
                </td>
                <td style={{ width: 380 }}>
                  <div className="row" style={{ flexWrap: "nowrap" }}>
                    {s.status !== "approved" && (
                      <form action={decideStore}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="decision" value="approve" />
                        <button className="btn-sm" type="submit">Approve</button>
                      </form>
                    )}
                    {s.status !== "suspended" && (
                      <form action={decideStore} className="row" style={{ flexWrap: "nowrap" }}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="decision" value="suspend" />
                        <input name="reason" placeholder="Reason (required)" aria-label="Reason" />
                        <button className="btn-sm danger" type="submit">Suspend</button>
                      </form>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
