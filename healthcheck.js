// Healthcheck: verify bot is alive by checking heartbeat file freshness.
// If heartbeat is older than 90 seconds, something is wrong.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HEARTBEAT_FILE = path.join(__dirname, "logs", ".heartbeat");
const MAX_AGE_MS = 90_000; // 90 seconds

try {
  if (!fs.existsSync(HEARTBEAT_FILE)) {
    console.error("No heartbeat file found — bot may not be running");
    process.exit(1);
  }

  const lastBeat = parseInt(fs.readFileSync(HEARTBEAT_FILE, "utf8").trim(), 10);
  const age = Date.now() - lastBeat;

  if (age > MAX_AGE_MS) {
    console.error(`Heartbeat stale: ${Math.round(age / 1000)}s old`);
    process.exit(1);
  }

  console.log("ok");
  process.exit(0);
} catch (err) {
  console.error(`Healthcheck error: ${err.message}`);
  process.exit(1);
}
