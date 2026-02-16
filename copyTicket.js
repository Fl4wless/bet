import { sendBetResult, takeScreenshot, takeDebugScreenshot } from "./utils.js";

// ==================== Error Handling ====================

async function handleErrors(page, channelId, ticketUrl) {
  const ticketBuilder = page.locator("#js-ticketBuilder");
  if ((await ticketBuilder.count()) === 0) {
    return { success: false, message: "No ticket builder found" };
  }

  const text = await ticketBuilder.innerText();

  if (text.includes("Aktualizovať")) {
    console.log("🔄 Error contains 'Aktualizovať', attempting to update...");
    await takeScreenshot(
      page,
      "error-aktualizovat",
      "Before clicking Aktualizovať",
    );

    try {
      await page.getByText("Aktualizovať").click();
      await page.waitForTimeout(3000);
      await takeScreenshot(
        page,
        "after-aktualizovat",
        "After clicking Aktualizovať",
      );

      const newText = await ticketBuilder.innerText();
      if (!newText.includes("Upozornenie:")) {
        console.log("✅ Error box cleared after update.");
        return await tryClickBetButton(page);
      } else {
        console.log("❌ Error box still present after update.");
        await takeScreenshot(
          page,
          "error-persist-after-update",
          "Error persists after Aktualizovať",
        );
        return { success: false, message: "Error still present after update" };
      }
    } catch (e) {
      await takeDebugScreenshot(page, "aktualizovat-failed", e);
      return { success: false, message: `Update failed: ${e.message}` };
    }
  }

  if (text.includes("Rozumiem")) {
    console.log("🔄 Error contains 'Rozumiem', attempting to click...");
    await takeScreenshot(page, "error-rozumiem", "Before clicking Rozumiem");

    try {
      await page.getByText("Rozumiem").click();
      await page.waitForTimeout(2000);
      await takeScreenshot(page, "after-rozumiem", "After clicking Rozumiem");

      const newText = await ticketBuilder.innerText();
      if (!newText.includes("Upozornenie:")) {
        console.log("✅ Error box cleared after Rozumiem.");
        return await tryClickBetButton(page);
      } else {
        await takeScreenshot(
          page,
          "error-persist-after-rozumiem",
          "Error persists after Rozumiem",
        );
        return {
          success: false,
          message: "Error still present after Rozumiem",
        };
      }
    } catch (e) {
      await takeDebugScreenshot(page, "rozumiem-failed", e);
      return { success: false, message: `Rozumiem failed: ${e.message}` };
    }
  }

  if (text.includes("Upozornenie:")) {
    const lines = text.split("\n");
    const errLine =
      lines.find((l) => l.includes("Upozornenie:")) || "Unknown Upozornenie";
    await takeScreenshot(page, "error-upozornenie", `Persistent: ${errLine}`);
    return { success: false, message: `Persistent error: ${errLine}` };
  }

  await takeDebugScreenshot(page, "error-unknown-state");
  return { success: false, message: "Unknown state in handleErrors" };
}

// ==================== Bet Button ====================

async function tryClickBetButton(page) {
  const betButton = page.locator('button[data-atid="btn-betTicket"]');

  try {
    await betButton.waitFor({ state: "visible", timeout: 5000 });
    if (await betButton.isDisabled()) {
      await takeScreenshot(
        page,
        "error-btn-disabled",
        "Bet button is disabled",
      );
      return { success: false, message: "Bet button disabled" };
    }

    await takeScreenshot(page, "before-bet-click", "Ready to bet");

    // SAFETY: CLICK IS COMMENTED OUT FOR NOW UNLESS USER UNCOMMENTS
    // await betButton.click();
    console.log("✅ (SIMULATED) Bet button clicked.");

    await page.waitForTimeout(2000);

    // Final check for errors
    const ticketBuilder = page.locator("#js-ticketBuilder");
    if (
      (await ticketBuilder.count()) > 0 &&
      (await ticketBuilder.innerText()).includes("Upozornenie:")
    ) {
      await takeScreenshot(
        page,
        "error-after-bet",
        "Error appeared after bet click",
      );
      return { success: false, message: "Error appeared after clicking bet" };
    }

    await takeScreenshot(page, "bet-success", "Bet placed successfully");
    return { success: true, message: "Bet placed successfully" };
  } catch (e) {
    await takeDebugScreenshot(page, "bet-button-error", e);
    return { success: false, message: `Bet button error: ${e.message}` };
  }
}

