import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = { title: "Terms | Clerra" };

/**
 * Terms of service (WEB-05), with data processing terms for the Barbados Data Protection Act,
 * 2019-29, and acceptable use that reflects Barbados anti-money-laundering law. Facts in lib/legal.ts.
 */
export default function Terms() {
  return (
    <article className="site-wrap site-legal">
      <h1 className="site-h2">Terms</h1>
      <p className="site-legal-meta">Last updated {LEGAL.updated}</p>
      {LEGAL.DRAFT && <p className="site-draft">Draft for legal review. The details in brackets will be filled in before Clerra opens to the public.</p>}

      <p>These terms are an agreement between your business and {LEGAL.operator} (&ldquo;Clerra&rdquo;, &ldquo;we&rdquo;). By setting a password and using Clerra, you agree to them on behalf of your business, and you confirm that you&rsquo;re 18 or older and allowed to act for it. Our <Link href="/privacy">Privacy statement</Link> explains how we handle personal data.</p>

      <h2 id="service">1. What Clerra does</h2>
      <p>Clerra reads the receipts, bills and invoices you send, checks them, and prepares entries and import files for you or your bookkeeper to bring into your own books, such as QuickBooks, Zoho Books or a spreadsheet.</p>
      <ul>
        <li>Clerra doesn&rsquo;t replace your accounting software, bookkeeper or accountant, and doesn&rsquo;t give accounting, tax or legal advice.</li>
        <li>Clerra uses AI to read documents. It flags what it isn&rsquo;t sure of, but it can still make mistakes. Check entries before you import or rely on them. Outsourced review, where offered, reduces mistakes but doesn&rsquo;t remove them.</li>
        <li>You remain responsible for your books, your tax returns, and keeping your business records for as long as the law requires. Download your exports and keep them in your own records.</li>
        <li>Clerra doesn&rsquo;t hold, move or pay money for you.</li>
      </ul>

      <h2 id="accounts">2. Your account</h2>
      <ul>
        <li>Keep passwords private, and don&rsquo;t share sign-ins. Add each person who needs access as their own user, and remove people who leave.</li>
        <li>You&rsquo;re responsible for what people on your account do in Clerra.</li>
        <li>Tell us straight away if you think someone has got into your account without permission.</li>
        <li>Ask us to add or remove people, or remove them yourself where the app lets you.</li>
      </ul>

      <h2 id="content">3. Your documents and data</h2>
      <ul>
        <li>Your documents, entries and other data belong to your business. You give us permission to store and process them only to provide Clerra to you, as described in these terms and our Privacy statement.</li>
        <li>You confirm that you&rsquo;re allowed to send us each document, including any personal data in it, and that you&rsquo;ve told the people concerned what the law requires.</li>
        <li>Send only what the bookkeeping needs. Don&rsquo;t upload patient or client records, identity documents, or pages showing a full card or bank account number.</li>
        <li>We don&rsquo;t use your documents to train AI models, and what Clerra learns from your corrections is used only for your business.</li>
      </ul>

      <h2 id="use">4. Acceptable use, and money laundering</h2>
      <p>Use Clerra only for your business&rsquo;s genuine, lawful records. You must not use it to:</p>
      <ul>
        <li>create, alter or record false, forged or made-up receipts, invoices or transactions;</li>
        <li>hide where money came from or where it went, evade tax, launder money, finance terrorism, or get around sanctions;</li>
        <li>process documents you have no right to, or other people&rsquo;s data without a lawful basis;</li>
        <li>break into, overload, copy or take apart the service, or get around its security or limits.</li>
      </ul>
      <p>Clerra prepares bookkeeping entries from documents you provide. It doesn&rsquo;t check that transactions are genuine and doesn&rsquo;t carry out customer due diligence for you. If you&rsquo;re a business covered by the Money Laundering and Financing of Terrorism (Prevention and Control) Act, such as an accountant, your duties under that Act stay with you.</p>
      <p>If we reasonably suspect unlawful use, we may suspend or close the account, keep the related records, and report or provide information to the Financial Intelligence Unit, the police or other authorities as the law requires or allows. Where the law doesn&rsquo;t allow us to tell you, we won&rsquo;t.</p>

      <h2 id="bookkeepers">5. Bookkeepers and partners</h2>
      <ul>
        <li>A bookkeeper who uses Clerra for a client must have that client&rsquo;s permission, and acts for the client in Clerra.</li>
        <li>The client&rsquo;s data belongs to the client. The client can ask us at any time who has access to its account and have a bookkeeper removed, and it keeps its data if it does.</li>
        <li>Partner prices and referral commissions apply as agreed with each partner in writing. Partner prices are for clients the partner manages, not for the partner&rsquo;s own business.</li>
      </ul>

      <h2 id="billing">6. Plans and billing</h2>
      <ul>
        <li>Plans, document allowances and prices are as shown on our website when you subscribe, in Barbados dollars, plus VAT where it applies. Any free trial is as offered when you sign up.</li>
        <li>Plans are paid in advance, monthly or yearly. Documents over your plan&rsquo;s allowance are charged at the rate shown on our website.</li>
        <li>We&rsquo;ll give at least 30 days&rsquo; notice of a price change. It applies from your next billing period after the notice ends.</li>
        <li>You can cancel at any time. Cancellation takes effect at the end of the period you&rsquo;ve paid for, and we don&rsquo;t refund part periods, unless the law requires it.</li>
        <li>If a payment is overdue, we&rsquo;ll remind you before we pause the account. Your data isn&rsquo;t deleted while an account is paused.</li>
      </ul>

      <h2 id="processing">7. Data processing terms</h2>
      <p>For personal data in the documents your business sends, your business is the data controller and Clerra is its data processor under the Barbados Data Protection Act, 2019-29. Clerra will:</p>
      <ul>
        <li>process that data only to provide Clerra, on your business&rsquo;s documented instructions, which are these terms and how you use Clerra;</li>
        <li>make sure our staff are bound to keep it confidential;</li>
        <li>keep appropriate technical and organisational security measures in place;</li>
        <li>use only the service providers named in our Privacy statement, under written terms that protect the data at least as well, and give you at least 14 days&rsquo; notice of a new one, so you can object or leave;</li>
        <li>help you answer requests from people exercising their rights, and with security, breach notices and data protection impact assessments, as far as we reasonably can;</li>
        <li>tell you without undue delay after we become aware of a breach affecting your business&rsquo;s data, with what you need to meet your own 72-hour duty to the Commissioner;</li>
        <li>let you download your data at any time, and when your account closes, delete it within {LEGAL.closedAccountDays} days unless the law requires us to keep it;</li>
        <li>give you the information needed to show these terms are met.</li>
      </ul>
      <p>Your data is stored and processed in the United States, as our Privacy statement describes. You instruct and agree to this, and confirm you have the basis to allow it for the personal data in your documents.</p>

      <h2 id="confidential">8. Confidentiality</h2>
      <p>We treat your documents and business information as confidential, and use them only to provide Clerra. We disclose them only as these terms and our Privacy statement allow, or as the law requires.</p>

      <h2 id="ours">9. Our software</h2>
      <p>Clerra&rsquo;s software, design and content belong to us. You may use them only through your account, for your business. If you send us ideas or feedback, we may use them freely.</p>

      <h2 id="availability">10. Availability and changes</h2>
      <p>We work to keep Clerra available and accurate, with reasonable care and skill, but we can&rsquo;t promise it will always be available or free of errors. We may change features. We&rsquo;ll tell you in advance before we remove anything you rely on.</p>

      <h2 id="liability">11. Liability</h2>
      <ul>
        <li>We aren&rsquo;t responsible for decisions you make from entries you didn&rsquo;t check, for errors in documents you sent, or for tax, penalties or interest charged to your business.</li>
        <li>We aren&rsquo;t liable for lost profits, lost business or other indirect losses.</li>
        <li>Our total liability to your business for any claim is limited to the fees you paid us in the 3 months before the claim.</li>
        <li>Nothing in these terms limits liability that the law doesn&rsquo;t allow to be limited, such as for fraud.</li>
      </ul>
      <p>Your business will cover our reasonable losses if it breaks section 4, or sends us documents or personal data it had no right to send.</p>

      <h2 id="ending">12. Suspension and ending</h2>
      <p>You can close your account at any time. We may suspend or close an account that breaks these terms, after notice where we reasonably can. When an account closes, you can download your data for {LEGAL.closedAccountDays} days, then it&rsquo;s deleted as described in section 7. Sections 3, 4, 7, 8, 11 and 13 continue after the account ends.</p>

      <h2 id="general">13. General</h2>
      <ul>
        <li>We may update these terms. We&rsquo;ll tell you at least 30 days before a significant change takes effect; using Clerra after that means you accept it.</li>
        <li>We may send notices to the email on your account. Agreements and notices made electronically are valid, as the Electronic Transactions Act allows.</li>
        <li>These terms are governed by the laws of Barbados, and the courts of Barbados decide any dispute. We&rsquo;ll try to settle any problem with you directly first.</li>
        <li>Questions about these terms: {LEGAL.privacyEmail}, or {LEGAL.address}.</li>
      </ul>

      <p className="site-legal-meta">Version {LEGAL.VERSION}.</p>
    </article>
  );
}
