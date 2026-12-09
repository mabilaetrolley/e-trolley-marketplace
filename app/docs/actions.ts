"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";
import { DOC_TYPES, DRIVER_DOCS, MAX_DOC_BYTES, STORE_DOCS } from "@/lib/docs";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function uploadDoc(fd: FormData) {
  const subject = s(fd, "subject"); // "driver" | "store"
  const back = subject === "store" ? "/sell" : "/driver";
  const go = (kind: "message" | "error", m: string): never => redirect(`${back}?${kind}=${encodeURIComponent(m)}`);

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/login?next=${back}`);
  const uid = data.user!.id;
  const admin = createAdminClient();

  const kind = s(fd, "kind");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) go("error", "Choose a file to upload.");
  const f = file as File;
  const ext = DOC_TYPES[f.type];
  if (!ext) go("error", "Upload a PDF, JPG or PNG file.");
  if (f.size > MAX_DOC_BYTES) go("error", "That file is too large (3.5 MB maximum). Take a smaller photo or scan.");

  let prefix: string;
  if (subject === "driver") {
    if (!DRIVER_DOCS.some((d) => d.key === kind)) go("error", "Choose the document type.");
    const { data: drv } = await admin.from("drivers").select("user_id").eq("user_id", uid).maybeSingle();
    if (!drv) go("error", "Submit your driver application first, then upload your documents.");
    prefix = `drivers/${uid}`;
  } else if (subject === "store") {
    const storeId = s(fd, "store_id");
    if (!STORE_DOCS.some((d) => d.key === kind) || !isUuid(storeId)) go("error", "Choose the document type.");
    const { data: m } = await admin.from("store_members").select("store_id").eq("store_id", storeId).eq("user_id", uid).maybeSingle();
    if (!m) go("error", "You can only upload documents for your own store.");
    prefix = `stores/${storeId}`;
  } else {
    return go("error", "Invalid request.");
  }

  const { error } = await admin.storage.from("compliance-docs").upload(`${prefix}/${kind}-${Date.now()}.${ext}`, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false });
  if (error) go("error", "Could not upload the file. Please try again.");
  await admin.from("audit_logs").insert({ actor_id: uid, action: "document_uploaded", entity_type: subject, entity_id: subject === "store" ? s(fd, "store_id") : uid, metadata: { kind } });
  go("message", "Document uploaded. Our team will review it.");
}
