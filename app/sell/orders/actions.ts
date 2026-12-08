"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const go = (kind: "message" | "error", m: string) => redirect(`/sell/orders?${kind}=${encodeURIComponent(m)}`);

export async function fulfil(fd: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/sell/orders");

  const orderId = s(fd, "order_id");
  const storeId = s(fd, "store_id");
  const action = s(fd, "action");
  if (!isUuid(orderId) || !isUuid(storeId) || !["accept", "reject", "start_picking", "mark_ready"].includes(action)) {
    go("error", "Invalid request.");
  }
  // Authorisation is enforced inside the database function (store membership + valid transition).
  const { error } = await createAdminClient().rpc("advance_fulfilment", {
    p_actor: data.user.id,
    p_order: orderId,
    p_store: storeId,
    p_action: action,
    p_note: s(fd, "note").slice(0, 300) || null,
  });
  if (error) go("error", /^[A-Z]+\|(.*)$/m.exec(error.message)?.[1] ?? "Could not update the order.");
  go("message", { accept: "Order accepted.", start_picking: "Picking started.", mark_ready: "Marked ready for the driver.", reject: "Order rejected." }[action]!);
}
