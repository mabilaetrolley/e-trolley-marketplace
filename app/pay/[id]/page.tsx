import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { buildCheckoutFields } from "@/lib/payfast";
import { isUuid, rand } from "@/lib/constants";
import AutoSubmit from "@/components/AutoSubmit";

export const dynamic = "force-dynamic";

export default async function Pay({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) redirect(`/login?next=/pay/${id}`);

  // Customers can only read their own orders (RLS).
  const { data: order } = await supabase.from("orders").select("id,status,grand_total,customer_id").eq("id", id).maybeSingle();
  if (!order || order.customer_id !== user.id) notFound();
  if (order.status !== "pending_payment") redirect(`/orders/${id}`);

  const admin = createAdminClient();
  let { data: payment } = await admin
    .from("payments").select("id,provider_reference,amount,status").eq("order_id", id).eq("status", "initiated").maybeSingle();
  if (!payment) {
    const ref = `ET-${id.replace(/-/g, "").slice(0, 16)}-${Date.now().toString(36)}`;
    const ins = await admin
      .from("payments")
      .insert({ order_id: id, provider: "payfast", provider_reference: ref, amount: order.grand_total, status: "initiated" })
      .select("id,provider_reference,amount,status").single();
    payment = ins.data;
  }
  if (!payment) throw new Error("Could not start payment");

  const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle();
  const [first, ...rest] = (profile?.full_name ?? "Customer").trim().split(/\s+/);
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const origin = `https://${host}`;

  const pf = buildCheckoutFields({
    return_url: `${origin}/orders/${id}?paid=1`,
    cancel_url: `${origin}/orders/${id}?cancelled=1`,
    notify_url: `${origin}/api/payfast/notify`,
    name_first: first.replace(/[^\p{L} .-]/gu, "").slice(0, 100),
    name_last: rest.join(" ").replace(/[^\p{L} .-]/gu, "").slice(0, 100),
    email_address: user.email ?? "",
    m_payment_id: payment.provider_reference as string,
    amount: Number(payment.amount).toFixed(2),
    item_name: `E-Trolley order ${id.slice(0, 8)}`,
    item_description: "Groceries and delivery",
    custom_str1: id,
  });

  return (
    <main className="page narrow">
      <div className="card" style={{ textAlign: "center" }}>
        <h2>Taking you to PayFast…</h2>
        <p>
          Order total <b>{rand(Number(payment.amount))}</b>. You will pay on PayFast&apos;s secure page; we never see your card details.
        </p>
        <AutoSubmit action={pf.action} fields={pf.fields} />
      </div>
    </main>
  );
}
