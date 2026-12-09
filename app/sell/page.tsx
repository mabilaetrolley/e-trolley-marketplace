import { createClient } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { CATEGORIES, categoryLabel, rand } from "@/lib/constants";
import DocUpload from "@/components/DocUpload";
import { STORE_DOCS, listDocs } from "@/lib/docs";
import { addProduct, registerStore, updateProduct } from "./actions";

export const dynamic = "force-dynamic";

type StoreRow = { id: string; name: string; status: string; category: string; address: string | null };

export default async function Sell({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;

  if (!user) {
    return (
      <main className="page">
        <div className="card">
          <h1>Sell on E-Trolley</h1>
          <p>
            List your store, upload your products and baskets, and reach customers in your community. Registration is free and
            every store is reviewed before it goes live.
          </p>
          <div className="row">
            <a className="primary" href="/signup">Create an account</a>
            <a className="ghost" href="/login?next=/sell">I already have an account</a>
          </div>
        </div>
      </main>
    );
  }

  const { data: memberships } = await supabase
    .from("store_members")
    .select("store_id, stores(id,name,status,category,address)");
  const stores: StoreRow[] = (memberships ?? [])
    .map((m) => (Array.isArray(m.stores) ? m.stores[0] : m.stores))
    .filter(Boolean) as unknown as StoreRow[];
  const ids = stores.map((s) => s.id);
  const { data: products } = ids.length
    ? await supabase
        .from("products")
        .select("id,store_id,name,category,price,stock,is_published")
        .in("store_id", ids)
        .order("created_at", { ascending: false })
    : { data: [] as Array<{ id: string; store_id: string; name: string; category: string | null; price: number; stock: number; is_published: boolean }> };

  const docsByStore: Record<string, { kind: string; name: string }[]> = {};
  for (const st of stores) docsByStore[st.id] = await listDocs("stores", st.id);

  return (
    <main className="page">
      <h1>Retailer portal</h1>
      {stores.length > 0 && (
        <p><a className="primary" style={{ display: "inline-block" }} href="/sell/orders">Incoming orders</a></p>
      )}
      <Notice error={sp.error} message={sp.message} />

      {stores.map((st) => {
        const list = (products ?? []).filter((p) => p.store_id === st.id);
        return (
          <div className="card" key={st.id}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}>{st.name}</h2>
              <span className={`tag ${st.status}`}>{st.status === "pending" ? "Awaiting approval" : st.status}</span>
            </div>
            <p className="muted">
              {categoryLabel(st.category)} · {st.address}
              {st.status !== "approved" && " · Your products are saved but hidden from customers until the store is approved."}
            </p>

            <DocUpload subject="store" storeId={st.id} kinds={STORE_DOCS} uploaded={docsByStore[st.id] ?? []} />

            {list.length > 0 && (
              <table className="table">
                <thead>
                  <tr><th>Product</th><th>Price (R)</th><th>Stock</th><th>Published</th><th></th></tr>
                </thead>
                <tbody>
                  {list.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <b>{p.name}</b>
                        <br />
                        <span className="muted">{categoryLabel(p.category)} · now {rand(p.price)}</span>
                      </td>
                      <td colSpan={4}>
                        <form action={updateProduct} className="row" style={{ flexWrap: "nowrap" }}>
                          <input type="hidden" name="id" value={p.id} />
                          <input name="price" type="number" step="0.01" min="0" defaultValue={p.price} aria-label="Price" />
                          <input name="stock" type="number" step="1" min="0" defaultValue={p.stock} aria-label="Stock" />
                          <label style={{ whiteSpace: "nowrap" }}>
                            <input type="checkbox" name="is_published" defaultChecked={p.is_published} style={{ width: "auto" }} /> Live
                          </label>
                          <button className="btn-sm" type="submit">Save</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <h3 style={{ marginTop: 20 }}>Add a product</h3>
            <form action={addProduct} className="form-grid">
              <input type="hidden" name="store_id" value={st.id} />
              <div className="field">
                <label>Product name</label>
                <input name="name" required maxLength={120} />
              </div>
              <div className="field">
                <label>Category</label>
                <select name="category" defaultValue="fresh-food">
                  {CATEGORIES.map((c) => (
                    <option key={c.key} value={c.key}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Price (R)</label>
                <input name="price" type="number" step="0.01" min="0" required />
              </div>
              <div className="field">
                <label>Stock on hand</label>
                <input name="stock" type="number" step="1" min="0" required />
              </div>
              <div className="field full">
                <label>Description</label>
                <textarea name="description" rows={2} maxLength={500} />
              </div>
              <div className="field full">
                <label><input type="checkbox" name="is_published" style={{ width: "auto" }} defaultChecked /> Publish immediately</label>
              </div>
              <div className="field full">
                <button className="primary" type="submit">Add product</button>
              </div>
            </form>
          </div>
        );
      })}

      <div className="card">
        <h2>{stores.length ? "Register another store" : "Register your store"}</h2>
        <p className="muted">An administrator reviews every new store before it appears to customers.</p>
        <form action={registerStore} className="form-grid">
          <div className="field">
            <label>Trading name</label>
            <input name="name" required maxLength={80} />
          </div>
          <div className="field">
            <label>Main category</label>
            <select name="category" defaultValue="fresh-food">
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
          </div>
          <div className="field full">
            <label>Store address</label>
            <input name="address" required placeholder="Street, suburb, Thohoyandou" />
          </div>
          <div className="field full">
            <button className="primary" type="submit">Submit for approval</button>
          </div>
        </form>
      </div>
    </main>
  );
}
