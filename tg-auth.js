import "dotenv/config";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import input from "input";

const apiId = parseInt(process.env.TG_API_ID, 10);
const apiHash = process.env.TG_API_HASH;
const stringSession = new StringSession(""); // Empty session to start fresh

(async () => {
  console.log("Connecting to Telegram...");
  const client = new TelegramClient(stringSession, apiId, apiHash, {
    connectionRetries: 5,
  });

  await client.start({
    phoneNumber: async () =>
      await input.text("Phone number (with country code): "),
    password: async () => await input.text("2FA password (if set): "),
    phoneCode: async () => await input.text("Login code you received: "),
    onError: (err) => console.error(err),
  });

  console.log("\n✅ Logged in successfully!");
  console.log("\n--- SAVE THIS TO YOUR .env AS TG_STRING_SESSION ---\n");
  console.log(client.session.save());
  console.log("\n---------------------------------------------------\n");

  await client.disconnect();
  process.exit(0);
})().catch((e) => {
  console.error("Authentication failed:", e);
  process.exit(1);
});
