"use client";

import { useActionState } from "react";
import { requestSignup, type SignupState } from "@/app/(site)/actions";

type Opt = readonly (readonly [string, string])[];

export function SignupForm({ books, volumes }: { books: Opt; volumes: Opt }) {
  const [state, action, pending] = useActionState<SignupState, FormData>(requestSignup, { ok: false, errors: {}, values: {} });
  if (state.ok) {
    return (
      <div className="site-thanks" role="status">
        <h3>Thanks. We&rsquo;ve got your request.</h3>
        <p>We&rsquo;ll be in touch to set up your account and walk you through sending your first receipts.</p>
      </div>
    );
  }
  const v = state.values;
  const err = (k: string) =>
    state.errors[k] ? <span className="site-field-error" id={`${k}-err`}>{state.errors[k]}</span> : null;
  // data-lpignore / data-1p-ignore stop password managers adding their icons inside the
  // fields; LastPass's injected element otherwise trips React's hydration check.
  const a = (k: string) => ({
    "data-lpignore": "true",
    "data-1p-ignore": "true",
    ...(state.errors[k] ? { "aria-invalid": true, "aria-describedby": `${k}-err` } : {}),
  });
  return (
    <form action={action} className="site-form" noValidate>
      <label>Business name<input name="businessName" autoComplete="organization" required defaultValue={v.businessName} {...a("businessName")} />{err("businessName")}</label>
      <label>Your name<input name="contactName" autoComplete="name" required defaultValue={v.contactName} {...a("contactName")} />{err("contactName")}</label>
      <label>Work email<input name="email" type="email" autoComplete="email" inputMode="email" placeholder="you@yourbusiness.com" required defaultValue={v.email} {...a("email")} />{err("email")}</label>
      <label><span className="site-label-row">WhatsApp number <span className="site-optional">(optional)</span></span><input name="whatsappNumber" type="tel" autoComplete="tel" inputMode="tel" placeholder="+1 246 555 0123" defaultValue={v.whatsappNumber} {...a("whatsappNumber")} />{err("whatsappNumber")}</label>
      <label>Books you use
        <select name="booksUsed" required defaultValue={v.booksUsed ?? ""} {...a("booksUsed")}>
          <option value="" disabled>Choose one</option>
          {books.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>{err("booksUsed")}
      </label>
      <label>Receipts and bills a month
        <select name="receiptsPerMonth" required defaultValue={v.receiptsPerMonth ?? ""} {...a("receiptsPerMonth")}>
          <option value="" disabled>Roughly how many?</option>
          {volumes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>{err("receiptsPerMonth")}
      </label>
      <label className="site-hp" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore="true" /></label>
      <label className="site-consent">
        <input type="checkbox" name="acceptTerms" required defaultChecked={v.acceptTerms === "on"} {...a("acceptTerms")} />
        <span>I&rsquo;ve read and accept the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy statement</a>, including data being stored in the United States.</span>
      </label>
      {err("acceptTerms")}
      <button type="submit" className="site-btn" disabled={pending}>{pending ? "Sending…" : "Start free →"}</button>
    </form>
  );
}
