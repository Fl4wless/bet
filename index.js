import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { chromium } from "playwright-extra";
import stealthPlugin from "puppeteer-extra-plugin-stealth";
import startListening from "./listen.js";
import { initLogger, writeCrashReport } from "./logger.js";
import { cleanupOldScreenshots, sendTelegramMessage } from "./utils.js";

// Initialize logger FIRST — all console.* calls after this are logged to file
initLogger();

chromium.use(stealthPlugin());

const HEADLESS_MODE = process.env.HEADLESS_MODE === "true";
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const HEARTBEAT_FILE = path.join(__dirname, "logs", ".heartbeat");

let browserContext = null;
let isShuttingDown = false;
let heartbeatInterval = null;

// ==================== Heartbeat ====================

function writeHeartbeat() {
  try {
    fs.writeFileSync(HEARTBEAT_FILE, Date.now().toString(), "utf8");
  } catch {
    // Silently fail — if we can't write, healthcheck will catch it
  }
}

function startHeartbeat() {
  writeHeartbeat();
  heartbeatInterval = setInterval(writeHeartbeat, 30_000); // Every 30s
}

function stopHeartbeat() {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
}

// ==================== Telegram Notifications ====================

async function notifyStartup() {
  const channelId = process.env.NOTIFICATION_CHANNEL_ID;
  if (!channelId) return;

  const msg =
    `🟢 **Bot Started**\n` +
    `📅 ${new Date().toLocaleString("sk-SK")}\n` +
    `🔧 Node.js ${process.version}\n` +
    `👁️ Headless: ${HEADLESS_MODE}`;

  try {
    await sendTelegramMessage(channelId, msg);
  } catch {
    console.warn("⚠️ Could not send startup notification");
  }
}

async function notifyCrash(error, context) {
  const channelId = process.env.NOTIFICATION_CHANNEL_ID;
  if (!channelId) return;

  const msg =
    `🔴 **Bot Crashed!**\n` +
    `📅 ${new Date().toLocaleString("sk-SK")}\n` +
    `⚠️ Context: ${context}\n` +
    `❌ Error: ${error.message}\n` +
    `⏱️ Uptime: ${Math.round(process.uptime())}s`;

  try {
    await sendTelegramMessage(channelId, msg);
  } catch {
    // Last resort — if Telegram itself is down, at least we have logs
    console.error("⚠️ Could not send crash notification to Telegram");
  }
}

// ==================== Global Crash Handlers ====================

process.on("uncaughtException", async (error) => {
  console.error("💀 UNCAUGHT EXCEPTION:", error);
  writeCrashReport(error, "uncaughtException");
  await notifyCrash(error, "uncaughtException");
  await gracefulShutdown(1);
});

process.on("unhandledRejection", async (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  console.error("💀 UNHANDLED REJECTION:", error);
  writeCrashReport(error, "unhandledRejection");
  await notifyCrash(error, "unhandledRejection");
  await gracefulShutdown(1);
});

process.on("SIGINT", () => gracefulShutdown(0, "SIGINT"));
process.on("SIGTERM", () => gracefulShutdown(0, "SIGTERM"));

async function gracefulShutdown(exitCode = 0, signal = "unknown") {
  if (isShuttingDown) return;
  isShuttingDown = true;
  stopHeartbeat();
  console.log(`\n🛑 Shutting down (signal: ${signal}, code: ${exitCode})...`);
  try {
    if (browserContext) {
      await browserContext.close();
      console.log("✅ Browser context closed.");
    }
  } catch (e) {
    console.error("❌ Error closing browser context:", e.message);
  }
  process.exit(exitCode);
}

// ==================== Main ====================

async function main() {
  console.log(`🚀 Starting Tipsport Bot (Headless: ${HEADLESS_MODE})`);
  console.log(`📅 Started at: ${new Date().toISOString()}`);
  console.log(`🔧 Node.js ${process.version}`);

  // Cleanup old screenshots (>7 days)
  cleanupOldScreenshots();

  // Start heartbeat for Docker healthcheck
  startHeartbeat();

  const userDataDir = "./user_data";

  try {
    browserContext = await chromium.launchPersistentContext(userDataDir, {
      headless: HEADLESS_MODE,
      viewport: { width: 1920, height: 1080 },
      args: [
        "--disable-blink-features=AutomationControlled",
        "--disable-web-security",
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage",
      ],
    });

    console.log("✅ Browser Context Launched");

    // Monitor browser context disconnects / crashes
    browserContext.on("close", async () => {
      console.error("💀 Browser context was closed unexpectedly!");
      const err = new Error("Browser context closed unexpectedly");
      writeCrashReport(err, "browserContextClose");
      await notifyCrash(err, "browserContextClose");
    });

    // Send startup notification AFTER everything is ready
    await notifyStartup();

    await startListening(browserContext);
  } catch (e) {
    console.error("💀 Fatal error during startup:", e);
    writeCrashReport(e, "startup");
    await notifyCrash(e, "startup");
    await gracefulShutdown(1, "startup-error");
  }
}

main();
