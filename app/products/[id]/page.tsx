import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { categoryIcon, categoryLabel, rand, isUuid } from "@/lib/constants";
import { addToCart } from "@/app/cart/actions";

export const dynamic = "force-dynamic";

export default async function ProductDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data: product } = await supabase
    .from("products")
    .select("id,name,category,description,price,stock,stores!inner(id,name,status)")
    .eq("id", id)
    .eq("is_published", true)
    .eq("stores.status", "approved")
    .maybeSingle();
  if (!product || product.stock < 1) notFound();
  const store = Array.isArray(product.stores) ? product.stores[0] : product.stores;

  return (
    <main className="page">
      <p className="muted"><a href="/">Home</a> / <a href={`/?store=${store?.id ?? ""}#shop`}>{store?.name ?? "Local store"}</a> / {product.name}</p>
      <div className="card" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 26 }}>
        <div className="visual" style={{ minHeight: 300, borderRadius: 18, background: "linear-gradient(145deg,#f0f8f2,#e1f0e6)", display: "grid", placeItems: "center", fontSize: 110 }}>
          {categoryIcon(product.category)}
        </div>
        <div>
          <span className="badge">{categoryLabel(product.category)}</span>
          <h1>{product.name}</h1>
          <p className="muted">Sold by {store?.name ?? "Local store"}</p>
          <p className="price" style={{ fontSize: 30 }}>{rand(product.price)}</p>
          <p>{product.description || "A quality everyday product from one of your approved local retailers."}</p>
          <p className="muted">{product.stock <= 5 ? `Only ${product.stock} left in stock` : "In stock and available to order"}</p>
          <form action={addToCart}>
            <input type="hidden" name="product_id" value={product.id} />
            <input type="hidden" name="back" value={`/products/${product.id}`} />
            <button className="primary" type="submit" style={{ width: "100%" }}>Add to trolley</button>
          </form>
          <p className="muted">Delivery availability and fees are confirmed at checkout based on your saved address.</p>
        </div>
      </div>
      <p><a className="chip" href="/">← Continue shopping</a></p>
    </main>
  );
}
