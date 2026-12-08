"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { goodsTotal, groupByStore, loadCart } from "@/lib/cart";
import { quoteLegs } from "@/lib/delivery";
import { isUuid } from "@/lib/constants";

const fail = (m: string, addr?: string) =>
  redirect(`/checkout?error=${encodeURIComponent(m)}${addr ? `&address=${addr}` : ""}`);

export async function placeOrder(fd: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) redirect("/login?next=/checkout");

  const addressId = String(fd.get("address_id") ?? "");
  if (!isUuid(addressId)) fail("Please choose a delivery address.");

  const admin = createAdminClient();
  await admin.rpc("release_stale_orders", { p_minutes: 30 });

  const { data: address } = await supabase
    .from("addresses").select("id,line1,locality,latitude,longitude").eq("id", addressId).eq("user_id", user.id).maybeSingle();
  if (!address) fail("That address was not found.");

  const lines = await loadCart(supabase, user.id);
  if (lines.length === 0) redirect("/cart");
  if (lines.some((l) => !l.available || l.quantity > l.stock)) redirect("/cart?error=Some%20items%20are%20no%20longer%20available.");

  // Delivery is always re-quoted on the server. Nothing from the browser is trusted.
  const groups = groupByStore(lines);
  const legs = await quoteLegs(
    address!,
    groups.map((g) => ({ id: g.storeId, name: g.storeName, address: g.storeAddress, latitude: g.storeLat, longitude: g.storeLon })),
  ).catch(() => null);
  if (!legs) fail("We could not calculate delivery right now. Please try again.", addressId);
  const blocked = legs!.find((l) => !l.serviceable);
  if (blocked) fail(`${blocked.storeName} is outside our delivery zone for this address.`, addressId);

  const { data: orderId, error } = await admin.rpc("place_order", {
    p_customer: user.id,
    p_address: addressId,
    p_items: lines.map((l) => ({ product_id: l.productId, quantity: l.quantity })),
    p_legs: legs!.map((l) => ({ store_id: l.storeId, distance_km: l.km, fee: l.fee })),
  });
  if (error || !orderId) {
    const msg = /^[A-Z]+\|(.*)$/m.exec(error?.message ?? "")?.[1];
    redirect(`/cart?error=${encodeURIComponent(msg ?? "We could not place your order. Please try again.")}`);
  }

  const { data: order } = await admin.from("orders").select("grand_total").eq("id", orderId).single();
  const { error: payErr } = await admin.from("payments").insert({
    order_id: orderId,
    provider: "payfast",
    provider_reference: `ET-${(orderId as string).replace(/-/g, "").slice(0, 16)}-${Date.now().toString(36)}`,
    amount: order!.grand_total,
    status: "initiated",
  });
  if (payErr) {
    await admin.rpc("release_order", { p_order: orderId, p_note: "Could not start payment" });
    fail("Could not start the payment. Please try again.", addressId);
  }

  // Order created and stock reserved: empty the trolley.
  const { data: cart } = await supabase.from("carts").select("id").eq("customer_id", user.id).maybeSingle();
  if (cart) await supabase.from("cart_items").delete().eq("cart_id", cart.id);
  redirect(`/pay/${orderId}`);
}
