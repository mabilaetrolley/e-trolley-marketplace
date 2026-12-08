"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

export async function markNotificationsRead() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/orders");
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", data.user.id).is("read_at", null);
  redirect("/orders");
}

export async function cancelUnpaidOrder(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/orders");
  if (!isUuid(id)) redirect("/orders");
  const { data: order } = await supabase.from("orders").select("id,customer_id,status").eq("id", id).maybeSingle();
  if (!order || order.customer_id !== data.user.id) redirect("/orders");
  if (order.status === "pending_payment") {
    await createAdminClient().rpc("release_order", { p_order: id, p_note: "Cancelled by customer before payment" });
  }
  redirect(`/orders/${id}`);
}
