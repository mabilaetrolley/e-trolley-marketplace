"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";
import { VEHICLES } from "@/lib/legs";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const go = (kind: "message" | "error", m: string): never => redirect(`/driver?${kind}=${encodeURIComponent(m)}`);
const errText = (m: string) => /^[A-Z]+\|(.*)$/m.exec(m)?.[1] ?? "Something went wrong. Please try again.";

async function me() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/driver");
  return data.user;
}

export async function applyAsDriver(fd: FormData) {
  const user = await me();
  const phone = s(fd, "phone").replace(/[^\d+ ]/g, "").slice(0, 20);
  const vehicle = s(fd, "vehicle_type");
  const reg = s(fd, "vehicle_reg").toUpperCase().slice(0, 20);
  if (phone.replace(/\D/g, "").length < 9) go("error", "Please enter a valid phone number.");
  if (!VEHICLES.includes(vehicle)) go("error", "Please choose a vehicle type.");
  if (!["Bicycle", "On foot"].includes(vehicle) && reg.length < 3) go("error", "Please enter the vehicle registration.");

  const admin = createAdminClient();
  await admin.from("profiles").update({ phone }).eq("id", user.id);
  const { data: existing } = await admin.from("drivers").select("user_id").eq("user_id", user.id).maybeSingle();
  const { error } = existing
    ? await admin.from("drivers").update({ vehicle_type: vehicle, vehicle_reg: reg || null }).eq("user_id", user.id)
    : await admin.from("drivers").insert({ user_id: user.id, vehicle_type: vehicle, vehicle_reg: reg || null });
  if (error) go("error", "Could not save your application.");
  go("message", existing ? "Details updated." : "Application received. We will review it and you will get a notification.");
}

export async function setAvailability(fd: FormData) {
  const user = await me();
  const on = s(fd, "available") === "on";
  const { error, data } = await createAdminClient()
    .from("drivers").update({ available: on }).eq("user_id", user.id).eq("approved", true).select("user_id");
  if (error || !data?.length) go("error", "Only approved drivers can change availability.");
  go("message", on ? "You are online. Open jobs will show below." : "You are offline.");
}

export async function takeJob(fd: FormData) {
  const user = await me();
  const id = s(fd, "delivery_id");
  if (!isUuid(id)) go("error", "Invalid request.");
  const { error } = await createAdminClient().rpc("assign_delivery", { p_actor: user.id, p_delivery: id, p_driver: user.id });
  if (error) go("error", errText(error.message));
  go("message", "Job accepted. Head to the store to collect it.");
}

export async function releaseJob(fd: FormData) {
  const user = await me();
  const id = s(fd, "delivery_id");
  if (!isUuid(id)) go("error", "Invalid request.");
  const { error } = await createAdminClient().rpc("release_delivery", { p_actor: user.id, p_delivery: id, p_reason: s(fd, "note").slice(0, 300) });
  if (error) go("error", errText(error.message));
  go("message", "Job handed back to dispatch.");
}

export async function advanceJob(fd: FormData) {
  const user = await me();
  const id = s(fd, "delivery_id");
  const action = s(fd, "action");
  if (!isUuid(id) || !["collect", "start_route", "deliver", "fail"].includes(action)) go("error", "Invalid request.");
  const admin = createAdminClient();
  let proof: string | null = null;

  if (action === "deliver") {
    const file = fd.get("photo");
    if (!(file instanceof File) || file.size === 0) go("error", "Please take a delivery photo first.");
    const f = file as File;
    if (!f.type.startsWith("image/")) go("error", "The proof must be a photo.");
    if (f.size > 4_000_000) go("error", "That photo is too large. Please take it again.");
    const { data: leg } = await admin.from("deliveries").select("id").eq("id", id).eq("driver_id", user.id).eq("status", "en_route").maybeSingle();
    if (!leg) go("error", "That step is not available for this job right now.");
    proof = `${id}/${Date.now()}.jpg`;
    const { error: upErr } = await admin.storage.from("proof-of-delivery").upload(proof, Buffer.from(await f.arrayBuffer()), { contentType: f.type, upsert: false });
    if (upErr) go("error", "Could not upload the photo. Please try again.");
  }

  const { error } = await admin.rpc("driver_advance", {
    p_driver: user.id, p_delivery: id, p_action: action, p_note: s(fd, "note").slice(0, 300) || null, p_proof: proof,
  });
  if (error) {
    if (proof) await admin.storage.from("proof-of-delivery").remove([proof]);
    go("error", errText(error.message));
  }
  go("message", { collect: "Collected. Now head to the customer.", start_route: "On your way.", deliver: "Delivered. Well done!", fail: "Delivery marked as failed. Dispatch has been alerted." }[action]!);
}
