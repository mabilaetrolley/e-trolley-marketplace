"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

export async function decideStore(fd: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user || !(await hasRole(user.id, "admin"))) redirect("/");

  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  const status = decision === "approve" ? "approved" : decision === "suspend" ? "suspended" : null;
  if (!isUuid(id) || !status) redirect("/admin?error=Invalid%20request");
  if (status === "suspended" && reason.length < 3) redirect("/admin?error=Please%20give%20a%20reason%20for%20suspending");

  const admin = createAdminClient();
  const { error } = await admin.from("stores").update({ status }).eq("id", id);
  if (error) redirect("/admin?error=Could%20not%20update%20the%20store");
  // ADM-01: decisions record actor, time (created_at) and reason.
  await admin.from("audit_logs").insert({
    actor_id: user.id,
    action: `store_${status}`,
    entity_type: "store",
    entity_id: id,
    metadata: { reason: reason || null },
  });
  redirect(`/admin?message=Store%20${status}`);
}
