import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { getDb } from "@/db";
import { userForChooseToken } from "@/lib/auth/core";
import { MIN_PASSWORD } from "@/lib/auth/password";
import { saveNewPassword } from "../actions";

export const dynamic = "force-dynamic";

/** Choose a password after signing in with a setup code (POR-01). */
export default async function NewPassword({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  const user = token ? await userForChooseToken(await getDb(), token) : null;
  if (!token || !user) redirect("/signin?error=expired");
  return (
    <main className="auth">
      <div className="auth-card stack">
        <Link href="/" aria-label="Clerra home" style={{ textDecoration: "none", alignSelf: "flex-start" }}><Logo /></Link>
        <div className="card stack">
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>Choose your password</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>For {user.email}. You&rsquo;ll use it every time you sign in.</p>
          </div>
          {error && <div className="notice notice-error" role="alert">{error}</div>}
          <form action={saveNewPassword.bind(null, token)} className="form">
            <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
            <label>
              New password
              <input type="password" name="password" autoComplete="new-password" minLength={MIN_PASSWORD} required />
              <span className="hint">At least {MIN_PASSWORD} characters. A few words together is easy to remember and hard to guess.</span>
            </label>
            <label>
              Type it again
              <input type="password" name="confirm" autoComplete="new-password" minLength={MIN_PASSWORD} required />
            </label>
            <p className="hint">By saving your password, you agree to Clerra&rsquo;s <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy statement</a>, including your data being stored in the United States.</p>
            <button type="submit" className="btn btn-primary btn-block">Save and sign in</button>
          </form>
        </div>
      </div>
    </main>
  );
}
