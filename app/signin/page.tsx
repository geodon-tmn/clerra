import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { currentUser } from "@/lib/auth";
import { homeFor } from "@/lib/auth/core";
import { requestLink } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  expired: "That sign-in link has expired or was already used. Ask for a new one.",
};

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await currentUser();
  if (user) redirect(homeFor(user.role));
  const q = await searchParams;

  return (
    <main className="auth">
      <div className="auth-card stack">
        <Link href="/" aria-label="Clerra home" style={{ textDecoration: "none", alignSelf: "flex-start" }}><Logo /></Link>
        <div className="card stack">
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>Sign in</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>We&rsquo;ll email you a link. No password needed.</p>
          </div>
          {q.sent ? (
            <div className="notice notice-ok" role="status">
              If that email has a Clerra account, a sign-in link is on its way. It works once and expires in 15 minutes.
              {q.dev && <><br /><br /><strong>Development:</strong> email isn&rsquo;t set up yet, so the link is printed in the Replit console where the app is running.</>}
            </div>
          ) : null}
          {q.signedout && !q.sent && <div className="notice notice-ok" role="status">You&rsquo;re signed out.</div>}
          {q.error && <div className="notice notice-error" role="alert">{ERRORS[q.error] ?? "Something went wrong. Try again."}</div>}
          <form action={requestLink} className="form">
            <label>
              Work email
              <input type="email" name="email" autoComplete="email" inputMode="email" required placeholder="you@yourbusiness.com" data-lpignore="true" data-1p-ignore="true" />
            </label>
            <button type="submit" className="btn btn-primary btn-block">Email me a sign-in link</button>
          </form>
        </div>
      </div>
    </main>
  );
}
