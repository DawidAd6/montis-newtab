<div align="center">
  <img src="public/icons/icon-128.png" alt="Montis icon" width="96" height="96" />
  <h1>Montis</h1>
  <p>
    <strong>A private, local-first New Tab dashboard for Chromium browsers, crafted in Liquid Glass.</strong>
  </p>
  <p>
    4K Scenic Wallpapers · Adaptive OKLCH Glass · Floating Media Capsule · Weather &amp; AQI · Tasks &amp; Notes · Pomodoro · Focus Sounds · Site Blocker · Tab Stash
  </p>
  <p>
    <a href="https://github.com/DawidAd6/montis-newtab/releases/latest">
      <img alt="Latest Release" src="https://img.shields.io/github/v/release/DawidAd6/montis-newtab?style=flat-square&label=Release&color=22C55E" />
    </a>
    <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=flat-square&logo=googlechrome&logoColor=white" />
    <img alt="React 19" src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" />
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" />
    <img alt="Tailwind CSS v4" src="https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" />
    <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-green?style=flat-square" />
  </p>
</div>

<br />

![Montis New Tab Preview](preview.png)

---

## Why Montis?

Montis replaces your browser's default New Tab page with a calm, focused workspace that stays **100% local on your machine**. There are no user accounts, no cloud sync walls, no paywalled widgets, and no telemetry.

Every surface uses a custom **Liquid Glass** design system with **Photo Match** — automatically extracting an OKLCH accent palette and adaptive glass opacity from your active wallpaper, paired with a synchronous Frame-0 LQIP boot script so new tabs open smoothly without visual flashes.

---

## Features

