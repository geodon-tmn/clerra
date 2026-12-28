import type { Metadata } from "next";
import { HeroDemo } from "@/components/site/HeroDemo";
import { SampleReceipts } from "@/components/site/SampleReceipts";
import { SignupForm } from "@/components/site/SignupForm";
import { BOOKS_OPTIONS, VOLUME_OPTIONS } from "@/lib/leads";

export const metadata: Metadata = {
  title: "Clerra: bookkeeping help for small and medium-sized businesses",
  description: "Upload receipts or supplier bills from your phone or computer. WhatsApp is coming soon. A person checks every line. You or your bookkeeper import the file.",
};

const PLANS = [
  { name: "Starter", price: 39, bills: 25, check: "Checked by a person when flagged" },
  { name: "Growth", price: 69, bills: 75, check: "Checked by a person when flagged", featured: true },
  { name: "Pro", price: 119, bills: 150, check: "Every bill checked by a person" },
  { name: "Business", price: 199, bills: 300, check: "Every bill checked by a person" },
];

const FAQS: [string, string][] = [
  ["Can I keep my bookkeeper?", "Yes. Clerra prepares the files and your bookkeeper or accountant imports and reviews them as they do today."],
  ["Which files can I send?", "Photos and PDFs of receipts and bills, and spreadsheet invoices in CSV or Excel. Upload them in the app from your phone or computer. Sending them on WhatsApp is coming soon."],
  ["I don't use accounting software. Can I still use Clerra?", "Yes. We keep your purchase records organised, with every line and its VAT, and give you files ready for your accountant."],
  ["How do I get started?", "Fill in the form at the bottom of this page. We'll set up your account with your supplier list and chart of accounts, then you can start sending receipts."],
];

const Arrow = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);

