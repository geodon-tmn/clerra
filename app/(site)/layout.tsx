import { SiteFooter, SiteHeader, WhatsAppButton } from "@/components/site/SiteChrome";
import { currentUser } from "@/lib/auth";
import { homeFor } from "@/lib/auth/core";
import "./site.css";

export const dynamic = "force-dynamic";

/** Public website: home, privacy and terms (WEB-01 to WEB-06). */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <div className="site">
      <a href="#main" className="site-skip">Skip to content</a>
      <SiteHeader appHref={user ? homeFor(user.role) : null} />
      <main id="main">{children}</main>
      <SiteFooter />
      <WhatsAppButton />
    </div>
  );
}
