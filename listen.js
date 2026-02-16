import "dotenv/config";
import { TelegramClient, utils as tgUtils } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import { NewMessage } from "telegram/events/index.js";
import copyTicket from "./copyTicket.js";
import {
  isUrlProcessed,
  markUrlAsProcessed,
  setTelegramClient,
  sendTelegramMessage,
} from "./utils.js";

const apiId = parseInt(process.env.TG_API_ID, 10);
const apiHash = process.env.TG_API_HASH;
const stringSession = new StringSession(process.env.TG_STRING_SESSION);

const channelInputs = (process.env.CHANNELS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

let isProcessing = false;
let processingQueue = [];

// ==================== Sender Name Cache (Fix #10) ====================

/** @type {Map<string, string>} */
const senderNameCache = new Map();

function truncateMessage(text = "") {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 180 ? t.slice(0, 177) + "…" : t;
}

function extractTipsportUrl(message) {
  const tipsportRegex = /https:\/\/www\.tipsport\.sk\/tiket[^\s]*/g;
  const matches = message.match(tipsportRegex);
  return matches && matches.length > 0 ? matches.map((m) => m.trim()) : null;
}

async function resolveChannelIds(client, inputs) {
  const ids = new Set();
  for (const input of inputs) {
    try {
      const entity = await client.getEntity(input);
      const peerId = tgUtils.getPeerId(entity).toString();
      ids.add(peerId);
      console.log(
        `🔗 Listening to: ${
          entity.title || entity.username || entity.id?.toString()
        }`,
      );
    } catch (err) {
      console.error(`⚠️ Could not resolve channel: ${input} - ${err.message}`);
    }
  }
  return ids;
}

async function getSenderName(client, senderId) {
  if (!senderId) return "Unknown";

  const cacheKey = senderId.toString();
  if (senderNameCache.has(cacheKey)) {
    return senderNameCache.get(cacheKey);
  }

  try {
    const sender = await client.getEntity(senderId);
    const name =
      `${sender.firstName || ""} ${sender.lastName || ""}`.trim() || "Unknown";
    senderNameCache.set(cacheKey, name);
    return name;
  } catch {
    return "Unknown";
  }
}

// ==================== Queue Processing ====================

async function processQueue(browserContext) {
  if (isProcessing || processingQueue.length === 0) return;
  isProcessing = true;

  while (processingQueue.length > 0) {
    const { tipsportUrl, senderName } = processingQueue.shift();

    try {
      console.log(
        `🔄 Processing URL from ${senderName}: ${tipsportUrl.substring(
          0,
          60,
        )}...`,
      );

      if (await isUrlProcessed(tipsportUrl)) {
        console.log(`⏭️ URL already processed, skipping.`);
        continue;
      }

      await copyTicket(browserContext, tipsportUrl);
      console.log("✅ Ticket processed successfully");
      await markUrlAsProcessed(tipsportUrl);
    } catch (error) {
      console.error(`❌ Failed to process ticket: ${error.message}`);

      // Notify via Telegram about the failure
      const channelId = process.env.NOTIFICATION_CHANNEL_ID;
      if (channelId) {
        try {
          await sendTelegramMessage(
            channelId,
            `⚠️ Queue processing error:\nURL: ${tipsportUrl}\nError: ${error.message}`,
          );
        } catch {
          // Don't crash the queue if notification fails
        }
      }

      // Mark as processed to avoid infinite retries
      await markUrlAsProcessed(tipsportUrl);
    }
  }

  isProcessing = false;
  console.log("✅ Queue empty, waiting for new messages...");
}

// ==================== Main Listener ====================

async function startListening(browserContext) {
  if (!apiId || !apiHash || !process.env.TG_STRING_SESSION) {
    throw new Error(
      "Missing TG_API_ID / TG_API_HASH / TG_STRING_SESSION in .env",
    );
  }

  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.connect();
  if (!client.connected) throw new Error("Failed to connect (bad session?)");
  console.log("✅ Connected to Telegram");

  setTelegramClient(client);

  // ==================== Reconnect Handler (Fix #7) ====================
  let reconnectAttempts = 0;
  const MAX_RECONNECT_ATTEMPTS = 10;

  client.addEventHandler(async (update) => {
    // GramJS fires a disconnect update when connection drops
    if (update.className === "UpdateConnectionState") {
      if (update.state === -1) {
        // Disconnected
        console.warn("⚠️ Telegram connection lost! Attempting reconnect...");
        reconnectAttempts++;

        if (reconnectAttempts > MAX_RECONNECT_ATTEMPTS) {
          console.error(
            `❌ Max reconnect attempts (${MAX_RECONNECT_ATTEMPTS}) reached. Giving up.`,
          );
          return;
        }

        try {
          await new Promise((r) => setTimeout(r, 3000 * reconnectAttempts)); // Exponential backoff
          await client.connect();
          if (client.connected) {
            console.log("✅ Reconnected to Telegram successfully!");
            reconnectAttempts = 0;
          }
        } catch (err) {
          console.error(
            `❌ Reconnect attempt ${reconnectAttempts} failed:`,
            err.message,
          );
        }
      } else if (update.state === 1) {
        // Connected
        if (reconnectAttempts > 0) {
          console.log("✅ Telegram connection restored!");
          reconnectAttempts = 0;
        }
      }
    }
  });

  const allowedChannelIds = await resolveChannelIds(client, channelInputs);
  if (allowedChannelIds.size > 0) {
    console.log(
      `✅ Channel filter active (${allowedChannelIds.size} channels)`,
    );
  } else if (channelInputs.length > 0) {
    console.warn("⚠️ No channels resolved - will listen to ALL messages");
  }

  client.addEventHandler(async (event) => {
    try {
      const msg = event.message;
      if (!msg?.message || typeof msg.message !== "string") return;

      const peerId = msg.peerId
        ? tgUtils.getPeerId(msg.peerId).toString()
        : null;
      if (
        allowedChannelIds.size > 0 &&
        (!peerId || !allowedChannelIds.has(peerId))
      )
        return;

      const senderName = await getSenderName(client, msg.senderId);
      console.log(`👤 ${senderName}: ${truncateMessage(msg.message)}`);

      // Repost to dedicated channel (if configured)
      const repostChannelId = process.env.REPOST_CHANNEL_ID;
      if (repostChannelId && peerId) {
        try {
          await client.forwardMessages(repostChannelId, {
            messages: [msg.id],
            fromPeer: peerId,
          });
        } catch (err) {
          console.warn(`⚠️ Failed to repost message: ${err.message}`);
        }
      }

      const tipsportUrls = extractTipsportUrl(msg.message);
      if (tipsportUrls && tipsportUrls.length > 0) {
        console.log(
          `🎯 Found ${tipsportUrls.length} URL(s): ${tipsportUrls.join(", ")}`,
        );

        for (const url of tipsportUrls) {
          processingQueue.push({
            tipsportUrl: url,
            senderName,
            senderId: msg.senderId,
          });
        }

        console.log(`📋 Queue length: ${processingQueue.length}`);
        if (!isProcessing) processQueue(browserContext);
      }
    } catch (e) {
      console.error("💥 Critical error in message handler:", e);
    }
  }, new NewMessage({}));

  console.log("👂 Listening for tipsport.sk messages... (Ctrl+C to stop)");

  // Keep alive — graceful shutdown is handled by index.js
  await new Promise(() => {});
}

export default startListening;
