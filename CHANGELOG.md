# Changelog

All notable changes to **Montis** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-12-15

### Added
- **Floating Liquid Glass Media Capsule (`MediaNotch`):**
  - Hybrid Now Playing widget floating at top-center — automatically hidden when idle, compact capsule (`236×40px`) when playing, and smoothly expands on hover or click with GPU-composited animations.
  - **Spotify Connect (Desktop, Mobile & Web):** Local OAuth 2.0 PKCE authentication using your own Spotify Client ID (zero backend, zero Client Secret, tokens stored locally and excluded from JSON backups).
  - **Zero-config Browser Audio Tabs:** Automatically detects active audio tabs across YouTube, YouTube Music, Spotify Web, SoundCloud, Apple Music, and Twitch via `MediaSession` with 1-click tab focus and playback controls.
  - **Vertical Volume Control:** Right-side bottom-to-top Liquid Glass volume rail with click, drag, mouse-wheel, keyboard, and Mute/Unmute support for both Spotify and browser media.
  - **Adaptive Album-Art Equalizer:** 3 animated equalizer bars dynamically colored using a 12-bin OKLCH hue extractor sampled from the active track's cover art.
  - **3-Tier Collision-Aware Responsiveness:** Automatically shrinks to a compact artwork + equalizer mini capsule (`~64×40px`) on smaller windows or crowded top bars, and cleanly hides on very narrow/short viewports.
  - Dedicated **Settings → Media** tab with 1-click Redirect URI copy and connection status.
- **Android-Style Drag-and-Drop for Quick Links:**
  - Smooth pointer-based reordering with a lifted floating overlay, live sibling spring-shifting (`translate3d`), frosted landing slot, and settle animation — both horizontally in the top dock and vertically in the Links Manager popover.
- **60 Curated Offline Quotes with Daily Rotation:**
  - Expanded built-in quote library to 60 minimalist quotes with automatic once-daily random rotation and lossless upgrade migration (preserves custom quotes and remembers deleted built-ins).
- **Anonymous GitHub Releases Update Checker:**
  - Checks public GitHub Releases once every 24 hours (no cookies, no telemetry), displays a subtle dot on the Settings icon and a dismissible update banner with a direct ZIP download link, plus a manual check button and opt-out toggle in **Settings → Backup**.

### Improved
- **Small-Window Responsiveness:** Smoother clock/greeting scaling and cleaner single-row bottom bar adaptation on narrow and short browser windows.
- **Widened Quick Links Tiles (`56px`):** Longer link labels (e.g. *YouTube*, *Wikipedia*) fit cleanly without truncation even with wider serif fonts like *Fraunces*.
- **Instant Optimistic Playback UI:** Play/Pause, seek, and volume controls update in `0ms` without waiting for Spotify API eventual consistency.
- **macOS Chrome Polish:** Added `-webkit-font-smoothing: antialiased` and `overscroll-behavior: none`.

### Fixed
- **Custom Typography in Chrome Extensions:** Fixed bundled variable fonts (*Fraunces*, *Inter*, *JetBrains Mono*, *Space Grotesk*, *Plus Jakarta Sans*) being overridden by Chrome's injected unlayered `chrome-extension://` `body` stylesheet.
- **Pre-Hydration Flash on Reload (`F5`):** Held UI mount until `chrome.storage.local` finishes hydrating (~5–15ms) over the seamless Frame-0 `#boot-lqip` backdrop so default links, city, and greeting never flash.
- **Bottom Bar Alignment with Quotes:** Anchored bottom bar items to `items-end` with consistent `min-h-8` so toggling two-line bottom quotes causes `0px` vertical shift.
- **Toggle Switch Alignment:** Centered toggle knobs cleanly (`2px` top/bottom/side margins) across Settings, Pomodoro, Site Blocker, and Tab Stash.
- **YouTube Playback Controls:** Fixed `chrome.scripting.executeScript` rejecting `undefined` arguments and handled Chrome's `tab.audible` pause debounce cleanly.

---

## [1.0.2] - 2026-12-15

### Improved
- **Bing 4K UHD Wallpapers:** Upgraded Bing daily feed from heavily compressed `_1920x1080.jpg` (~330 KB) to crisp 4K `_UHD.jpg` (~3.5 MB) with automatic 1080p fallback and stale IndexedDB cache invalidation.
- **Unsplash 4K WebP & Widescreen Filter:** Upgraded Unsplash fetches to `w=3840&q=88&fm=webp` and prioritized desktop widescreen aspect ratios (`width / height >= 1.3`).

---

## [1.0.1] - 2026-12-15

### Added
- Automated GitHub Actions Release workflow (`.github/workflows/release.yml`) building `montis-v*.zip` and SHA-256 checksums on version tags.

### Fixed
- **Automatic Daily Wallpaper Switching:** Fixed Bing daily feed staying stuck on yesterday's photo across the 8-day rolling archive window; preserved pinned wallpapers across refreshes and added lightweight new-tab daily checks.

---

## [1.0.0] - 2026-12-14

### Added
- Initial release of **Montis** — local-first Liquid Glass New Tab dashboard with Photo Match OKLCH adaptive glass, Frame-0 LQIP boot, Bing & Unsplash wallpapers, Open-Meteo Weather & AQI, Quick Links, Tasks & Markdown Notes, Background Pomodoro, Offscreen Procedural Focus Sounds, DNR Site Blocker, Tab Stash, 6 bundled variable fonts, and JSON backup/import.
