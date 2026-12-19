/** Runs once when the server starts: begin reading any documents left waiting (NFR-07). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.VITEST) return;
  const { startWorker } = await import("./lib/jobs");
  startWorker();
}
