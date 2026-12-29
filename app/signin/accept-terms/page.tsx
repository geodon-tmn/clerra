import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { TermsCheck } from "@/components/TermsCheck";
import { requireUser } from "@/lib/auth";
import { acceptedCurrentTerms, homeFor } from "@/lib/auth/core";
import { LEGAL } from "@/lib/legal";
import { agreeToTerms } from "../actions";

export const dynamic = "force-dynamic";

/**
 * For people who joined before the current Terms and Privacy statement, or after they change:
 * review and accept before using Clerra again (WEB-05).
 */
export default async function AcceptTerms({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await requireUser();
  if (acceptedCurrentTerms(user)) redirect(homeFor(user.role));
  const { error } = await searchParams;
  return (
    <main className="auth">
      <div className="auth-card stack">
        <Link href="/" aria-label="Clerra home" style={{ textDecoration: "none", alignSelf: "flex-start" }}><Logo /></Link>
        <div className="card stack">
          <div>
            <h1 className="display" style={{ fontSize: 26, margin: 0 }}>{user.termsVersion ? "Our terms have changed" : "Review our terms"}</h1>
            <p className="muted" style={{ margin: "6px 0 0" }}>Please read and accept Clerra&rsquo;s Terms and Privacy statement (updated {LEGAL.updated}) to keep using Clerra.</p>
          </div>
          {error && <div className="notice notice-error" role="alert">{error}</div>}
          <form action={agreeToTerms} className="form">
            <TermsCheck />
            <button type="submit" className="btn btn-primary btn-block">Accept and continue</button>
          </form>
          <form action="/signout" method="post"><button type="submit" className="btn btn-block">Sign out</button></form>
        </div>
      </div>
    </main>
  );
}
