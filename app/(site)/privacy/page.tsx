import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy | Clerra" };

/** Privacy policy (WEB-05). Draft wording: to be reviewed before launch. */
export default function Privacy() {
  return (
    <article className="site-wrap site-legal">
      <h1 className="site-h2">Privacy</h1>
      <p className="site-draft">Draft for review. This page will be finalised before Clerra opens to the public.</p>
      <h2>What we collect</h2>
      <p>The contact details you give us when you sign up: your name, business name, email and WhatsApp number. The receipts, bills and invoices you send us, and the bookkeeping entries we prepare from them. Your supplier list, chart of accounts and tax codes, so entries match your books.</p>
      <h2>How we use it</h2>
      <p>To read your documents, check them, prepare your import files, and contact you about your account. Documents are read with the help of AI services and checked by people on our team.</p>
      <h2>Who can see it</h2>
      <p>You, the people you add to your account, and Clerra staff who check your documents. We don&rsquo;t sell your information.</p>
      <h2>Your choices</h2>
      <p>You can ask us for a copy of your information or ask us to delete it. Use the contact form on the home page.</p>
    </article>
  );
}
