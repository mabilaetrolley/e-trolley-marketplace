import { createClient } from "@/lib/supabase/server";
import { CATEGORIES, categoryIcon, categoryLabel, cleanSearch, isUuid, rand } from "@/lib/constants";
import DeliveryEstimate from "@/components/DeliveryEstimate";
import Notice from "@/components/Notice";
import { addToCart } from "@/app/cart/actions";

export const dynamic = "force-dynamic";

type SP = Promise<{ q?: string; category?: string; store?: string; added?: string; cartError?: string }>;

export default async function Home({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = cleanSearch(sp.q ?? "");
  const category = CATEGORIES.some((c) => c.key === sp.category) ? sp.category : undefined;
  const store = sp.store && isUuid(sp.store) ? sp.store : undefined;

  const supabase = await createClient();
  let query = supabase
    .from("products")
    .select("id,name,category,description,price,stock,stores!inner(id,name,status)")
    .eq("is_published", true)
    .eq("stores.status", "approved") // store owners can see their own drafts via RLS; the public shelf must not
    .gt("stock", 0)
    .order("created_at", { ascending: false })
    .limit(60);
  if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%`);
  if (category) query = query.eq("category", category);
  if (store) query = query.eq("store_id", store);

  const [productsRes, storesRes] = await Promise.all([
    query,
    supabase.from("stores").select("id,name,category,address").eq("status", "approved").order("name"),
  ]);
  const products = (productsRes.data ?? []) as unknown as Array<{
    id: string; name: string; category: string | null; description: string | null; price: number; stock: number;
    stores: { id: string; name: string } | { id: string; name: string }[] | null;
  }>;
  const stores = storesRes.data ?? [];
  const filtered = !!(q || category || store);
  const backUrl = (() => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (category) u.set("category", category);
    if (store) u.set("store", store);
    const qs = u.toString();
    return (qs ? `/?${qs}` : "/") + "#shop";
  })();

  const chip = (label: string, params: Record<string, string | undefined>, on: boolean) => {
    const usp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && usp.set(k, v));
    return (
      <a key={label} className={"chip" + (on ? " on" : "")} href={"/?" + usp.toString()}>
        {label}
      </a>
    );
  };

  return (
    <>
      <section className="hero">
        <div>
          <span className="pill">YOUR NEIGHBOURHOOD MARKETPLACE</span>
          <h1>Everything you need, delivered.</h1>
          <p>
            Order household essentials, curated family baskets and products from trusted neighbourhood retailers.
            Same-day logistics, transparent fees and secure checkout.
          </p>
          <a className="primary" style={{ background: "var(--lime)", color: "#163b24", display: "inline-block" }} href="#shop">
            Browse products
          </a>{" "}
          <a className="ghost" style={{ display: "inline-block" }} href="/sell">
            Become a seller
          </a>
        </div>
        <DeliveryEstimate />
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <small>SHOP YOUR WAY</small>
            <h2>Shop by category</h2>
          </div>
        </div>
        <div className="cats">
          {CATEGORIES.map((c) => (
            <a key={c.key} className="cat" href={`/?category=${c.key}#shop`}>
              <div className="icon">{c.icon}</div>
              {c.label}
            </a>
          ))}
        </div>
      </section>

      <section className="section" id="shop">
        <div className="section-head">
          <div>
            <small>ESSENTIALS AT FAIR PRICES</small>
            <h2>{q ? `Results for “${q}”` : category ? categoryLabel(category) : "Popular products"}</h2>
          </div>
          <span>{products.length} product{products.length === 1 ? "" : "s"}</span>
        </div>
        <Notice error={sp.cartError} message={sp.added ? `Added to your trolley: ${sp.added}. ` : undefined} />
        {sp.added && <p><a className="primary" style={{ display: "inline-block" }} href="/cart">View trolley</a></p>}
        <div className="chips">
          {chip("All", {}, !filtered)}
          {CATEGORIES.map((c) => chip(c.label, { category: c.key, q: q || undefined, store }, category === c.key))}
        </div>
        {products.length === 0 ? (
          <div className="empty">
            <p>
              <b>{filtered ? "No products match that search." : "No products are listed yet."}</b>
            </p>
            <p>
              {filtered ? (
                <a href="/" className="chip">Clear filters</a>
              ) : (
                <>Local retailers are being onboarded. Are you a store owner? <a href="/sell"><b>List your store</b></a>.</>
              )}
            </p>
          </div>
        ) : (
          <div className="products">
            {products.map((p) => {
              const s = Array.isArray(p.stores) ? p.stores[0] : p.stores;
              return (
                <article className="product" key={p.id}>
                  <div className="visual">{categoryIcon(p.category)}</div>
                  <small>{s ? <a href={`/?store=${s.id}#shop`}>{s.name}</a> : "Local store"}</small>
                  <h3><a href={`/products/${p.id}`}>{p.name}</a></h3>
                  <span className="price">{rand(p.price)}</span>
                  {p.description && <p className="meta">{p.description}</p>}
                  <p>
                    <small>{p.stock <= 5 ? `Only ${p.stock} left` : "In stock"} · same-day eligible</small>
                  </p>
                  <form action={addToCart}>
                    <input type="hidden" name="product_id" value={p.id} />
                    <input type="hidden" name="back" value={backUrl} />
                    <button className="add" type="submit">+ Add to trolley</button>
                  </form>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head">
          <div>
            <small>SUPPORT LOCAL</small>
            <h2>Browse local stores</h2>
          </div>
        </div>
        {stores.length === 0 ? (
          <div className="empty">Our local stores are being onboarded. Store names and listings will appear here as they are approved.</div>
        ) : (
          <div className="stores">
            {stores.map((s) => (
              <article className="store" key={s.id}>
                <div className="store-top">
                  <b>{s.name}</b>
                  <span className="badge">{categoryLabel(s.category)}</span>
                </div>
                <p className="muted">{s.address ?? "Thohoyandou"}</p>
                <a className="chip" href={`/?store=${s.id}#shop`}>View products</a>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
