"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { CATEGORIES, isUuid } from "@/lib/constants";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const done = (m: string) => redirect(`/sell?message=${encodeURIComponent(m)}`);
const fail = (m: string) => redirect(`/sell?error=${encodeURIComponent(m)}`);
const validCategory = (c: string) => CATEGORIES.some((x) => x.key === c);

async function authed() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/sell");
  return { supabase, user: data.user };
}

async function isMember(userId: string, storeId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("store_members")
    .select("store_id")
    .eq("store_id", storeId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

export async function registerStore(fd: FormData) {
  const { user } = await authed();
  const name = s(fd, "name");
  const category = s(fd, "category");
  const address = s(fd, "address");
  if (name.length < 2 || name.length > 80) fail("Please enter your trading name.");
  if (!validCategory(category)) fail("Choose a category.");
  if (address.length < 5) fail("Please enter the store address.");

  const admin = createAdminClient();
  const { count } = await admin.from("store_members").select("store_id", { count: "exact", head: true }).eq("user_id", user.id);
  if ((count ?? 0) >= 3) fail("You can register up to 3 stores. Contact support for more.");

  const { data: store, error } = await admin
    .from("stores")
    .insert({ name, category, address, status: "pending" })
    .select("id")
    .single();
  if (error || !store) fail("Could not submit your store. Please try again.");
  const storeId = store!.id as string;
  await admin.from("store_members").insert({ store_id: storeId, user_id: user.id, member_role: "owner" });
  await admin.from("user_roles").upsert({ user_id: user.id, role: "retailer" });
  await admin.from("audit_logs").insert({
    actor_id: user.id, action: "store_submitted", entity_type: "store", entity_id: storeId, metadata: { name, category },
  });
  done("Store submitted. It becomes visible to customers once an administrator approves it.");
}

export async function addProduct(fd: FormData) {
  const { user } = await authed();
  const storeId = s(fd, "store_id");
  const name = s(fd, "name");
  const price = Number(s(fd, "price"));
  const stock = Number(s(fd, "stock"));
  const category = s(fd, "category");
  if (!isUuid(storeId) || !(await isMember(user.id, storeId))) fail("You can only add products to your own stores.");
  if (name.length < 2 || name.length > 120) fail("Please enter a product name.");
  if (!Number.isFinite(price) || price < 0 || price > 1000000) fail("Enter a valid price (0 or more).");
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) fail("Stock must be a whole number (0 or more).");
  if (!validCategory(category)) fail("Choose a category.");

  const admin = createAdminClient();
  const { error } = await admin.from("products").insert({
    store_id: storeId,
    name,
    category,
    description: s(fd, "description").slice(0, 500) || null,
    price: Math.round(price * 100) / 100,
    stock,
    is_published: fd.get("is_published") === "on",
  });
  if (error) fail("Could not add the product.");
  done("Product added.");
}

export async function updateProduct(fd: FormData) {
  const { user } = await authed();
  const id = s(fd, "id");
  const price = Number(s(fd, "price"));
  const stock = Number(s(fd, "stock"));
  if (!isUuid(id)) fail("Invalid product.");
  if (!Number.isFinite(price) || price < 0 || price > 1000000) fail("Enter a valid price.");
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000) fail("Stock must be a whole number (0 or more).");

  const admin = createAdminClient();
  const { data: product } = await admin.from("products").select("store_id").eq("id", id).maybeSingle();
  if (!product || !(await isMember(user.id, product.store_id))) fail("You can only edit your own products.");
  const { error } = await admin
    .from("products")
    .update({ price: Math.round(price * 100) / 100, stock, is_published: fd.get("is_published") === "on" })
    .eq("id", id);
  if (error) fail("Could not update the product.");
  done("Product updated.");
}
