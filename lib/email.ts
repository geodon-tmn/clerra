/**
 * Send a sign-in link. With RESEND_API_KEY and EMAIL_FROM set, it goes by email
 * through Resend. Otherwise (development) the link is printed in the server
 * console, so you can sign in before email is set up.
 */
/** Send a plain-text email through Resend, or print it in the console when email isn't set up. */
export async function sendEmail(to: string, subject: string, text: string): Promise<"email" | "console"> {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!key || !from) {
    console.log(`\n[email] To ${to}: ${subject}\n${text}\n`);
    return "console";
  }
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to, subject, text }),
    });
  } catch (e) {
    console.error(`[email] Couldn't reach Resend for ${to}: ${(e as Error).message}`);
    return "console";
  }
  if (!res.ok) {
    // Resend says why, e.g. the sending domain isn't verified yet. The message itself isn't logged.
    console.error(`[email] Email to ${to} failed (${res.status}): ${subject}. Resend said: ${(await res.text().catch(() => "")).slice(0, 300)}`);
    return "console";
  }
  return "email";
}

export async function sendSignInLink(to: string, url: string): Promise<"email" | "console"> {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!key || !from) {
    console.log(`\n[sign-in] Link for ${to} (valid 15 minutes):\n${url}\n`);
    return "console";
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from,
      to,
      subject: "Your Clerra sign-in link",
      text: `Use this link to sign in to Clerra. It works once and expires in 15 minutes.\n\n${url}\n\nIf you didn't ask for it, you can ignore this email.`,
    }),
  });
  if (!res.ok) {
    console.error(`[sign-in] Email to ${to} failed (${res.status}); link printed instead:\n${url}`);
    return "console";
  }
  return "email";
}
