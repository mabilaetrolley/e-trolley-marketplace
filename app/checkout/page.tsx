import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Notice from "@/components/Notice";
import { goodsTotal, groupByStore, loadCart } from "@/lib/cart";
import { quoteLegs } from "@/lib/delivery";
import { isUuid, rand } from "@/lib/constants";
import { placeOrder } from "./actions";

export const dynamic = "force-dynamic";

export default async function Checkout({ searchParams }: { searchParams: Promise<{ error?: string; address?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/checkout");

  const lines = await loadCart(supabase, data.user.id);
  if (lines.length === 0) redirect("/cart");
  if (lines.some((l) => !l.available || l.quantity > l.stock)) redirect("/cart?error=Some%20items%20are%20no%20longer%20available.");

  const { data: addresses } = await supabase
    .from("addresses").select("id,label,line1,locality,latitude,longitude,is_default").eq("user_id", data.user.id)
    .order("is_default", { ascending: false });

  if (!addresses || addresses.length === 0) {
    return (
      <main className="page">
        <h1>Checkout</h1>
        <div className="card">
          <p>Add a delivery address so we can quote delivery.</p>
          <a className="primary" style={{ display: "inline-block" }} href="/account">Add an address</a>
        </div>
      </main>
    );
  }

  const chosen = (sp.address && isUuid(sp.address) && addresses.find((a) => a.id === sp.address)) || addresses[0];
  const groups = groupByStore(lines);
  const legs = await quoteLegs(
    chosen,
    groups.map((g) => ({ id: g.storeId, name: g.storeName, address: g.storeAddress, latitude: g.storeLat, longitude: g.storeLon })),
  );
  const goods = goodsTotal(lines);
  const delivery = legs.reduce((t, l) => t + l.fee, 0);
  const blocked = legs.find((l) => !l.serviceable);
  const estimated = legs.some((l) => l.estimated);

  return (
    <main className="page">
      <h1>Checkout</h1>
      <Notice error={sp.error} />

      <div className="card">
        <h2>Delivery address</h2>
        <div className="chips">
          {addresses.map((a) => (
            <a key={a.id} className={"chip" + (a.id === chosen.id ? " on" : "")} href={`/checkout?address=${a.id}`}>
              {a.label}: {a.line1}
            </a>
          ))}
          <a className="chip" href="/account">+ New address</a>
        </div>
      </div>

      <div className="card">
        <h2>Order summary</h2>
        {groups.map((g) => {
          const leg = legs.find((l) => l.storeId === g.storeId)!;
          return (
            <div key={g.storeId} style={{ marginBottom: 14 }}>
              <b>{g.storeName}</b>
              <table className="table">
                <tbody>
                  {g.lines.map((l) => (
                    <tr key={l.itemId}>
                      <td>{l.quantity} × {l.name}</td>
                      <td style={{ textAlign: "right" }}>{rand(l.price * l.quantity)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="muted">
                      Delivery · {leg.estimated ? "standard pilot fee (address not located)" : `${leg.km} km by road`}
                      {!leg.serviceable && " · OUTSIDE DELIVERY ZONE"}
                    </td>
                    <td style={{ textAlign: "right" }}>{leg.serviceable ? rand(leg.fee) : "n/a"}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          );
        })}
        <div className="fee"><span>Goods</span><b>{rand(goods)}</b></div>
        <div className="fee"><span>Delivery{groups.length > 1 ? ` (${groups.length} stores, separate legs)` : ""}</span><b>{rand(delivery)}</b></div>
        <div className="total"><span>Total</span><span>{rand(goods + delivery)}</span></div>
        {estimated && <p className="notice">We could not pinpoint this address on the map, so the standard pilot delivery fee applies. The driver will confirm the location.</p>}
        {blocked ? (
          <div className="alert error">{blocked.storeName} is outside our delivery zone (over 10 km) for this address. Choose another address.</div>
        ) : (
          <form action={placeOrder}>
            <input type="hidden" name="address_id" value={chosen.id} />
            <button className="primary" style={{ width: "100%" }} type="submit">Pay {rand(goods + delivery)} securely with PayFast</button>
          </form>
        )}
        <p className="muted">You will be redirected to PayFast to pay by card, EFT or wallet. E-Trolley never sees or stores your card details. Prices, stock and delivery are confirmed again when you place the order.</p>
      </div>
    </main>
  );
}
