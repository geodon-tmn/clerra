import { startWorker } from "./lib/jobs";

if (!process.env.VITEST) startWorker();
