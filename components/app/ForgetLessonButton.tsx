"use client";

import { useState, useTransition } from "react";
import { forgetLesson } from "@/app/app/settings/learned/actions";

/** Remove one lesson: Clerra stops applying it to new bills (EXT-09). */
export function ForgetLessonButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="learned-forget">
      <button
        type="button"
        className="btn btn-sm"
        disabled={pending}
        aria-label={`Remove: ${label}`}
        onClick={() =>
          start(async () => {
            const r = await forgetLesson(id);
            setError(r.ok ? null : (r.error ?? "Couldn't remove it. Try again."));
          })
        }
      >
        {pending ? "Removing…" : "Remove"}
      </button>
      {error && <span className="small" style={{ color: "var(--error)" }} role="alert">{error}</span>}
    </span>
  );
}
