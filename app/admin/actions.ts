"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

async function adminOnly() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !(await hasRole(data.user.id, "admin"))) redirect("/");
  return data.user;
}

export async function decideDriver(fd: FormData) {
  const user = await adminOnly();
  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const reason = String(fd.get("reason") ?? "").trim().slice(0, 300);
  if (!isUuid(id) || !["approve", "suspend"].includes(decision)) redirect("/admin?error=Invalid%20request");
  if (decision === "suspend" && reason.length < 3) redirect("/admin?error=Please%20give%20a%20reason%20for%20suspending%20the%20driver");
  const admin = createAdminClient();
  const approve = decision === "approve";
  const { error } = await admin.from("drivers").update(
    approve ? { approved: true, decided_at: new Date().toISOString(), decision_note: null }
            : { approved: false, available: false, decided_at: new Date().toISOString(), decision_note: reason },
  ).eq("user_id", id);
  if (error) redirect("/admin?error=Could%20not%20update%20the%20driver");
  if (approve) await admin.from("user_roles").upsert({ user_id: id, role: "driver" }, { onConflict: "user_id,role", ignoreDuplicates: true });
  else await admin.from("user_roles").delete().eq("user_id", id).eq("role", "driver");
  await admin.from("audit_logs").insert({ actor_id: user.id, action: `driver_${approve ? "approved" : "suspended"}`, entity_type: "driver", entity_id: id, metadata: { reason: reason || null } });
  await admin.from("notifications").insert({ user_id: id, message: approve ? "You are approved as an E-Trolley driver. Open the driver portal and go online." : "Your driver account was suspended." });
  redirect(`/admin?message=Driver%20${approve ? "approved" : "suspended"}`);
}

export async function grantLogistics(fd: FormData) {
  const user = await adminOnly();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect("/admin?error=Enter%20a%20valid%20email");
  const admin = createAdminClient();
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const target = data?.users.find((u) => u.email?.toLowerCase() === email);
  if (!target) redirect("/admin?error=No%20account%20with%20that%20email.%20They%20must%20sign%20up%20first.");
  await admin.from("user_roles").upsert({ user_id: target.id, role: "logistics" }, { onConflict: "user_id,role", ignoreDuplicates: true });
  await admin.from("audit_logs").insert({ actor_id: user.id, action: "logistics_granted", entity_type: "user", entity_id: target.id, metadata: {} });
  redirect("/admin?message=Dispatch%20access%20granted");
}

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
