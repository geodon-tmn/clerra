"use client";

import { useState, useTransition } from "react";
import { emailSetupCode, makeSetupCode } from "@/app/admin/businesses/actions";

/**
 * Make a one-time setup code for a person and show it once, to pass on by WhatsApp or phone.
 * With a password already set this is a reset, so it asks first.
 */
export function SetupCodeButton({ clientId, personId, name, email, hasPassword, canEmail = false }: { clientId: string; personId: string; name: string; email: string; hasPassword: boolean; canEmail?: boolean }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sent, setSent] = useState<"no" | "sending" | "yes">("no");
  const [pending, start] = useTransition();
  const make = () =>
    start(async () => {
      setError(null);
      const r = await makeSetupCode(clientId, personId);
      if ("error" in r) setError(r.error);
      else { setCode(r.code); setConfirming(false); setSent("no"); setCopied(false); }
    });
  const message = code ? `Hi ${name.split(" ")[0]}, your Clerra setup code is ${code}. Sign in with ${email} and this code as the password, then choose your own password. The code works for 14 days.` : "";

  if (code) {
    return (
      <div className="setup-code" role="status">
        <span className="muted small">Setup code for {name}. It&rsquo;s shown only now.</span>
        <strong className="code">{code}</strong>
        <div className="editor-actions">
          <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(message).then(() => setCopied(true)).catch(() => {})}>{copied ? "Copied" : "Copy message"}</button>
          {canEmail && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={sent !== "no"}
              onClick={() =>
                start(async () => {
                  setSent("sending"); setError(null);
                  const r = await emailSetupCode(clientId, personId, code);
                  if ("error" in r) { setError(r.error); setSent("no"); } else setSent("yes");
                })
              }
            >
              {sent === "yes" ? `Emailed to ${email}` : sent === "sending" ? "Sending…" : `Email it to ${email}`}
            </button>
          )}
          <button type="button" className="btn btn-quiet" onClick={() => setCode(null)}>Done</button>
        </div>
        {error && <span className="field-hint">{error}</span>}
      </div>
    );
  }
  if (confirming) {
    return (
      <div className="setup-code">
        <span className="small">Reset {name}&rsquo;s password? Their current password stops working and they&rsquo;re signed out.</span>
        <div className="editor-actions">
          <button type="button" className="btn btn-danger" disabled={pending} onClick={make}>{pending ? "Resetting…" : "Reset password"}</button>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      </div>
    );
  }
  return (
    <>
      <button type="button" className="btn btn-quiet" disabled={pending} onClick={() => (hasPassword ? setConfirming(true) : make())}>
        {hasPassword ? "Reset password" : pending ? "Making…" : "Setup code"}
      </button>
      {error && <span className="field-hint">{error}</span>}
    </>
  );
}
