"use server";

import { redirect } from "next/navigation";
import { createAdminClient, createClient, hasRole } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const go = (kind: "message" | "error", m: string): never => redirect(`/logistics?${kind}=${encodeURIComponent(m)}`);

async function dispatcher() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/logistics");
  if (!(await hasRole(data.user.id, "logistics")) && !(await hasRole(data.user.id, "admin"))) redirect("/");
  return data.user;
}

export async function assignJob(fd: FormData) {
  const user = await dispatcher();
  const delivery = s(fd, "delivery_id");
  const driver = s(fd, "driver_id");
  if (!isUuid(delivery) || !isUuid(driver)) go("error", "Choose a driver first.");
  const { error } = await createAdminClient().rpc("assign_delivery", { p_actor: user.id, p_delivery: delivery, p_driver: driver });
  if (error) go("error", /^[A-Z]+\|(.*)$/m.exec(error.message)?.[1] ?? "Could not assign the job.");
  go("message", "Job assigned. The driver has been notified.");
}

export async function pullBack(fd: FormData) {
  const user = await dispatcher();
  const delivery = s(fd, "delivery_id");
  if (!isUuid(delivery)) go("error", "Invalid request.");
  const { error } = await createAdminClient().rpc("release_delivery", { p_actor: user.id, p_delivery: delivery, p_reason: s(fd, "note").slice(0, 300) });
  if (error) go("error", /^[A-Z]+\|(.*)$/m.exec(error.message)?.[1] ?? "Could not take the job back.");
  go("message", "Job is back on the board.");
}