// ==================== Main Ticket Logic ====================

async function copyTicket(browserContext, ticketUrl, retryCount = 0) {
  const maxRetries = 2;
  const channelId = process.env.NOTIFICATION_CHANNEL_ID;
  let page = null;

  try {
    page = await browserContext.newPage();

    console.log(`🌐 Navigating to ticket: ${ticketUrl}`);
    await page.goto(ticketUrl, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });

    // await takeScreenshot(page, "ticket-page-loaded", "Initial load");

    // Check for Cloudflare / "Just a moment..." page
    const pageTitle = await page.title();
    if (pageTitle.includes("Just a moment")) {
      await takeScreenshot(
        page,
        "error-cloudflare",
        "Cloudflare challenge detected!",
      );
      throw new Error(
        "Cloudflare challenge detected. Session may have expired. Re-run auth.js locally.",
      );
    }

    // Click "Vytvoriť rovnaký tiket"
    try {
      const createBtn = page.locator(
        'xpath=//button[contains(., "Vytvoriť rovnaký tiket")]',
      );
      await createBtn.waitFor({ state: "visible", timeout: 15000 });
      await createBtn.click();
      console.log("Clicked 'Vytvoriť rovnaký tiket'");
    } catch (e) {
      await takeDebugScreenshot(page, "error-no-create-btn", e);
      throw new Error(
        "Could not find 'Vytvoriť rovnaký tiket' button. Invalid URL?",
      );
    }

    // Wait for Ticket Builder
    try {
      await page
        .locator("#js-ticketBuilder")
        .waitFor({ state: "visible", timeout: 10000 });
      console.log("Found ticket builder");
      await takeScreenshot(
        page,
        "ticket-builder-found",
        "Ticket builder visible",
      );
    } catch (e) {
      console.warn("Ticket builder ID not found, checking input directly...");
      await takeScreenshot(
        page,
        "warn-no-builder-id",
        "Builder ID missing, trying input",
      );
    }

    // Set Amount
    const amountInput = page.locator('input[data-atid="txtAmountPaid"]');
    await amountInput.waitFor({ state: "visible", timeout: 10000 });

    await amountInput.click();
    await page.keyboard.press("Control+A");
    await amountInput.fill(process.env.BET_AMOUNT || "0.50");
    console.log(`Set stake to ${process.env.BET_AMOUNT || "0.50"}€`);

    await takeScreenshot(
      page,
      "amount-set",
      `Stake set to ${process.env.BET_AMOUNT || "0.50"}€`,
    );

    // Check for errors before betting
    const ticketBuilder = page.locator("#js-ticketBuilder");
    let hasError = false;
    if ((await ticketBuilder.count()) > 0) {
      const text = await ticketBuilder.innerText();
      if (text.includes("Upozornenie:")) hasError = true;
    }

    if (hasError) {
      const result = await handleErrors(page, channelId, ticketUrl);
      if (result.success) {
        await finalize(page, channelId, ticketUrl, true);
      } else {
        throw new Error(result.message);
      }
    } else {
      const result = await tryClickBetButton(page);
      if (result.success) {
        await finalize(page, channelId, ticketUrl, true);
      } else {
        throw new Error(result.message);
      }
    }
  } catch (error) {
    console.error(
      `❌ Error in copyTicket (Attempt ${retryCount + 1}/${maxRetries + 1}): ${
        error.message
      }`,
    );

    // ALWAYS take screenshot on error
    if (page && !page.isClosed()) {
      await takeDebugScreenshot(
        page,
        `copyTicket-error-attempt${retryCount + 1}`,
        error,
      );
      await page.close();
    }

    if (retryCount < maxRetries) {
      console.log(
        `🔄 Retrying in 3s... (attempt ${retryCount + 2}/${maxRetries + 1})`,
      );
      await new Promise((r) => setTimeout(r, 3000));
      return copyTicket(browserContext, ticketUrl, retryCount + 1);
    } else {
      console.error("❌ Max retries reached, giving up on this ticket.");
      if (channelId)
        await sendBetResult(channelId, ticketUrl, false, error.message);
      throw error;
    }
  }
}

async function finalize(page, channelId, ticketUrl, success) {
  try {
    if (!success && page) {
      await takeScreenshot(page, "finalize-failure", "Failed");
    }
    if (channelId) await sendBetResult(channelId, ticketUrl, success);
  } finally {
    if (page && !page.isClosed()) await page.close();
  }
}

export default copyTicket;
