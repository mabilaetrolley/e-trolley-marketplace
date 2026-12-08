"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "@/lib/constants";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const done = (m: string) => redirect(`/account?message=${encodeURIComponent(m)}`);
const fail = (m: string) => redirect(`/account?error=${encodeURIComponent(m)}`);

async function authed() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login?next=/account");
  return { supabase, user: data.user };
}

export async function updateProfile(fd: FormData) {
  const { supabase, user } = await authed();
  const full_name = s(fd, "full_name");
  const language = ["en", "ve", "nso"].includes(s(fd, "language")) ? s(fd, "language") : "en";
  if (full_name.length < 2) fail("Please enter your full name.");
  const { error } = await supabase
    .from("profiles")
    .update({ full_name, phone: s(fd, "phone") || null, language })
    .eq("id", user.id);
  if (error) fail("Could not save your profile.");
  done("Profile updated.");
}

export async function addAddress(fd: FormData) {
  const { supabase, user } = await authed();
  const line1 = s(fd, "line1");
  if (line1.length < 3) fail("Please enter the street address.");
  const makeDefault = fd.get("is_default") === "on";
  if (makeDefault) await supabase.from("addresses").update({ is_default: false }).eq("user_id", user.id);
  const { count } = await supabase.from("addresses").select("id", { count: "exact", head: true }).eq("user_id", user.id);
  const { error } = await supabase.from("addresses").insert({
    user_id: user.id,
    label: s(fd, "label") || "Home",
    line1,
    locality: s(fd, "locality") || null,
    is_default: makeDefault || (count ?? 0) === 0,
  });
  if (error) fail("Could not save the address.");
  done("Address saved.");
}

export async function setDefaultAddress(fd: FormData) {
  const { supabase, user } = await authed();
  const id = s(fd, "id");
  if (!isUuid(id)) fail("Invalid address.");
  await supabase.from("addresses").update({ is_default: false }).eq("user_id", user.id);
  const { error } = await supabase.from("addresses").update({ is_default: true }).eq("id", id).eq("user_id", user.id);
  if (error) fail("Could not update the default address.");
  done("Default address updated.");
}

export async function deleteAddress(fd: FormData) {
  const { supabase, user } = await authed();
  const id = s(fd, "id");
  if (!isUuid(id)) fail("Invalid address.");
  const { error } = await supabase.from("addresses").delete().eq("id", id).eq("user_id", user.id);
  if (error) fail("Could not remove the address (it may be used by an order).");
  done("Address removed.");
}

export async function changePassword(fd: FormData) {
  const { supabase } = await authed();
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) fail("Password must be at least 8 characters.");
  const { error } = await supabase.auth.updateUser({ password });
  if (error) fail(error.message);
  done("Password changed.");
}
