import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { LANGUAGES } from "@/lib/constants";
import { addAddress, changePassword, deleteAddress, setDefaultAddress, updateProfile } from "./actions";

export const dynamic = "force-dynamic";

export default async function Account({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) redirect("/login?next=/account");

  const [{ data: profile }, { data: addresses }] = await Promise.all([
    supabase.from("profiles").select("full_name,phone,language").eq("id", user.id).maybeSingle(),
    supabase.from("addresses").select("id,label,line1,locality,is_default").eq("user_id", user.id).order("is_default", { ascending: false }),
  ]);

  return (
    <main className="page">
      <h1>My account</h1>
      <Notice error={sp.error} message={sp.message} />

      <div className="card">
        <h2>Profile</h2>
        <p className="muted">Signed in as {user.email}</p>
        <form action={updateProfile} className="form-grid">
          <div className="field">
            <label htmlFor="full_name">Full name</label>
            <input id="full_name" name="full_name" defaultValue={profile?.full_name ?? ""} required />
          </div>
          <div className="field">
            <label htmlFor="phone">Mobile number</label>
            <input id="phone" name="phone" defaultValue={profile?.phone ?? ""} />
          </div>
          <div className="field">
            <label htmlFor="language">Preferred language</label>
            <select id="language" name="language" defaultValue={profile?.language ?? "en"}>
              {LANGUAGES.map((l) => (
                <option key={l.key} value={l.key}>{l.label}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ justifyContent: "flex-end" }}>
            <button className="primary" type="submit">Save profile</button>
          </div>
        </form>
      </div>

      <div className="card">
        <h2>Delivery addresses</h2>
        {(addresses ?? []).length === 0 && <p className="muted">No saved addresses yet.</p>}
        <table className="table">
          <tbody>
            {(addresses ?? []).map((a) => (
              <tr key={a.id}>
                <td>
                  <b>{a.label}</b> {a.is_default && <span className="tag approved">Default</span>}
                  <br />
                  <span className="muted">{[a.line1, a.locality].filter(Boolean).join(", ")}</span>
                </td>
                <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                  {!a.is_default && (
                    <form action={setDefaultAddress} style={{ display: "inline" }}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="btn-sm light" type="submit">Make default</button>
                    </form>
                  )}{" "}
                  <form action={deleteAddress} style={{ display: "inline" }}>
                    <input type="hidden" name="id" value={a.id} />
                    <button className="btn-sm danger" type="submit">Remove</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 style={{ marginTop: 20 }}>Add an address</h3>
        <form action={addAddress} className="form-grid">
          <div className="field">
            <label htmlFor="label">Label</label>
            <input id="label" name="label" placeholder="Home, Work..." />
          </div>
          <div className="field">
            <label htmlFor="locality">Suburb / village</label>
            <input id="locality" name="locality" placeholder="Thohoyandou" />
          </div>
          <div className="field full">
            <label htmlFor="line1">Street address</label>
            <input id="line1" name="line1" required />
          </div>
          <div className="field full">
            <label><input type="checkbox" name="is_default" style={{ width: "auto" }} /> Make this my default address</label>
          </div>
          <div className="field full">
            <button className="primary" type="submit">Save address</button>
          </div>
        </form>
        <p className="muted">Checkout will confirm that your address is inside the delivery zone.</p>
      </div>

      <div className="card" id="password">
        <h2>Change password</h2>
        <form action={changePassword} className="stack" style={{ maxWidth: 360 }}>
          <div className="field">
            <label htmlFor="pw">New password (min. 8 characters)</label>
            <input id="pw" name="password" type="password" minLength={8} required autoComplete="new-password" />
          </div>
          <button className="ghost" type="submit">Update password</button>
        </form>
      </div>
    </main>
  );
}