- **Liquid Glass UI & Photo Match** — Luminous frosted glass surfaces that dynamically adapt tint, accent color (OKLCH), and protective scrim contrast to each wallpaper, plus a Reduced Transparency / Performance Mode toggle.
- **4K Scenic Wallpapers & Offline Fallbacks** — Automatic daily **Bing 4K UHD** Photo of the Day feed, optional **Unsplash 4K WebP** integration with widescreen framing (bring your own API key), custom local photo uploads cached in IndexedDB, wallpaper pinning, and built-in offline mountain & desert scenes.
- **Floating Media Capsule (Spotify + Browser Audio)** — Top-center Liquid Glass Now Playing capsule that expands smoothly on hover or click with a vertical bottom-to-top volume rail, live progress scrubber, and album-art-adaptive OKLCH equalizer bars. Works out of the box with browser audio tabs (YouTube, YouTube Music, Spotify Web, SoundCloud, Apple Music, Twitch) and optionally connects to **Spotify Desktop/Mobile** via local OAuth 2.0 PKCE. Automatically adapts to smaller windows (`full` → `mini` artwork + bars → `hidden`).
- **Clock, Greeting, Daily Quotes & Focus Mode** — 12h/24h clock with optional seconds, personalized greeting, pinned *Today's Focus* top task, 60 curated offline quotes that rotate daily (plus custom quotes), and a one-click Focus Mode that clears peripheral widgets.
- **Weather & Air Quality** — Powered by [Open-Meteo](https://open-meteo.com/) (no API key needed): current conditions, hourly and 7-day forecasts, European AQI, and instant city search.
- **Quick Links Dock** — Fast top-bar bookmarks with native Chrome favicons and smooth springy drag-and-drop reordering in both the top dock and the Links Manager popover.
- **Tasks & Markdown Notes** — Multi-list task manager with *Today's Focus* pinning alongside a lightweight Markdown scratchpad with checklists and live preview.
- **Background Pomodoro Timer** — Work, short break, and long break sessions synced via Chrome MV3 alarms, desktop notifications, completion chimes, and an optional hero clock mode.
- **Procedural Focus Sounds** — Built-in Web Audio API ambient mixer (*Rain*, *Brown Noise*, *Pink Noise*, *White Noise*, *Alpine Wind*, and *Warm Binaural*) running inside an MV3 Offscreen Document so audio continues playing across tabs, plus custom local audio loop uploads.
- **Site Blocker** — Declarative Net Request (`declarativeNetRequest`) distraction blocker supporting manual toggles, Focus Mode / Pomodoro linking, and a Liquid Glass interstitial (`blocked.html`) showing your Top Task, live Pomodoro countdown, and a temporary snooze option.
- **Tab Stash & Tab Groups** — Save open tabs or Chrome Tab Groups into local collections and restore them anytime.
- **Typography, JSON Backup & Update Alerts** — 6 bundled variable fonts (*System*, *Inter*, *Plus Jakarta Sans*, *Space Grotesk*, *Fraunces*, *JetBrains Mono*), full JSON export/import (private keys & OAuth credentials are automatically excluded), and an optional anonymous daily check for new GitHub Releases.

---

## Privacy & Permissions

Montis is **local-first**:

- All settings, tasks, notes, stashes, custom wallpapers, OAuth tokens, and audio loops are stored locally in `chrome.storage.local` and `IndexedDB`.
- Zero analytics, zero tracking scripts, zero third-party auth servers.
- External network requests are made only directly from your browser to public data sources:
  - `www.bing.com` — daily 4K wallpaper feed
  - `api.open-meteo.com`, `geocoding-api.open-meteo.com`, `air-quality-api.open-meteo.com` — weather & AQI
  - `api.unsplash.com` / `images.unsplash.com` — only if you switch the wallpaper provider to Unsplash and enter your own access key
  - `accounts.spotify.com` / `api.spotify.com` — only if you connect your own Spotify OAuth PKCE Client ID in **Settings → Media**
  - `api.github.com` — optional daily anonymous check (`credentials: 'omit'`) for new GitHub Releases (can be disabled anytime in **Settings → Backup**)

---

## Installation (Load Unpacked)

### Option 1: Download Pre-built Release (Recommended)

No Node.js or build tools required:

1. Download the latest `montis-v*.zip` archive from [**GitHub Releases**](https://github.com/DawidAd6/montis-newtab/releases/latest).
2. Unzip the archive to a permanent folder on your computer.
3. Open `chrome://extensions` (or `brave://extensions`, `edge://extensions`) in your browser.
4. Enable **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the unzipped folder (the folder containing `manifest.json`).
6. Open a new tab to launch **Montis**.

### Option 2: Build from Source

#### Prerequisites

- [Node.js](https://nodejs.org/) 20+ and `npm`
- Any Chromium-based browser (Chrome, Brave, Edge, Arc, Vivaldi, Opera)

#### Build & Load

```bash
git clone https://github.com/DawidAd6/montis-newtab.git
cd montis-newtab
npm install
npm run build
```

Then open `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the generated `dist/` folder.

---

## Optional: Spotify Connect Setup (Desktop & Mobile)

Browser audio tabs (YouTube, YouTube Music, Spotify Web, SoundCloud) work automatically with zero configuration. To also control **Spotify Desktop / Mobile** directly from Montis using your own local OAuth PKCE app:

1. Open Montis **Settings → Media** and click **Copy** next to the auto-generated **Redirect URI** (`https://<extension-id>.chromiumapp.org/`).
2. Visit the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), click **Create app**, add the copied **Redirect URI**, and enable **Web API**.
3. Open your Spotify app's **Settings** and copy its **Client ID** *(no Client Secret is needed)*.
4. Paste the **Client ID** into Montis **Settings → Media** and click **Connect Spotify**.

---

## Development

```bash
# Watch mode — rebuilds dist/ on file changes
npm run dev

# Type-check only
npm run typecheck

# Type-check + production build
npm run build
```

After running `npm run dev` or `npm run build`, reload the extension in `chrome://extensions` when changing the service worker or manifest.

---

## Tech Stack

- **Manifest V3** — Service Worker, Offscreen API, Declarative Net Request, Alarms, Notifications, Identity (PKCE), Scripting, Tabs & Tab Groups
- **React 19** + **TypeScript 5.9** + **Vite 6**
- **Tailwind CSS v4** + custom OKLCH Liquid Glass design tokens
- **Zustand** for state management + **idb-keyval** (IndexedDB) for cached wallpapers & audio loops
- **Lucide React** icons

---

## Project Structure

```text
├── public/
│   ├── manifest.json          # Chrome Extension Manifest V3
│   ├── icons/                 # Extension icons (16/32/48/128px)
│   ├── fonts/                 # Bundled variable woff2 fonts
│   └── wallpapers/            # Bundled offline fallback scenes
├── src/
│   ├── background/            # MV3 Service Worker (alarms, DNR blocker, offscreen audio, media)
│   ├── blocked/               # Distraction blocker interstitial page
│   ├── boot/                  # Frame-0 synchronous LQIP & palette boot script
│   ├── newtab/                # New Tab React UI, widgets, Liquid Glass styles & Zustand store
│   ├── offscreen/             # Web Audio API procedural sound engine
│   └── shared/                # Storage, IndexedDB helpers, API clients, quotes & domain logic
├── CHANGELOG.md
├── newtab.html
├── blocked.html
├── offscreen.html
└── vite.config.ts
```

See [CHANGELOG.md](CHANGELOG.md) for full release notes.

---

## License

Released under the [MIT License](LICENSE).
