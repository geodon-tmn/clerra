import Link from "next/link";

const Mark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={(size * 38) / 34} viewBox="0 0 34 38" fill="none" aria-hidden="true">
    <path d="M3 3h28v32l-4.7-3-4.6 3-4.7-3-4.6 3-4.7-3L3 35z" stroke="#152D29" strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M10 18l5 5 10-11" stroke="#E9AD48" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function SiteBrand() {
  return (
    <Link href="/" className="site-brand" aria-label="Clerra home">
      <Mark /> <span>Clerra</span>
    </Link>
  );
}

/** Header on every public page, with sign-in (WEB-04). Signed-in people get a link back into the app. */
export function SiteHeader({ appHref }: { appHref: string | null }) {
  return (
    <header className="site-header">
      <nav className="site-nav" aria-label="Main">
        <SiteBrand />
        <div className="site-nav-links">
          <Link href="/#how">How it works</Link>
          <Link href="/#pricing">Pricing</Link>
          <Link href="/#bookkeepers">For bookkeepers</Link>
          <Link href="/#faq">Questions</Link>
        </div>
        {appHref ? (
          <Link href={appHref} className="site-signin">Open the app</Link>
        ) : (
          <Link href="/signin" className="site-signin">Sign in</Link>
        )}
        <Link href="/#signup" className="site-btn site-btn-sm">Start free</Link>
      </nav>
    </header>
  );
}

/** Footer on every public page, with privacy and terms (WEB-05). */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <span className="site-brand"><Mark size={24} /> <span>Clerra</span></span>
        <span className="site-footer-links">
          <Link href="/#bookkeepers">For bookkeepers</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/signin">Sign in</Link>
          <Link href="/#signup">Contact</Link>
        </span>
      </div>
    </footer>
  );
}

/** WhatsApp click-to-chat (WEB-06). Shown only when WHATSAPP_NUMBER is set. */
export function WhatsAppButton() {
  const n = process.env.WHATSAPP_NUMBER?.replace(/\D/g, "");
  if (!n) return null;
  const text = encodeURIComponent("Hi Clerra, I have a question.");
  return (
    <a className="site-wa" href={`https://wa.me/${n}?text=${text}`} target="_blank" rel="noopener noreferrer" aria-label="Chat with Clerra on WhatsApp">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" /></svg>
      <span>Questions? WhatsApp us</span>
    </a>
  );
}
