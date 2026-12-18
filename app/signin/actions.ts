"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { createLoginToken } from "@/lib/auth/core";
import { sendSignInLink } from "@/lib/email";
import { baseUrl } from "@/lib/url";

/** Send a sign-in link. Says the same thing whether or not the email exists. */
export async function requestLink(formData: FormData) {
  const email = z.string().trim().email().safeParse(formData.get("email"));
  if (!email.success) redirect("/signin?error=email");
  const created = await createLoginToken(await getDb(), email.data);
  let via = "email";
  if (created) {
    via = await sendSignInLink(email.data, `${await baseUrl()}/auth/verify?token=${created.token}`);
  } else if (!process.env.RESEND_API_KEY) {
    via = "console";
    console.log(`\n[sign-in] No active account for ${email.data}. Ask an admin to add them, or set ADMIN_EMAIL for the first admin.\n`);
  }
  redirect(`/signin?sent=1${via === "console" ? "&dev=1" : ""}`);
}
