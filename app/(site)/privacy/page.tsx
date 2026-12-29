import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL, SUBPROCESSORS, UPCOMING_SUBPROCESSORS } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy statement | Clerra" };

/**
 * Privacy statement (WEB-05), written for the Barbados Data Protection Act, 2019-29 (BDPA).
 * It must stay true to what the app does: change it with the code. Facts in lib/legal.ts.
 */
export default function Privacy() {
  return (
    <article className="site-wrap site-legal">
      <h1 className="site-h2">Privacy statement</h1>
      <p className="site-legal-meta">Last updated {LEGAL.updated}</p>
      {LEGAL.DRAFT && <p className="site-draft">Draft for legal review. The details in brackets will be filled in before Clerra opens to the public.</p>}

      <p>Clerra turns photos and files of receipts and supplier bills into checked bookkeeping entries. This statement explains what personal data we handle, why, who sees it, and the rights you have under the Barbados Data Protection Act, 2019-29.</p>

      <h2 id="who">1. Who we are</h2>
      <p>Clerra is run by {LEGAL.operator}, {LEGAL.address} (&ldquo;Clerra&rdquo;, &ldquo;we&rdquo;). Our data protection contact is {LEGAL.dataProtectionLead}, at {LEGAL.privacyEmail}.</p>

      <h2 id="roles">2. Our two roles</h2>
      <ul>
        <li><strong>Your account and our website.</strong> For the details you give us to sign up, sign in and work with us, Clerra decides how the data is used. In law, we are the <em>data controller</em>.</li>
        <li><strong>The documents your business sends.</strong> Receipts, bills and invoices can carry other people&rsquo;s details, such as a supplier&rsquo;s name or a staff member who signed for a delivery. For these, your business is the data controller and Clerra is its <em>data processor</em>: we use them only to provide the service, on your business&rsquo;s instructions, under the data processing terms in our <Link href="/terms#processing">Terms</Link>.</li>
      </ul>

      <h2 id="collect">3. What we collect</h2>
      <ul>
        <li><strong>When you ask to sign up:</strong> your business name, your name, work email, WhatsApp number if you give one, which books you use, and how many receipts you have a month.</li>
        <li><strong>Your account:</strong> the names, emails and roles of the people on your account, and sign-in records. Passwords are stored only in scrambled (hashed) form; we can&rsquo;t read them.</li>
        <li><strong>Your documents and what we make from them:</strong> the files you upload, what Clerra read on them, your corrections, your supplier list, chart of accounts and tax codes, and the export files we prepare.</li>
        <li><strong>Technical records:</strong> one sign-in cookie, and the basic records our hosting provider keeps for security, such as IP address and the time of each request.</li>
        <li><strong>What you tell us:</strong> messages to us and notes from support.</li>
      </ul>
      <p>We don&rsquo;t take card or bank account numbers through Clerra, and we don&rsquo;t use advertising or tracking cookies.</p>
      <p><strong>Please don&rsquo;t send more than the bookkeeping needs.</strong> Clerra is for supplier bills and receipts. Don&rsquo;t upload patient or client records, identity documents, or pages that show a full card or bank account number. If a document must include another person&rsquo;s sensitive details, your business needs a lawful basis to share it with us.</p>

      <h2 id="use">4. How we use it, and why we&rsquo;re allowed to</h2>
      <ul>
        <li><strong>To provide Clerra</strong>: read and check your documents, prepare entries and import files, and support you. This is needed to carry out our agreement with you.</li>
        <li><strong>To get better at your documents</strong>: Clerra remembers your corrections, each supplier&rsquo;s date order and usual account, and which suppliers it can trust. This learning stays inside your business&rsquo;s account and is never used for another business. You can see and remove it under Settings, What Clerra has learned.</li>
        <li><strong>To keep Clerra secure and lawful</strong>: preventing misuse, keeping an audit record of changes, and meeting legal duties.</li>
        <li><strong>To tell you about Clerra</strong>: account and service messages as part of the service. Marketing only if you agree, and you can stop it at any time.</li>
      </ul>
      <p>We don&rsquo;t sell personal data. We don&rsquo;t use your documents to train AI models, ours or anyone else&rsquo;s.</p>

      <h2 id="ai">5. How AI is used</h2>
      <p>Documents are read by Claude, an AI model from Anthropic, through Anthropic&rsquo;s commercial service. Under Anthropic&rsquo;s commercial terms, what we send isn&rsquo;t used to train its models, and Anthropic deletes it from its systems within 30 days unless the law or misuse requires otherwise. What Clerra reads is a suggestion: you, your bookkeeper or our team check it before it&rsquo;s used, and anything unclear is flagged. Clerra doesn&rsquo;t make decisions about people based only on automated processing.</p>

      <h2 id="share">6. Who can see your data</h2>
      <ul>
        <li><strong>People on your account</strong>, including a bookkeeper you add. Your business&rsquo;s owner can ask us to remove anyone, and we&rsquo;ll do it promptly.</li>
        <li><strong>Clerra staff</strong>, only to support you, to fix a problem, or to check documents when your business has turned on outsourced review. Each time staff open a business&rsquo;s pages, it&rsquo;s recorded.</li>
        <li><strong>Our service providers</strong>, under contract, only to run Clerra:</li>
      </ul>
      <ul className="site-legal-list">
        {SUBPROCESSORS.map((s) => (
          <li key={s.name}><strong>{s.name}</strong>: {s.what} ({s.where})</li>
        ))}
        {UPCOMING_SUBPROCESSORS.map((s) => (
          <li key={s.name}><strong>{s.name}</strong>: {s.what} ({s.where})</li>
        ))}
      </ul>
      <ul>
        <li><strong>Authorities</strong>, when the law requires it, such as a court order or a lawful request from the Barbados Revenue Authority, the Financial Intelligence Unit or the police. We share only what the request requires.</li>
        <li><strong>A new owner</strong> of Clerra, if the business is sold, under this statement.</li>
      </ul>

      <h2 id="transfers">7. Data stored outside Barbados</h2>
      <p>Our providers store and process data in the United States. The Act allows this where the data is protected to an adequate standard, with appropriate safeguards, or with your consent, or where it&rsquo;s needed to provide the service you asked for. We choose providers with strong security and data protection terms, and by using Clerra you agree to your data being processed in the United States for this purpose. Ask us if you&rsquo;d like more detail.</p>

      <h2 id="keep">8. How long we keep it</h2>
      <ul>
        <li><strong>Your documents and entries</strong>: while your account is open. Deleting a document takes it out of your statement and exports; the original stays in our records, unchanged, as part of the audit trail, until you ask us to erase it or your account closes.</li>
        <li><strong>After your account closes</strong>: we permanently delete your documents and entries within {LEGAL.closedAccountDays} days, unless you ask us to keep them longer or the law requires us to keep something. Download your exports first: you&rsquo;re responsible for keeping your business&rsquo;s records for as long as tax law requires, which in Barbados is several years.</li>
        <li><strong>Sign-up requests</strong> that don&rsquo;t become an account: up to {LEGAL.leadMonths} months.</li>
        <li><strong>Audit and security records</strong>: as long as needed to show what happened, and to meet legal duties.</li>
      </ul>

      <h2 id="security">9. How we protect it</h2>
      <ul>
        <li>Each business&rsquo;s data is kept separate, and only people on that account can see it.</li>
        <li>Connections are encrypted (HTTPS). Passwords are hashed, and sign-in locks after repeated wrong attempts.</li>
        <li>Staff access to a business is limited and recorded, and every change to an entry is logged with who made it.</li>
        <li>Keys and passwords for our systems are held in a secrets store, never in our code.</li>
      </ul>
      <p>If a breach puts personal data at risk, we&rsquo;ll tell the Data Protection Commissioner within 72 hours where the Act requires it, and tell affected customers without undue delay.</p>

      <h2 id="rights">10. Your rights</h2>
      <p>Under the Act you can ask us to:</p>
      <ul>
        <li>tell you what personal data we hold about you and give you a copy, in electronic form if you ask electronically;</li>
        <li>correct data that&rsquo;s wrong or incomplete;</li>
        <li>erase your data, or restrict how we use it;</li>
        <li>give you your data in a form you can take elsewhere;</li>
        <li>stop using it, including for marketing;</li>
        <li>not make decisions about you based only on automated processing.</li>
      </ul>
      <p>Where you gave consent, you can withdraw it at any time. Email {LEGAL.privacyEmail}. We&rsquo;ll confirm who you are, then reply within one month; for complex requests we may need up to two more months, and we&rsquo;ll tell you if so. If the data is in a business&rsquo;s documents, we&rsquo;ll pass your request to that business and help it respond. You can also complain to the Data Protection Commissioner of Barbados.</p>

      <h2 id="cookies">11. Cookies</h2>
      <p>Clerra uses one cookie, to keep you signed in for up to {LEGAL.sessionDays} days. It&rsquo;s needed for the app to work. There are no advertising, analytics or tracking cookies.</p>

      <h2 id="children">12. Children</h2>
      <p>Clerra is for businesses. It isn&rsquo;t meant for anyone under 18, and we don&rsquo;t knowingly collect children&rsquo;s data.</p>

      <h2 id="registration">13. Registration</h2>
      <p>Clerra will register with the Data Protection Commissioner as a data controller and data processor when the registration provisions of the Act (sections 50 to 52) come into force.</p>

      <h2 id="changes">14. Changes</h2>
      <p>We&rsquo;ll update this statement when how we handle data changes, and tell customers by email before a significant change takes effect.</p>

      <p className="site-legal-meta">Version {LEGAL.VERSION}. See also our <Link href="/terms">Terms</Link>.</p>
    </article>
  );
}
