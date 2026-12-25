import { readConfig } from "./config.ts";
import { log, reasonOf } from "./log.ts";
import { startService } from "./service.ts";

try {
  const { stop } = await startService(readConfig(process.env), log);
  // The work under way is finished first. What is left stays in the database for the next start.
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => void stop().then(() => process.exit(0)));
  }
} catch (error) {
  process.stderr.write(`bowrn did not start. ${reasonOf(error)}\n`);
  process.exit(1);
}
