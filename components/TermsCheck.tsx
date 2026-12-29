/**
 * The required "I've read and accept" tick for the Terms and Privacy statement (WEB-05), with
 * the points people most need to know before agreeing. Links open in a new tab so the form stays.
 */
export function TermsCheck() {
  return (
    <div className="terms-check">
      <p className="terms-check-title">Before you continue</p>
      <ul className="terms-check-points">
        <li>Clerra uses AI to read your documents. It flags what it isn&rsquo;t sure of; check entries before you import them.</li>
        <li>Your documents are never used to train AI, and what Clerra learns stays in your account.</li>
        <li>Your data is stored with our providers in the United States.</li>
        <li>You can ask for a copy of your data, or for it to be erased, at any time.</li>
      </ul>
      <label className="terms-check-box">
        <input type="checkbox" name="acceptTerms" required />
        <span>
          I&rsquo;ve read and accept the{" "}
          <a href="/terms" target="_blank" rel="noopener">Terms</a> and{" "}
          <a href="/privacy" target="_blank" rel="noopener">Privacy statement</a>.
        </span>
      </label>
    </div>
  );
}