/** Home page: what Clerra does, who it's for and how it works (WEB-01), pricing (WEB-02), sign-up (WEB-03). */
export default function Home() {
  return (
    <>
      <section className="site-wrap site-hero">
        <div className="site-hero-copy">
          <p className="site-eyebrow">Bookkeeping help for small and medium-sized businesses</p>
          <h1 className="site-h1">Snap the receipt. <span>We&rsquo;ll get it into your books.</span></h1>
          <p className="site-lead">Upload receipts or supplier bills from your phone or computer. A person checks every line. You or your bookkeeper import the file.</p>
          <p className="site-soon-line"><span className="site-soon">Coming soon</span> Send them straight from WhatsApp.</p>
          <div className="site-hero-ctas">
            <a href="#signup" className="site-btn">Start your free month <Arrow /></a>
            <a href="#how" className="site-link-strong">See how it works</a>
          </div>
        </div>
        <HeroDemo />
      </section>

      <section id="how" className="site-wrap site-section">
        <h2 className="site-h2 center">From receipt to ready in three steps</h2>
        <div className="site-steps">
          <div>
            <svg width="88" height="88" viewBox="0 0 96 96" fill="none" stroke="#086653" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="28" y="10" width="40" height="76" rx="8" /><path d="M42 78h12M48 60V30M38 40l10-10 10 10" /><path d="M74 14l8-6M78 24l10-2" stroke="#E9AD48" /></svg>
            <h3>1. Send it</h3>
            <p>Upload a photo, PDF or spreadsheet from your phone or computer.</p>
            <p><span className="site-soon">Coming soon</span> Or send it on WhatsApp.</p>
          </div>
          <div>
            <svg width="88" height="88" viewBox="0 0 96 96" fill="none" stroke="#086653" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="12" y="12" width="48" height="60" rx="6" /><path d="M22 28l4 4 8-8M22 46l4 4 8-8M40 30h10M40 48h8" /><circle cx="62" cy="60" r="16" /><path d="M74 72l12 12" /><path d="M55 60l5 5 9-10" stroke="#E9AD48" /></svg>
            <h3>2. We read and check it</h3>
            <p>A person verifies each line.</p>
          </div>
          <div>
            <svg width="88" height="88" viewBox="0 0 96 96" fill="none" stroke="#086653" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 58v18a4 4 0 0 0 4 4h64a4 4 0 0 0 4-4V58" /><path d="M12 58h20l4 8h24l4-8h20" /><path d="M48 14v34M36 36l12 12 12-12" stroke="#E9AD48" /></svg>
            <h3>3. Import it</h3>
            <p>Download a file for your books.</p>
          </div>
        </div>
        <div className="site-callout">
          <strong>Don&rsquo;t use accounting software?</strong> We&rsquo;ll keep your purchase records organised and ready for your accountant.
        </div>
      </section>

      <section className="site-wrap site-section">
        <SampleReceipts />
      </section>

      <section className="site-wrap site-section site-split">
        <div className="site-split-art">
          <svg viewBox="0 0 380 300" fill="none" aria-hidden="true">
            <rect x="20" y="70" width="230" height="180" rx="16" fill="#EAF4EF" />
            <rect x="60" y="30" width="150" height="190" rx="8" fill="#fff" stroke="#C9D4CF" strokeWidth="2" transform="rotate(-8 135 125)" />
            <rect x="100" y="60" width="150" height="190" rx="8" fill="#fff" stroke="#C9D4CF" strokeWidth="2" transform="rotate(-4 175 155)" />
            <path d="M120 110h90M120 135h70M120 160h90M120 185h55" stroke="#D3DED9" strokeWidth="8" strokeLinecap="round" />
            <circle cx="250" cy="190" r="52" fill="#fff" stroke="#152D29" strokeWidth="10" />
            <path d="M288 228l40 40" stroke="#152D29" strokeWidth="14" strokeLinecap="round" />
            <path d="M226 190l17 17 30-34" stroke="#E9AD48" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M300 40l10-22M322 56l22-10M318 82h20" stroke="#E9AD48" strokeWidth="5" strokeLinecap="round" />
          </svg>
        </div>
        <div>
          <h2 className="site-h2">Technology reads it. People check it.</h2>
          <p>We check the supplier, every line, the VAT and the total against each other. If anything is unclear, we flag it and ask you before it goes into your file.</p>
          <a href="/privacy" className="site-link-strong">Privacy →</a>
        </div>
      </section>

      <section id="bookkeepers" className="site-wrap site-section">
        <div className="site-band">
          <h2 className="site-h2">For bookkeepers</h2>
          <p>Clerra sits in front of your clients&rsquo; books, not in place of them. Your clients send their receipts and bills to us. You get checked entries in the import layout you already use, matched to their supplier list, chart of accounts and tax codes. You still import and review.</p>
        </div>
      </section>

      <section id="pricing" className="site-wrap site-section">
        <h2 className="site-h2 center">Simple monthly pricing</h2>
        <p className="site-sub center">Prices in BBD. First month free.</p>
        <div className="site-plans">
          {PLANS.map((p) => (
            <div key={p.name} className={`site-plan${p.featured ? " featured" : ""}`}>
              <h3>{p.name}</h3>
              <div className="site-price num">${p.price}<span>/mo</span></div>
              <div>Up to {p.bills} bills per month</div>
              <ul><li>{p.check}</li><li>Import-ready files</li></ul>
              <a href="#signup" className={p.featured ? "site-btn site-btn-light" : "site-btn site-btn-outline"}>Start free</a>
            </div>
          ))}
        </div>
        <p className="site-sub center">More than 300 bills a month? <a href="#signup">Ask about volume pricing</a></p>
      </section>

      <section id="faq" className="site-wrap site-section site-faq">
        <h2 className="site-h2">Common questions</h2>
        <div className="site-faq-list">
          {FAQS.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="signup" className="site-wrap site-section">
        <div className="site-signup">
          <div>
            <h2 className="site-h2">Get your first month free</h2>
            <p>Tell us a little about your business. We&rsquo;ll set up your account and show you how to send your first receipts.</p>
          </div>
          <SignupForm books={BOOKS_OPTIONS} volumes={VOLUME_OPTIONS} />
        </div>
      </section>
    </>
  );
}
