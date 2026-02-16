import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LOGS_DIR = path.join(__dirname, "logs");

// Ensure logs directory exists
if (!fs.existsSync(LOGS_DIR)) {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

/**
 * Get a date-based log file path (one file per day).
 */
function getLogFilePath() {
  const date = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
  return path.join(LOGS_DIR, `bot-${date}.log`);
}

/**
 * Format a log line with timestamp and level.
 */
function formatLogLine(level, args) {
  const timestamp = new Date().toISOString();
  const message = args
    .map((arg) => {
      if (arg instanceof Error) {
        return `${arg.message}\n${arg.stack}`;
      }
      if (typeof arg === "object") {
        try {
          return JSON.stringify(arg, null, 2);
        } catch {
          return String(arg);
        }
      }
      return String(arg);
    })
    .join(" ");
  return `[${timestamp}] [${level}] ${message}`;
}

/**
 * Append a line to the current day's log file.
 */
function writeToFile(line) {
  try {
    fs.appendFileSync(getLogFilePath(), line + "\n", "utf8");
  } catch (err) {
    // Last resort: write to stderr if file write fails
    process.stderr.write(`[LOG FILE WRITE ERROR] ${err.message}\n`);
  }
}

// Save original console methods
const originalConsoleLog = console.log.bind(console);
const originalConsoleError = console.error.bind(console);
const originalConsoleWarn = console.warn.bind(console);
const originalConsoleInfo = console.info.bind(console);

/**
 * Initialize the logger by overriding console methods.
 * Every console.log/error/warn/info will also write to ./logs/bot-YYYY-MM-DD.log
 */
export function initLogger() {
  console.log = (...args) => {
    const line = formatLogLine("INFO", args);
    writeToFile(line);
    originalConsoleLog(...args);
  };

  console.error = (...args) => {
    const line = formatLogLine("ERROR", args);
    writeToFile(line);
    originalConsoleError(...args);
  };

  console.warn = (...args) => {
    const line = formatLogLine("WARN", args);
    writeToFile(line);
    originalConsoleWarn(...args);
  };

  console.info = (...args) => {
    const line = formatLogLine("INFO", args);
    writeToFile(line);
    originalConsoleInfo(...args);
  };

  console.log("📝 Logger initialized. Writing to:", getLogFilePath());
}

/**
 * Write a crash report to a separate file for critical failures.
 */
export function writeCrashReport(error, context = "unknown") {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const crashFile = path.join(LOGS_DIR, `crash-${context}-${timestamp}.log`);

  const report = [
    `========== CRASH REPORT ==========`,
    `Timestamp: ${new Date().toISOString()}`,
    `Context: ${context}`,
    `Error: ${error.message}`,
    `Stack: ${error.stack}`,
    `Process Uptime: ${process.uptime().toFixed(1)}s`,
    `Memory: ${JSON.stringify(process.memoryUsage())}`,
    `==================================`,
  ].join("\n");

  try {
    fs.writeFileSync(crashFile, report, "utf8");
    originalConsoleError(`💀 Crash report written to: ${crashFile}`);
  } catch (err) {
    originalConsoleError(`Failed to write crash report: ${err.message}`);
  }

  // Also append to main log
  writeToFile(formatLogLine("FATAL", [report]));
}

export default { initLogger, writeCrashReport };
