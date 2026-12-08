"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createAdminClient, createClient } from "@/lib/supabase/server";

function s(fd: FormData, k: string) {
  return String(fd.get(k) ?? "").trim();
}
function enc(msg: string) {
  return encodeURIComponent(msg);
}
async function siteOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") || h.get("host");
  const proto = h.get("x-forwarded-proto") || "https";
  return host ? `${proto}://${host}` : "";
}
function safeNext(n: string) {
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

export async function signUp(fd: FormData) {
  const email = s(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const full_name = s(fd, "full_name");
  const phone = s(fd, "phone");
  const language = ["en", "ve", "nso"].includes(s(fd, "language")) ? s(fd, "language") : "en";

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) redirect(`/signup?error=${enc("Enter a valid email address.")}`);
  if (password.length < 8) redirect(`/signup?error=${enc("Password must be at least 8 characters.")}`);
  if (full_name.length < 2) redirect(`/signup?error=${enc("Please enter your full name.")}`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${await siteOrigin()}/auth/confirm?next=/account`, data: { full_name } },
  });
  if (error) redirect(`/signup?error=${enc(error.message)}`);
  if (!data.user || (data.user.identities && data.user.identities.length === 0)) {
    redirect(`/login?error=${enc("That email is already registered. Please sign in.")}`);
  }

  // Profile and the customer role are created server-side only (never from the browser).
  const admin = createAdminClient();
  const p = await admin.from("profiles").upsert({ id: data.user.id, full_name, phone: phone || null, language });
  const r = await admin.from("user_roles").upsert({ user_id: data.user.id, role: "customer" });
  if (p.error || r.error) redirect(`/signup?error=${enc("Could not finish creating your profile. Please try again.")}`);

  if (data.session) redirect("/account");
  redirect(`/login?message=${enc("Account created. Check your email to confirm your address, then sign in.")}`);
}

export async function signIn(fd: FormData) {
  const email = s(fd, "email").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const next = safeNext(s(fd, "next") || "/");
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const msg = /confirm/i.test(error.message) ? "Please confirm your email first (check your inbox)." : "Incorrect email or password.";
    redirect(`/login?error=${enc(msg)}&next=${enc(next)}`);
  }
  redirect(next);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

export async function requestPasswordReset(fd: FormData) {
  const email = s(fd, "email").toLowerCase();
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${await siteOrigin()}/auth/confirm?next=/account%23password`,
  });
  // Same message whether or not the email exists.
  redirect(`/login?message=${enc("If that email is registered, a reset link is on its way.")}`);
}
