import { createAdminClient } from "@/lib/supabase/server";

export const DRIVER_DOCS = [
  { key: "id_document", label: "ID document (or passport)" },
  { key: "licence", label: "Driver's licence (needed for motorbike, car or bakkie)" },
  { key: "vehicle_disc", label: "Vehicle licence disc (optional)" },
];
export const STORE_DOCS = [
  { key: "business_reg", label: "Business registration (CIPC) or trading permit" },
  { key: "proof_of_address", label: "Proof of store address" },
  { key: "id_document", label: "Owner's ID document" },
  { key: "food_cert", label: "Food or health certificate (if you sell food)" },
];
export const DOC_LABEL: Record<string, string> = Object.fromEntries([...DRIVER_DOCS, ...STORE_DOCS].map((d) => [d.key, d.label]));
export const MAX_DOC_BYTES = 3_500_000;
export const DOC_TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png" };

/** Private files uploaded for one driver or store, each with a one-hour signed link. Server only. */
export async function listDocs(subject: "drivers" | "stores", id: string) {
  const admin = createAdminClient();
  const { data } = await admin.storage.from("compliance-docs").list(`${subject}/${id}`, { limit: 50, sortBy: { column: "created_at", order: "desc" } });
  const files = (data ?? []).filter((f) => f.name && f.id);
  const out: { kind: string; name: string; url: string }[] = [];
  for (const f of files) {
    const { data: signed } = await admin.storage.from("compliance-docs").createSignedUrl(`${subject}/${id}/${f.name}`, 3600);
    if (signed?.signedUrl) out.push({ kind: f.name.split("-")[0], name: f.name, url: signed.signedUrl });
  }
  return out;
}
