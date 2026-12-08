import type { SupabaseClient } from "@supabase/supabase-js";

export type CartLine = {
  itemId: string;
  productId: string;
  name: string;
  category: string | null;
  price: number;
  stock: number;
  quantity: number;
  storeId: string;
  storeName: string;
  storeAddress: string | null;
  storeLat: number | null;
  storeLon: number | null;
  available: boolean;
};

type Raw = {
  id: string;
  quantity: number;
  product_id: string;
  products: unknown;
};

const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);

export async function getOrCreateCartId(supabase: SupabaseClient, userId: string) {
  const { data: cart } = await supabase.from("carts").select("id").eq("customer_id", userId).maybeSingle();
  if (cart) return cart.id as string;
  const { data: created } = await supabase.from("carts").insert({ customer_id: userId }).select("id").single();
  if (created) return created.id as string;
  const { data: again } = await supabase.from("carts").select("id").eq("customer_id", userId).maybeSingle();
  return (again?.id as string) ?? null;
}

export async function loadCart(supabase: SupabaseClient, userId: string): Promise<CartLine[]> {
  const { data: cart } = await supabase.from("carts").select("id").eq("customer_id", userId).maybeSingle();
  if (!cart) return [];
  const { data } = await supabase
    .from("cart_items")
    .select("id,quantity,product_id,products(id,name,category,price,stock,is_published,store_id,stores(id,name,address,status,latitude,longitude))")
    .eq("cart_id", cart.id);
  return ((data ?? []) as unknown as Raw[]).map((r) => {
    const p = one(r.products as never) as {
      id: string; name: string; category: string | null; price: number; stock: number; is_published: boolean; store_id: string;
      stores: unknown;
    } | null;
    const s = p ? (one(p.stores as never) as { id: string; name: string; address: string | null; status: string; latitude: number | null; longitude: number | null } | null) : null;
    const available = !!(p && s && p.is_published && s.status === "approved" && p.stock > 0);
    return {
      itemId: r.id,
      productId: r.product_id,
      name: p?.name ?? "Unavailable item",
      category: p?.category ?? null,
      price: Number(p?.price ?? 0),
      stock: p?.stock ?? 0,
      quantity: r.quantity,
      storeId: s?.id ?? "",
      storeName: s?.name ?? "",
      storeAddress: s?.address ?? null,
      storeLat: s?.latitude ?? null,
      storeLon: s?.longitude ?? null,
      available,
    };
  });
}

export function goodsTotal(lines: CartLine[]) {
  return Math.round(lines.reduce((t, l) => t + l.price * l.quantity, 0) * 100) / 100;
}

export function groupByStore(lines: CartLine[]) {
  const m = new Map<string, { storeId: string; storeName: string; storeAddress: string | null; storeLat: number | null; storeLon: number | null; lines: CartLine[] }>();
  for (const l of lines) {
    if (!m.has(l.storeId)) m.set(l.storeId, { storeId: l.storeId, storeName: l.storeName, storeAddress: l.storeAddress, storeLat: l.storeLat, storeLon: l.storeLon, lines: [] });
    m.get(l.storeId)!.lines.push(l);
  }
  return [...m.values()];
}
