import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import fs from "fs/promises";
import { existsSync, mkdirSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Configuration
const apiId = parseInt(process.env.TG_API_ID || "0", 10);
const apiHash = process.env.TG_API_HASH || "";
const stringSession = new StringSession(process.env.TG_STRING_SESSION || "");

let telegramClient = null;
let sharedClient = null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROCESSED_URLS_FILE = path.join(__dirname, "processed_urls.json");
const SCREENSHOTS_DIR = path.join(__dirname, "screenshots");
const LOGS_DIR = path.join(__dirname, "logs");

// Ensure directories exist on module load
for (const dir of [SCREENSHOTS_DIR, LOGS_DIR]) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

// ==================== Telegram Client ====================

export function setTelegramClient(client) {
  sharedClient = client;
}

async function initTelegramClient() {
  if (sharedClient && sharedClient.connected) return sharedClient;
  if (telegramClient && telegramClient.connected) return telegramClient;

  if (!apiId || !apiHash || !process.env.TG_STRING_SESSION) {
    throw new Error("Missing Telegram configuration in environment variables");
  }

  telegramClient = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });
  await telegramClient.connect();
  return telegramClient;
}

// ==================== URL Tracking ====================

async function loadProcessedUrls() {
  try {
    const data = await fs.readFile(PROCESSED_URLS_FILE, "utf8");
    return JSON.parse(data);
  } catch (error) {
    return [];
  }
}

async function saveProcessedUrls(urls) {
  try {
    await fs.writeFile(PROCESSED_URLS_FILE, JSON.stringify(urls, null, 2));
  } catch (error) {
    console.error("Failed to save processed URLs:", error);
  }
}

export async function isUrlProcessed(url) {
  const processedUrls = await loadProcessedUrls();
  return processedUrls.includes(url);
}

export async function markUrlAsProcessed(url) {
  const processedUrls = await loadProcessedUrls();
  if (!processedUrls.includes(url)) {
    processedUrls.push(url);
    await saveProcessedUrls(processedUrls);
    console.log(`✅ URL marked as processed: ${url.substring(0, 50)}...`);
  }
}

// ==================== Telegram Messaging ====================

export async function sendTelegramMessage(channelId, message) {
  try {
    const client = await initTelegramClient();
    await client.sendMessage(channelId, { message });
    console.log(`✅ Telegram message sent to ${channelId}`);
  } catch (error) {
    console.error(`❌ Failed to send Telegram message:`, error);
  }
}

export async function sendBetResult(
  channelId,
  ticketUrl,
  success,
  errorMessage,
) {
  const timestamp = new Date().toLocaleString("sk-SK");
  let message;

  if (success) {
    message =
      `🎯 **Bet Placed Successfully!**\n\n` +
      `📅 Time: ${timestamp}\n` +
      `🔗 Ticket: ${ticketUrl}\n` +
      `💰 Stake: ${process.env.BET_AMOUNT || "0.50"}€\n` +
      `✅ Status: Bet placed and confirmed`;
  } else {
    message =
      `❌ **Bet Failed!**\n\n` +
      `📅 Time: ${timestamp}\n` +
      `🔗 Ticket: ${ticketUrl}\n` +
      `💰 Stake: ${process.env.BET_AMOUNT || "0.50"}€\n` +
      `❌ Status: Failed after retry\n` +
      `⚠️ Error: ${errorMessage || "Unknown error"}`;
  }
  await sendTelegramMessage(channelId, message);
}

// ==================== Screenshots ====================

/**
 * Take a screenshot and save it with a timestamp.
 * Always saves to ./screenshots/ directory.
 */
export async function takeScreenshot(page, filename, description = "") {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const screenshotPath = path.join(
      SCREENSHOTS_DIR,
      `${filename}-${timestamp}.png`,
    );

    await page.screenshot({ path: screenshotPath, fullPage: true });

    console.log(
      `📸 Screenshot saved: ${screenshotPath}${
        description ? ` - ${description}` : ""
      }`,
    );
    return screenshotPath;
  } catch (error) {
    console.error(`❌ Failed to take screenshot: ${error.message}`);
    return null;
  }
}

/**
 * Take a debug screenshot with page info for error investigation.
 */
export async function takeDebugScreenshot(page, context, error = null) {
  if (!page || page.isClosed()) {
    console.warn(
      `⚠️ Cannot take debug screenshot (${context}): page is closed/null`,
    );
    return null;
  }

  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const screenshotPath = path.join(
      SCREENSHOTS_DIR,
      `debug-${context}-${timestamp}.png`,
    );

    await page.screenshot({ path: screenshotPath, fullPage: true });

    // Log page state for debugging
    let pageTitle = "unknown";
    let pageUrl = "unknown";
    try {
      pageTitle = await page.title();
      pageUrl = page.url();
    } catch {
      // Page might be in a bad state
    }

    console.log(`📸 Debug screenshot: ${screenshotPath}`);
    console.log(`   📄 Page title: ${pageTitle}`);
    console.log(`   🔗 URL: ${pageUrl}`);
    if (error) {
      console.log(`   ❌ Error: ${error.message}`);
    }

    return screenshotPath;
  } catch (screenshotError) {
    console.error(
      `❌ Failed to take debug screenshot: ${screenshotError.message}`,
    );
    return null;
  }
}
