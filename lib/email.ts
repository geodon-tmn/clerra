/**
 * Send a sign-in link. With RESEND_API_KEY and EMAIL_FROM set, it goes by email
 * through Resend. Otherwise (development) the link is printed in the server
 * console, so you can sign in before email is set up.
 */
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
