"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const go = (kind: "message" | "error", m: string): never => redirect(`/admin/money?${kind}=${encodeURIComponent(m)}`);

async function adminOnly() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !(await hasRole(data.user.id, "admin"))) redirect("/");
  return data.user;
}

/** Percentage the platform keeps from each store's goods total. Set COMMISSION_PERCENT in Vercel; defaults to 0 for the pilot. */
function commission() {
  const n = Number(process.env.COMMISSION_PERCENT ?? 0);
  return Number.isFinite(n) && n >= 0 && n <= 50 ? n : 0;
}

export async function recordRefund(fd: FormData) {
  const user = await adminOnly();
  const delivery = s(fd, "delivery_id");
  const amount = Number(s(fd, "amount").replace(",", "."));
  if (!isUuid(delivery) || !Number.isFinite(amount)) go("error", "Enter a valid amount.");
  const { error } = await createAdminClient().rpc("record_refund", {
    p_actor: user.id, p_delivery: delivery, p_amount: Math.round(amount * 100) / 100, p_reason: s(fd, "reason").slice(0, 300),
  });
  if (error) go("error", /^[A-Z]+\|(.*)$/m.exec(error.message)?.[1] ?? "Could not record the refund.");
  go("message", "Refund recorded. Pay it in PayFast, then mark it as refunded here.");
}

export async function completeRefund(fd: FormData) {
  const user = await adminOnly();
  const id = s(fd, "id");
  const ref = s(fd, "reference").slice(0, 80);
  if (!isUuid(id)) go("error", "Invalid request.");
  if (ref.length < 3) go("error", "Enter the PayFast reference for this refund.");
  const admin = createAdminClient();
  const { data: row } = await admin.from("refunds").update({ status: "refunded", provider_reference: ref, processed_at: new Date().toISOString() })
    .eq("id", id).eq("status", "requested").select("id,order_id,payment_id,amount").maybeSingle();
  if (!row) go("error", "That refund is not waiting to be paid.");
  const r = row as { id: string; order_id: string; payment_id: string; amount: number };
  const [{ data: pay }, { data: done }, { data: ord }] = await Promise.all([
    admin.from("payments").select("amount").eq("id", r.payment_id).maybeSingle(),
    admin.from("refunds").select("amount").eq("payment_id", r.payment_id).eq("status", "refunded"),
    admin.from("orders").select("customer_id").eq("id", r.order_id).maybeSingle(),
  ]);
  const total = (done ?? []).reduce((t, x) => t + Number(x.amount), 0);
  if (pay && total >= Number(pay.amount)) await admin.from("payments").update({ status: "refunded" }).eq("id", r.payment_id);
  if (ord) await admin.from("notifications").insert({ user_id: ord.customer_id, message: `A refund of R${Number(r.amount).toFixed(2)} has been paid back to you. It can take a few days to show in your account.` });
  await admin.from("audit_logs").insert({ actor_id: user.id, action: "refund_paid", entity_type: "order", entity_id: r.order_id, metadata: { refund_id: r.id, reference: ref } });
  go("message", "Refund marked as paid and the customer was notified.");
}

export async function generateStorePayouts() {
  const user = await adminOnly();
  const admin = createAdminClient();
  const pct = commission();
  const { data: legs } = await admin.from("deliveries").select("id,order_id,store_id").eq("status", "delivered").not("store_id", "is", null);
  const { data: have } = await admin.from("settlements").select("delivery_id").not("store_id", "is", null).not("delivery_id", "is", null);
  const done = new Set((have ?? []).map((h) => h.delivery_id));
  const todo = (legs ?? []).filter((l) => !done.has(l.id));
  if (todo.length === 0) go("message", "No new delivered orders to settle.");
  const { data: items } = await admin.from("order_items").select("order_id,store_id,quantity,unit_price").in("order_id", [...new Set(todo.map((l) => l.order_id))]);
  const rows = todo.map((l) => {
    const gross = (items ?? []).filter((i) => i.order_id === l.order_id && i.store_id === l.store_id).reduce((t, i) => t + i.quantity * Number(i.unit_price), 0);
    return { store_id: l.store_id, order_id: l.order_id, delivery_id: l.id, gross: Math.round(gross * 100) / 100, amount: Math.round(gross * (100 - pct)) / 100, status: "pending" };
  });
  const { error } = await admin.from("settlements").insert(rows);
  if (error) go("error", "Could not create the payouts (some may already exist). Reload and try again.");
  await admin.from("audit_logs").insert({ actor_id: user.id, action: "store_payouts_generated", entity_type: "settlement", metadata: { count: rows.length, commission_percent: pct } });
  go("message", `${rows.length} store payout${rows.length === 1 ? "" : "s"} created (platform keeps ${pct}%).`);
}

export async function markPayoutPaid(fd: FormData) {
  const user = await adminOnly();
  const id = s(fd, "id");
  const ref = s(fd, "reference").slice(0, 80);
  if (!isUuid(id)) go("error", "Invalid request.");
  if (ref.length < 3) go("error", "Enter the payment reference (for example the EFT reference).");
  const admin = createAdminClient();
  const { data: row } = await admin.from("settlements").update({ status: "paid", reference: ref, paid_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending").select("id,store_id,driver_id,amount").maybeSingle();
  if (!row) go("error", "That payout is not pending.");
  const r = row as { id: string; store_id: string | null; driver_id: string | null; amount: number };
  await admin.from("audit_logs").insert({ actor_id: user.id, action: "payout_paid", entity_type: "settlement", entity_id: r.id, metadata: { reference: ref, amount: r.amount } });
  if (r.driver_id) await admin.from("notifications").insert({ user_id: r.driver_id, message: `A payout of R${Number(r.amount).toFixed(2)} was paid to you (ref ${ref}).` });
  if (r.store_id) {
    const { data: members } = await admin.from("store_members").select("user_id").eq("store_id", r.store_id);
    if ((members ?? []).length) await admin.from("notifications").insert((members ?? []).map((m) => ({ user_id: m.user_id, message: `A payout of R${Number(r.amount).toFixed(2)} was paid to your store (ref ${ref}).` })));
  }
  go("message", "Payout marked as paid.");
}
