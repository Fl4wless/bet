# Tipsport Telegram Bot (Playwright Edition)

This bot listens to Telegram channels for Tipsport ticket URLs and automatically places bets using a **persistent browser session** to bypass Cloudflare and Akamai protections.

## Features

- **Anti-Bot Bypass**: Uses `playwright-extra` + persistent context (`user_data`) to look like a real browser.
- **Auto-Betting**: Listens to configured channels for ticket links.
- **Smart Error Handling**: Automatically clicks "Aktualizovať" or "Rozumiem" if odds change.
- **Safety Mode**: Final bet click is currently **disabled/simulated** for safety (see `copyTicket.js`).

## Prerequisites

- Node.js 18+
- Docker & Docker Compose
- Telegram Account (API ID/Hash)

## Setup Guide

### 1. Configure Environment (CRITICAL)

**Docker will NOT run without the `.env` file!**

1. Create the file:

   ```bash
   cp .env.template .env
   ```

2. Open `.env` and fill in:
   - `TG_API_ID` & `TG_API_HASH` (fro [my.telegram.org](https://my.telegram.org))
   - Leave `TG_STRING_SESSION` blank for now (you'll generate it in step 2)
   - `BET_AMOUNT` (optional, default 0.50€)

### 2. Authenticate Telegram (Local)

Generate the `TG_STRING_SESSION`:

```bash
npm run auth:tg
```

- Follow the prompts.
- **Copy the long string** it outputs into your `.env` file as `TG_STRING_SESSION`.

### 3. Configure Channels (Optional)

If you need to find the ID of a channel or user:

```bash
npm run list:channels
```

This will print a list of all channels your account is part of, along with their IDs. Copy the relevant ID into your `.env` file:

- `CHANNELS=123456789,987654321` (comma separated)
- `NOTIFICATION_CHANNEL_ID=123456789`

### 4. Authenticate Tipsport (Local)

Create the persistent browser session:

```bash
npm run auth:web
```

- A visible Chrome window will open.
- **Log in to Tipsport manually.**
- Resolve any Captchas/2FA.
- Ensure you can see your account balance.
- **Close the browser window.**
- This saves cookies/storage to the `./user_data` folder.

### 5. Run with Docker

Start the bot in the background:

```bash
docker compose up -d --build
```

View logs:

```bash
docker compose logs -f
```

## Troubleshooting

- **"Just a moment..." (Cloudflare)**: Rerun `npm run auth:web` locally to refresh your session tokens.
- **Bot not seeing messages**: Ensure the account generated in `tg-auth.js` has joined the target channels.

## Safety Note

The bot is configured to **SIMULATE** bets by default. To enable real betting, uncomment the `betButton.click()` line in `copyTicket.js` inside the `tryClickBetButton` function.
