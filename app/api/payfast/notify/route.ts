import { createAdminClient } from "@/lib/supabase/server";
import { itnServerConfirm, itnSignatureValid, itnSourceIpValid, pfConfig } from "@/lib/payfast";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ok = () => new Response("OK", { status: 200 });
const bad = (why: string) => {
  console.warn("[payfast-itn] rejected:", why);
  return new Response("Invalid", { status: 400 });
};

/**
 * PayFast Instant Transaction Notification. The ONLY place an order becomes "paid".
 * 1) signature  2) source IP  3) merchant  4) PayFast server confirmation  5) amount match  6) idempotent update
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const params = new URLSearchParams(raw);
  const cfg = pfConfig();

  if (!itnSignatureValid(params)) return bad("signature");
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0] || req.headers.get("x-real-ip");
  if (!(await itnSourceIpValid(ip))) return bad(`source ip ${ip}`);
  if (params.get("merchant_id") !== cfg.merchantId) return bad("merchant");

  let confirmed = false;
  try {
    confirmed = await itnServerConfirm(params);
  } catch {
    // PayFast will retry the notification.
    return new Response("Retry", { status: 503 });
  }
  if (!confirmed) return bad("server confirmation");

  const reference = params.get("m_payment_id") ?? "";
  const status = params.get("payment_status");
  const admin = createAdminClient();
  const payload = Object.fromEntries(params.entries());

  if (status === "COMPLETE") {
    const { data, error } = await admin.rpc("confirm_payment", {
      p_reference: reference,
      p_provider_id: params.get("pf_payment_id") ?? "",
      p_amount: Number(params.get("amount_gross") ?? "0"),
      p_payload: payload,
    });
    if (error) {
      console.error("[payfast-itn] confirm_payment error", error.message);
      return new Response("Retry", { status: 503 });
    }
    if (data === "amount_mismatch") return bad("amount mismatch");
    if (data === "unknown") return bad("unknown reference");
    return ok();
  }
  if (status === "FAILED" || status === "CANCELLED") {
    await admin.rpc("fail_payment", { p_reference: reference, p_payload: payload });
    return ok();
  }
  return ok(); // PENDING etc.: wait for the final notification
}
