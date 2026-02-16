import { chromium } from "playwright-extra";
import stealthPlugin from "puppeteer-extra-plugin-stealth";

chromium.use(stealthPlugin());

(async () => {
  // Relative path for persistent user data
  const userDataDir = "./user_data";
  console.log(`Launching browser with user data dir: ${userDataDir}`);

  // Launch persistent context
  // headless: false so the user can interactively log in.
  const browserContext = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1280, height: 720 },
    args: ["--disable-blink-features=AutomationControlled"],
  });

  const page = browserContext.pages()[0] || (await browserContext.newPage());

  console.log("Navigating to Tipsport...");
  await page.goto("https://www.tipsport.sk/", {
    waitUntil: "domcontentloaded",
  });

  console.log("\n--- ACTION REQUIRED ---");
  console.log("1. Please log in manually in the opened browser window.");
  console.log("2. Complete any 2FA or Captcha challenges.");
  console.log(
    "3. confirm you are fully logged in (access your account balance).",
  );
  console.log(
    "4. Close the browser window to save the session and exit this script.",
  );
  console.log("-----------------------\n");

  browserContext.on("close", () => {
    console.log("Browser closed. Session data should be saved in ./user_data");
    process.exit(0);
  });

  // Keep script running until user closes browser
  await new Promise(() => {});
})();
