// Single source of truth for portfolio projects and browser extensions.
// Consumed by pages/simple.js, components/workbench/PortfolioApps.js, and lib/profile.js.

export const projects = [
  {
    id: "money-manager",
    number: "01",
    label: "01 / OFFLINE ANDROID APP",
    badge: "REVERSE ENG.",
    monitorLabel: "01 / OFFLINE ANDROID APP · REVERSE ENG.",
    title: "MoneyManager",
    tags: ["Java", "Smali", "Android", "Apktool", "SQLite"],
    summary:
      "Offline-first reverse-engineered Android finance app with cloud/OTP bypass, a month-selectable category donut chart, CSV import/export, and on-device SMS parsing.",
    monitorSummary:
      "Offline-first reverse-engineered Android finance app with cloud/OTP bypass, a month-selectable category donut chart, CSV import/export, and on-device SMS scan.",
    details:
      "Built by compiling custom Java via javac → D8 → baksmali into Smali and patching the Axio/Walnut APK with Apktool. Includes side-by-side package install, SQLite-backed month-grouped search, and zero cloud telemetry.",
    url: "https://github.com/vikramsingh117/MoneyManager",
    simpleLinkLabel: "GitHub",
    monitorLinkLabel: "View on GitHub",
  },
  {
    id: "portfolio",
    number: "02",
    label: "02 / AN EVOLVING EXPERIMENT",
    badge: "2022 — NOW",
    monitorLabel: "02 / AN EVOLVING EXPERIMENT · 2022 — NOW",
    title: "Personal portfolio",
    tags: ["Next.js", "Three.js", "R3F", "Meshopt", "Gemini SSE"],
    summary:
      "An interactive 3D serverless portfolio engineered over 4+ years — pairing a demand-rendered Three.js workspace with heavily compressed CAD models and a streaming AI assistant.",
    monitorSummary:
      "Interactive 3D serverless portfolio engineered over 4+ years — demand-rendered Three.js room with cached shadows & adaptive DPR, Meshopt-compressed CAD models (240 MB → 616 KB) & procedural city traffic, and a streaming Gemini AI assistant with live token/latency telemetry and résumé-mode fallback.",
    details:
      "Performance: on-demand WebGL rendering, cached stationary shadows, hoisted light pools that prevent shader stalls, adaptive DPR scaling, Simple-first preloading, and sideloaded exterior city assets. 3D models: Meshopt-compressed CAD upliance shrunk from ~240 MB (1.95M tris) to 616 KB (32.7k tris) with articulated lid and LEDs, a 1.47 MB WebP city with elevated trains and procedural bridge traffic, plus a CSS matrix3d-projected HTML desktop. AI assistance: SSE-streamed Gemini assistant grounded in curated résumé and repo context, with a dual card/CLI interface exposing token counts, TTFT, and latency metrics alongside a resilient résumé-mode fallback.",
    url: "https://github.com/vikramsingh117/Intro",
    simpleAnchor: "#ask",
    simpleLinkLabel: "Try the portfolio assistant",
    monitorLinkLabel: "View portfolio source",
  },
  {
    id: "tv-remote",
    number: "03",
    label: "03 / AI TV REMOTE",
    badge: "NODE.JS · CDP",
    monitorLabel: "03 / AI TV REMOTE · NODE.JS + CDP",
    title: "TV Remote",
    tags: ["Node.js", "Gemini API", "Chrome CDP", "Playwright", "MCP"],
    summary:
      "Turns your phone into an AI-powered TV remote, touchpad/gyro air mouse, and media controller for a Windows laptop over HDMI.",
    monitorSummary:
      "Turns your phone into an AI-powered TV remote, touchpad/gyro air mouse, and media controller for a Windows laptop over HDMI using normal Chrome CDP and a 3-tier Gemini/Playwright pipeline.",
    details:
      "Runs against normal Google Chrome over CDP (--remote-debugging-port=9222) with a persistent profile so logins, extensions, and DRM work normally. Features a 3-tier execution pipeline (URL/OS, zero-screenshot DOM, and Playwright fallback), Gemini voice/text commands with multi-model fallback, Tailscale HTTPS for live mic and gyro, and a stdio MCP server.",
    url: "https://github.com/vikramsingh117/tv-remote",
    simpleLinkLabel: "GitHub",
    monitorLinkLabel: "View on GitHub",
  },
  {
    id: "gadgetbridge",
    number: "04",
    label: "04 / SMARTWATCH FORK",
    badge: "BLE · ANDROID",
    monitorLabel: "04 / SMARTWATCH FORK · BLE + ANDROID",
    title: "Gadgetbridge (Watch Fork)",
    tags: ["Java", "Kotlin", "BLE", "nRF Connect", "adb", "Gradle"],
    summary:
      "Patched fork of Gadgetbridge 2026.12.0 adding BLE integration and docs for three Indian-brand smartwatches: boAt Wave Call 2, Fire-Boltt 063, and Smartwatch SK.",
    monitorSummary:
      "Patched fork of Gadgetbridge 2026.12.0 adding BLE integration for three Indian-brand smartwatches — boAt Wave Call 2, Fire-Boltt 063, and Smartwatch SK — reverse-engineered with nRF Connect, adb, JDK 21, and Gradle.",
    details:
      "Reverse-engineered GATT services and verified hex commands using nRF Connect and adb on Android, built with portable Temurin JDK 21, Android SDK 37.2, and Gradle 9.9.3. Added fallback UART UUIDs (6e40… → 6677fff0) and enabled display, notifications, and calls for boAt Wave Call 2 (WAVECALL2_D87A), and documented MoYoung/BSW037 integration for Fire-Boltt 063 and Smartwatch SK (live steps verified).",
    url: "https://github.com/vikramsingh117/Gadgetbridge",
    simpleLinkLabel: "GitHub",
    monitorLinkLabel: "View on GitHub",
  },
  {
    id: "go-web-crawler",
    number: "05",
    label: "05 / DISCOVERY ENGINE",
    badge: "2025",
    monitorLabel: "05 / DISCOVERY ENGINE · APR — JUN 2025",
    title: "Go web crawler & search index",
    monitorTitle: "Go Web Crawler & Search Index",
    tags: ["Go", "MongoDB Atlas", "GoQuery"],
    monitorTags: ["Go", "GoQuery", "MongoDB Atlas", "HTML / CSS"],
    summary:
      "Turns live webpages into structured observations: extracted text, keyword frequency, and crawl results stored for inspection.",
    monitorSummary:
      "Turns live webpages into structured observations: extracted text, keyword frequency, and crawl results stored in MongoDB Atlas.",
    details:
      "Built with Go and net/http, GoQuery for HTML parsing, and MongoDB Atlas. Handles Gzip, Brotli, and Deflate responses, with a responsive HTML/CSS interface and environment-based database configuration. April–June 2025.",
    url: "https://go-web-crawler.onrender.com/",
    ariaLabel: "Go web crawler & search index (opens in a new tab)",
    monitorLinkLabel: "Open the crawler",
  },
];

