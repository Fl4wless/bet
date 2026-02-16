import "dotenv/config";
import { chromium } from "playwright-extra";
import stealthPlugin from "puppeteer-extra-plugin-stealth";
import startListening from "./listen.js";
import { initLogger, writeCrashReport } from "./logger.js";

// Initialize logger FIRST — all console.* calls after this are logged to file
initLogger();

chromium.use(stealthPlugin());

const HEADLESS_MODE = process.env.HEADLESS_MODE === "true";

let browserContext = null;

// ==================== Global Crash Handlers ====================

process.on("uncaughtException", (error) => {
  console.error("💀 UNCAUGHT EXCEPTION:", error);
  writeCrashReport(error, "uncaughtException");
  gracefulShutdown(1);
});

process.on("unhandledRejection", (reason) => {
  const error = reason instanceof Error ? reason : new Error(String(reason));
  console.error("💀 UNHANDLED REJECTION:", error);
  writeCrashReport(error, "unhandledRejection");
  gracefulShutdown(1);
});

process.on("SIGINT", () => gracefulShutdown(0, "SIGINT"));
process.on("SIGTERM", () => gracefulShutdown(0, "SIGTERM"));

async function gracefulShutdown(exitCode = 0, signal = "unknown") {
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
    browserContext.on("close", () => {
      console.error("💀 Browser context was closed unexpectedly!");
      writeCrashReport(
        new Error("Browser context closed unexpectedly"),
        "browserContextClose",
      );
    });

    await startListening(browserContext);
  } catch (e) {
    console.error("💀 Fatal error during startup:", e);
    writeCrashReport(e, "startup");
    await gracefulShutdown(1, "startup-error");
  }
}

main();
