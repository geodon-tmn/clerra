/**
 * Runs once when the server starts: begin reading any documents left waiting (NFR-07).
 * The worker lives in instrumentation-node.ts and is imported only on the Node.js server: this
 * exact `process.env.NEXT_RUNTIME === "nodejs"` check lets Next leave it out of the edge build.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
