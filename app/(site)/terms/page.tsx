import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms | Clerra" };

/** Terms of service (WEB-05). Draft wording: to be reviewed before launch. */
export default function Terms() {
  return (
    <article className="site-wrap site-legal">
      <h1 className="site-h2">Terms</h1>
      <p className="site-draft">Draft for review. This page will be finalised before Clerra opens to the public.</p>
      <h2>The service</h2>
      <p>Clerra reads the receipts, bills and invoices you send, checks them, and prepares files for you or your bookkeeper to import into your books. Clerra doesn&rsquo;t replace your accounting software, bookkeeper or accountant.</p>
      <h2>Your part</h2>
      <p>Send documents that belong to your business. Review the entries before you import them, or choose to have checked entries included automatically.</p>
      <h2>Plans and billing</h2>
      <p>Plans are monthly and priced in BBD, as shown on the home page. Billing terms will be set out here before launch.</p>
    </article>
  );
}
