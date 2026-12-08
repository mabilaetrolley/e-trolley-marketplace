import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { categoryLabel } from "@/lib/constants";
import { decideStore } from "./actions";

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
    .in("action", ["retailer_rejected_needs_refund", "order_failed_needs_refund", "late_payment_needs_refund", "payment_amount_mismatch"])
    .order("created_at", { ascending: false })
    .limit(20);
  const order = { pending: 0, approved: 1, suspended: 2 } as Record<string, number>;
  const sorted = [...(stores ?? [])].sort((a, b) => order[a.status] - order[b.status]);

  return (
    <main className="page">
      <h1>Administrator</h1>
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
        <p className="muted">Refunds are paid back through your PayFast dashboard for now. An in-app refund workflow is planned.</p>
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
