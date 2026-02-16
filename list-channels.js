import "dotenv/config";
import { TelegramClient, utils as tgUtils } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import input from "input";

// --- Configuration ---
const apiId = parseInt(process.env.TG_API_ID || "0", 10);
const apiHash = process.env.TG_API_HASH;
const stringSession = new StringSession(
  process.env.TG_STRING_SESSION ? process.env.TG_STRING_SESSION.trim() : "",
);

// ---------------------

(async () => {
  console.log("🚀 Starting Channel & User Mapper...");

  if (!apiId || !apiHash) {
    console.error("\n❌ MIssing TG_API_ID or TG_API_HASH in .env.");
    console.error("Please fill them in .env and try again.");
    process.exit(1);
  }

  // Debug check
  console.log(
    `Debug: Loaded Session Length: ${
      process.env.TG_STRING_SESSION ? process.env.TG_STRING_SESSION.length : 0
    }`,
  );

  if (
    !process.env.TG_STRING_SESSION ||
    process.env.TG_STRING_SESSION.trim() === ""
  ) {
    console.error(
      "\n❌ Missing TG_STRING_SESSION in .env (it is empty or undefined).",
    );
    console.error(
      "Please run 'npm run auth:tg' first to generate your session.",
    );
    process.exit(1);
  }

  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });

  try {
    await client.connect();
  } catch (e) {
    console.error("\n❌ Failed to connect:", e.message);
    process.exit(1);
  }

  console.log("✅ Authenticated. Fetching dialogs...");

  const dialogs = await client.getDialogs({ limit: 100 });
  const me = await client.getMe();

  console.log(`\n👤 Connected as: ${me.firstName} (ID: ${me.id})`);
  console.log(`- ALLOWED_USER_ID=${me.id}\n`);

  console.log("=".repeat(60));
  console.log("📋 AVAILABLE CHANNELS & CHATS (Copy ID to .env)");
  console.log("=".repeat(60));

  const channels = [];
  const users = [
    {
      name: "Saved Messages / Me",
      id: me.id.toString(),
      username: me.username ? `@${me.username}` : "N/A",
    },
  ];

  dialogs.forEach((d) => {
    const entity = d.entity;
    const type = entity.className || "Unknown";
    const title = entity.title || entity.username || `User ${entity.id}`;
    const id = tgUtils.getPeerId(entity).toString();
    const username = entity.username ? `@${entity.username}` : "N/A";

    if (type === "Channel" || type === "Chat") {
      channels.push({ title, id, username });
    } else if (type === "User" && id !== me.id.toString()) {
      users.push({
        name:
          `${entity.firstName || ""} ${entity.lastName || ""}`.trim() || title,
        id,
        username,
      });
    }
  });

  console.log("\n📢 CHANNELS (Use these IDs in CHANNELS=...)");
  console.log("-".repeat(60));
  channels.forEach((c) => {
    console.log(`[ID: ${c.id.padEnd(15)}] ${c.title} (${c.username})`);
  });

  console.log(
    "\n👤 USERS / BOTS (Use these IDs for ALLOWED_USER_ID or direct messages)",
  );
  console.log("-".repeat(60));
  users.forEach((u) => {
    console.log(`[ID: ${u.id.padEnd(15)}] ${u.name} (${u.username})`);
  });

  console.log("\n" + "=".repeat(60));
  console.log("👉 HOW TO USE:");
  console.log("1. Copy the ID of the channel you want to listen to.");
  console.log("2. Paste it into .env: CHANNELS=123456789,987654321");
  console.log(
    "3. For notification channel, use NOTIFICATION_CHANNEL_ID=123456789",
  );
  console.log("=".repeat(60) + "\n");

  // --- Channel Members Listing ---
  console.log("\n" + "=".repeat(60));
  const shouldListMembers = await input.confirm(
    "Do you want to see members of a specific channel?",
  );

  if (shouldListMembers) {
    const channelIdInput = await input.text("Enter the Channel ID from above:");

    // Find the channel from dialogs first to get access hash context if possible,
    // or just try to use the ID directly
    let targetPeer = null;
    const foundDialog = dialogs.find((d) => {
      const id = tgUtils.getPeerId(d.entity).toString();
      return (
        id === channelIdInput ||
        id === `-100${channelIdInput}` ||
        id === `-${channelIdInput}`
      );
    });

    if (foundDialog) {
      targetPeer = foundDialog.entity;
    } else {
      // Try as direct ID
      try {
        targetPeer = await client.getEntity(channelIdInput);
      } catch (e) {
        console.error(
          `❌ Could not find channel with ID ${channelIdInput}: ${e.message}`,
        );
        await client.disconnect();
        process.exit(1);
      }
    }

    console.log(
      `\n⏳ Fetching members for ${targetPeer.title || channelIdInput}...`,
    );

    try {
      const participants = await client.getParticipants(targetPeer, {
        limit: 500,
      }); // Limit to 500 to avoid bans/timeouts

      console.log(`\n👥 MEMBERS of ${targetPeer.title || "Channel"}:`);
      console.log("-".repeat(60));

      participants.forEach((p) => {
        const name =
          `${p.firstName || ""} ${p.lastName || ""}`.trim() ||
          "Deleted Account";
        const username = p.username ? `@${p.username}` : "N/A";
        const id = p.id.toString();
        console.log(`[ID: ${id.padEnd(15)}] ${name} (${username})`);
      });
    } catch (e) {
      console.error(`❌ Failed to fetch members: ${e.message}`);
      console.error(
        "Note: You need to be an admin or the channel must allow member listing.",
      );
    }
  }

  await client.disconnect();
})();