export const browserExtensions = [
  {
    id: "leetcode-classic-dot",
    label: "06 / CHROME EXTENSION",
    badge: "WEB STORE",
    title: "LeetCode Classic Dot",
    tags: ["Chrome Extension", "CSS"],
    summary:
      "Restores the classic green, amber, and coral difficulty dots on LeetCode problem lists.",
    storeUrl:
      "https://chromewebstore.google.com/detail/leetcode-classic-dot-for/pepohifglopmpahkjicpocfmbmbpcgeb",
    repoUrl: "https://github.com/vikramsingh117/leetcode-ui",
  },
  {
    id: "tab-reminder",
    label: "06 / CHROME EXTENSION",
    badge: "WEB STORE",
    title: "Tab Reminder",
    tags: ["Chrome Extension", "JavaScript"],
    summary:
      "Lightweight Chrome extension for scheduling quick reminders right from your active browser tabs.",
    storeUrl:
      "https://chromewebstore.google.com/detail/tab-reminder/mdfohebcegdlejcbdfocaogjppibdgic",
    repoUrl: "https://github.com/vikramsingh117/extension",
  },
];

export function getProject(id) {
  return projects.find(item => item.id === id);
}

export function formatTags(tags, upper = false) {
  const joined = tags.join(" · ");
  return upper ? joined.toUpperCase() : joined;
}
