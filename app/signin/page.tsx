import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { currentUser } from "@/lib/auth";
import { homeFor, LOCK_MINUTES } from "@/lib/auth/core";
import { requestLink, signIn } from "./actions";

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  wrong: "That email and password don't match. If it's your first time, enter the setup code Clerra gave you.",
  locked: `Too many tries. Wait ${LOCK_MINUTES} minutes, or contact Clerra to reset your password.`,
  expired: "That step took too long. Sign in again with your setup code.",
};

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await currentUser();
  if (user) redirect(homeFor(user.role));
  const q = await searchParams;
  const emailOn = !!process.env.RESEND_API_KEY?.trim() && !!process.env.EMAIL_FROM?.trim();

  return (
    <main className="auth">
      <div className="auth-card stack">
        <Link href="/" aria-label="Clerra home" style={{ textDecoration: "none", alignSelf: "flex-start" }}><Logo /></Link>
        <div className="card stack">
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>Sign in</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>First time, or after a reset? Use the setup code Clerra gave you as your password. You&rsquo;ll then choose your own.</p>
          </div>
          {q.sent && <div className="notice notice-ok" role="status">If that email has a Clerra account, a sign-in link is on its way.</div>}
          {q.signedout && <div className="notice notice-ok" role="status">You&rsquo;re signed out.</div>}
          {q.error && <div className="notice notice-error" role="alert">{ERRORS[q.error] ?? "Something went wrong. Try again."}</div>}
          <form action={signIn} className="form">
            <label>
              Email
              <input type="email" name="email" autoComplete="username" inputMode="email" required defaultValue={q.email ?? ""} placeholder="you@yourbusiness.com" />
            </label>
            <label>
              Password or setup code
              <input type="password" name="password" autoComplete="current-password" required />
            </label>
            <button type="submit" className="btn btn-primary btn-block">Sign in</button>
          </form>
          <p className="muted small" style={{ margin: 0 }}>Forgot your password? Contact Clerra and we&rsquo;ll send you a new setup code.</p>
          {emailOn && (
            <details>
              <summary className="small">Email me a sign-in link instead</summary>
              <form action={requestLink} className="form" style={{ marginTop: 8 }}>
                <label>Email<input type="email" name="email" autoComplete="email" inputMode="email" required /></label>
                <button type="submit" className="btn btn-block">Email me a link</button>
              </form>
            </details>
          )}
        </div>
      </div>
    </main>
  );
}
