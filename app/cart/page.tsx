import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { goodsTotal, groupByStore, loadCart } from "@/lib/cart";
import { categoryIcon, rand } from "@/lib/constants";
import { removeCartItem, updateCartItem } from "./actions";

export const dynamic = "force-dynamic";

export default async function CartPage({ searchParams }: { searchParams: Promise<{ error?: string; message?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/cart");
  const lines = await loadCart(supabase, data.user.id);
  const groups = groupByStore(lines.filter((l) => l.storeId));
  const unavailable = lines.filter((l) => !l.available || l.quantity > l.stock);
  const total = goodsTotal(lines.filter((l) => l.available));

  return (
    <main className="page">
      <h1>Your trolley</h1>
      <Notice error={sp.error} message={sp.message} />
      {lines.length === 0 ? (
        <div className="empty">
          <p><b>Your trolley is empty.</b></p>
          <p><a className="chip" href="/#shop">Start shopping</a></p>
        </div>
      ) : (
        <>
          {unavailable.length > 0 && (
            <div className="alert error">
              Some items are no longer available in the quantity you chose. Update or remove them before paying.
            </div>
          )}
          {groups.map((g) => (
            <div className="card" key={g.storeId}>
              <h3>{g.storeName}</h3>
              <table className="table">
                <tbody>
                  {g.lines.map((l) => (
                    <tr key={l.itemId}>
                      <td style={{ width: 44, fontSize: 28 }}>{categoryIcon(l.category)}</td>
                      <td>
                        <b>{l.name}</b>
                        <br />
                        <span className="muted">
                          {rand(l.price)} each
                          {!l.available ? " · unavailable" : l.quantity > l.stock ? ` · only ${l.stock} left` : ""}
                        </span>
                      </td>
                      <td style={{ width: 190 }}>
                        <form action={updateCartItem} className="row" style={{ flexWrap: "nowrap" }}>
                          <input type="hidden" name="id" value={l.itemId} />
                          <input name="quantity" type="number" min="0" max="99" defaultValue={l.quantity} aria-label="Quantity" />
                          <button className="btn-sm light" type="submit">Update</button>
                        </form>
                      </td>
                      <td style={{ width: 90, textAlign: "right" }}><b>{rand(l.price * l.quantity)}</b></td>
                      <td style={{ width: 80 }}>
                        <form action={removeCartItem}>
                          <input type="hidden" name="id" value={l.itemId} />
                          <button className="btn-sm danger" type="submit">Remove</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
          <div className="card">
            <div className="fee"><span>Goods</span><b>{rand(total)}</b></div>
            <p className="muted">Delivery is quoted at checkout from the road distance between each store and your address.</p>
            {unavailable.length === 0 ? (
              <a className="primary" style={{ display: "inline-block" }} href="/checkout">Continue to checkout</a>
            ) : (
              <button className="primary" disabled style={{ opacity: 0.5 }}>Fix unavailable items to continue</button>
            )}
          </div>
        </>
      )}
    </main>
  );
}
