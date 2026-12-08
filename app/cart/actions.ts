"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getOrCreateCartId } from "@/lib/cart";
import { isUuid } from "@/lib/constants";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const back = (fd: FormData) => {
  const b = s(fd, "back");
  return b.startsWith("/") && !b.startsWith("//") ? b : "/";
};
const withParam = (url: string, k: string, v: string) => {
  const [path, hash] = url.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(v)}${hash ? "#" + hash : ""}`;
};

export async function addToCart(fd: FormData) {
  const to = back(fd);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/login?next=${encodeURIComponent(to)}`);
  const productId = s(fd, "product_id");
  if (!isUuid(productId)) redirect(withParam(to, "cartError", "Invalid product."));

  // RLS only returns published products from approved stores (or the owner's own drafts).
  const { data: product } = await supabase
    .from("products")
    .select("id,name,stock,is_published,stores!inner(status)")
    .eq("id", productId)
    .eq("is_published", true)
    .eq("stores.status", "approved")
    .maybeSingle();
  if (!product || product.stock < 1) redirect(withParam(to, "cartError", "Sorry, that item is out of stock."));

  const cartId = await getOrCreateCartId(supabase, data.user.id);
  if (!cartId) redirect(withParam(to, "cartError", "Could not open your trolley."));
  const { data: existing } = await supabase
    .from("cart_items").select("id,quantity").eq("cart_id", cartId).eq("product_id", productId).is("variant_id", null).maybeSingle();
  const wanted = (existing?.quantity ?? 0) + 1;
  if (wanted > product!.stock) redirect(withParam(to, "cartError", `Only ${product!.stock} of ${product!.name} available.`));
  const res = existing
    ? await supabase.from("cart_items").update({ quantity: wanted }).eq("id", existing.id)
    : await supabase.from("cart_items").insert({ cart_id: cartId, product_id: productId, quantity: 1 });
  if (res.error) redirect(withParam(to, "cartError", "Could not add that item."));
  await supabase.from("carts").update({ updated_at: new Date().toISOString() }).eq("id", cartId);
  redirect(withParam(to, "added", product!.name));
}

export async function updateCartItem(fd: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/cart");
  const id = s(fd, "id");
  const qty = Math.floor(Number(s(fd, "quantity")));
  if (!isUuid(id) || !Number.isFinite(qty)) redirect("/cart?error=Invalid%20request");
  if (qty <= 0) {
    await supabase.from("cart_items").delete().eq("id", id);
    redirect("/cart?message=Item%20removed");
  }
  const { data: item } = await supabase.from("cart_items").select("product_id").eq("id", id).maybeSingle();
  const { data: product } = item
    ? await supabase.from("products").select("stock,name").eq("id", item.product_id).maybeSingle()
    : { data: null };
  if (product && qty > product.stock) redirect(`/cart?error=${encodeURIComponent(`Only ${product.stock} of ${product.name} available.`)}`);
  await supabase.from("cart_items").update({ quantity: Math.min(qty, 99) }).eq("id", id);
  redirect("/cart?message=Trolley%20updated");
}

export async function removeCartItem(fd: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/cart");
  const id = s(fd, "id");
  if (isUuid(id)) await supabase.from("cart_items").delete().eq("id", id);
  redirect("/cart?message=Item%20removed");
}
