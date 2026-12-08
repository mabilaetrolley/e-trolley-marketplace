import crypto from "crypto";
import dns from "dns/promises";

/** PHP-compatible urlencode (PayFast signs with PHP's urlencode). */
export function pfEncode(v: string) {
  return encodeURIComponent(v.trim())
    .replace(/[!'()*~]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");
}

export function pfConfig() {
  const live = process.env.PAYFAST_MODE === "live";
  let merchantId = process.env.PAYFAST_MERCHANT_ID || "";
  let merchantKey = process.env.PAYFAST_MERCHANT_KEY || "";
  let passphrase = process.env.PAYFAST_PASSPHRASE || "";
  if (!merchantId || !merchantKey) {
    if (live) throw new Error("PayFast live credentials are not configured");
    // PayFast's public sandbox test merchant. No real money moves.
    merchantId = "10004002";
    merchantKey = "q1cd2rdny4a53";
    passphrase = "payfast"; // PayFast's published sandbox test merchant (with passphrase)
  }
  const host = live ? "www.payfast.co.za" : "sandbox.payfast.co.za";
  return {
    live,
    merchantId,
    merchantKey,
    passphrase,
    host,
    processUrl: `https://${host}/eng/process`,
    validateUrl: `https://${host}/eng/query/validate`,
  };
}

// PayFast requires signing fields in this exact order.
const FIELD_ORDER = [
  "merchant_id", "merchant_key", "return_url", "cancel_url", "notify_url", "notify_method",
  "name_first", "name_last", "email_address", "cell_number",
  "m_payment_id", "amount", "item_name", "item_description",
  "custom_int1", "custom_int2", "custom_int3", "custom_int4", "custom_int5",
  "custom_str1", "custom_str2", "custom_str3", "custom_str4", "custom_str5",
  "email_confirmation", "confirmation_address", "currency", "payment_method",
];

function md5(s: string) {
  return crypto.createHash("md5").update(s).digest("hex");
}

export function buildCheckoutFields(input: Record<string, string>) {
  const cfg = pfConfig();
  const all: Record<string, string> = { merchant_id: cfg.merchantId, merchant_key: cfg.merchantKey, ...input };
  const pairs: [string, string][] = [];
  for (const k of FIELD_ORDER) {
    const v = all[k];
    if (v !== undefined && String(v).trim() !== "") pairs.push([k, String(v).trim()]);
  }
  let str = pairs.map(([k, v]) => `${k}=${pfEncode(v)}`).join("&");
  if (cfg.passphrase) str += `&passphrase=${pfEncode(cfg.passphrase)}`;
  return { action: cfg.processUrl, fields: [...pairs, ["signature", md5(str)] as [string, string]] };
}

/** Signature check for an incoming ITN. Params are in the order PayFast sent them. */
export function itnSignatureValid(params: URLSearchParams) {
  const cfg = pfConfig();
  const received = params.get("signature");
  if (!received) return false;
  let str = "";
  for (const [k, v] of params.entries()) {
    if (k === "signature") continue;
    str += `${k}=${pfEncode(v)}&`;
  }
  str = str.slice(0, -1);
  const withPass = cfg.passphrase ? `${str}&passphrase=${pfEncode(cfg.passphrase)}` : str;
  const a = Buffer.from(md5(withPass));
  const b = Buffer.from(received.toLowerCase());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function itnParamString(params: URLSearchParams) {
  let str = "";
  for (const [k, v] of params.entries()) {
    if (k === "signature") continue;
    str += `${k}=${pfEncode(v)}&`;
  }
  return str.slice(0, -1);
}

const VALID_HOSTS = ["www.payfast.co.za", "sandbox.payfast.co.za", "w1w.payfast.co.za", "w2w.payfast.co.za"];

export async function itnSourceIpValid(ip: string | null) {
  if (!ip) return false;
  const lists = await Promise.all(VALID_HOSTS.map((h) => dns.resolve4(h).catch(() => [] as string[])));
  return lists.flat().includes(ip.trim());
}

/** Ask PayFast to confirm it really sent this data. */
export async function itnServerConfirm(params: URLSearchParams) {
  const cfg = pfConfig();
  const res = await fetch(cfg.validateUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: itnParamString(params),
    signal: AbortSignal.timeout(8000),
  });
  return (await res.text()).trim() === "VALID";
}
