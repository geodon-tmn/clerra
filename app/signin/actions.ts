"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { setSessionCookieFromAction } from "@/lib/auth";
import { choosePassword, createLoginToken, homeFor, signInWithPassword } from "@/lib/auth/core";
import { sendSignInLink } from "@/lib/email";
import { baseUrl } from "@/lib/url";

/** Sign in with email and password, or with a setup code the first time (POR-01). */
export async function signIn(formData: FormData) {
  const email = z.string().trim().email().safeParse(formData.get("email"));
  const secret = String(formData.get("password") ?? "");
  if (!email.success) redirect("/signin?error=email");
  if (!secret) redirect(`/signin?error=wrong&email=${encodeURIComponent(email.data)}`);
  const r = await signInWithPassword(await getDb(), email.data, secret);
  if (!r) redirect(`/signin?error=wrong&email=${encodeURIComponent(email.data)}`);
  if (r.kind === "locked") redirect(`/signin?error=locked&email=${encodeURIComponent(email.data)}`);
  if (r.kind === "choose") redirect(`/signin/new-password?token=${encodeURIComponent(r.token)}`);
  await setSessionCookieFromAction(r.sessionToken);
  redirect(homeFor(r.user.role));
}

/** Save the new password and sign in. */
export async function saveNewPassword(token: string, formData: FormData) {
  const r = await choosePassword(await getDb(), token, String(formData.get("password") ?? ""), String(formData.get("confirm") ?? ""));
  if ("error" in r) {
    if (r.error === "expired") redirect("/signin?error=expired");
    redirect(`/signin/new-password?token=${encodeURIComponent(token)}&error=${encodeURIComponent(String(r.error))}`);
  }
  await setSessionCookieFromAction(r.sessionToken);
  redirect(homeFor(r.user.role));
}

/** Email a sign-in link. Only offered once email is set up (RESEND_API_KEY and EMAIL_FROM). */
export async function requestLink(formData: FormData) {
  const email = z.string().trim().email().safeParse(formData.get("email"));
  if (!email.success) redirect("/signin?error=email");
  const created = await createLoginToken(await getDb(), email.data);
  if (created) await sendSignInLink(email.data, `${await baseUrl()}/auth/verify?token=${created.token}`);
  redirect("/signin?sent=1");
}
