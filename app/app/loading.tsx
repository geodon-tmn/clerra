/** Shown at once while the next page loads (NFR-01). */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="page-loading-bar" aria-hidden="true" />
      <span className="muted small">Loading…</span>
    </div>
  );
}
