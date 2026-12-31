# AGENTS.md

Fast, token-efficient guide for AI coding agents working on Vikram Singh's portfolio (`vikramsingh117/Intro`).

## Stack & Quick Orientation

Next.js **12.1.5** (Pages Router), **React 18**, **Three.js 0.170** / **React Three Fiber 8**, **CSS Modules**, **Node.js 22**. Plain JavaScript (no TypeScript).

### Token-Efficiency Rule (Read Only What Matters)
- **Project copy / tags / links**: edit **`lib/projects.js`** ONLY — `pages/simple.js`, `components/workbench/PortfolioApps.js`, and `lib/profile.js` all import from it.
- **Styling**: edit the **per-app CSS Module** under `styles/` (e.g. `TaskManager.module.css`, `PortfolioApps.module.css`, `DesktopWorkspace.module.css`), NOT all of `Workbench.module.css` (which now holds only shared room/window base styles).
- **Skip unless specifically asked**: `docs/PORTFOLIO_TECHNICAL_OVERVIEW.md` (large reference), `scripts/benchmark-compare.mjs` (1,445 lines), `THEME_TODO.md`, `PERFORMANCE_FINDINGS.md`, `BENCHMARK_COMPARISON.md` (archived).
- **Do NOT grep `public/` or `node_modules/`** when searching app logic.

## Routes

- **`/`** (`pages/index.js`): Experience chooser (Simple vs After Hours) + centered Guided Tour launcher; starts Simple-first preloading (`components/AfterHoursPreload.js`).
- **`/simple`** (`pages/simple.js`): Zero-WebGL editorial résumé, experience tabs, projects (from `lib/projects.js`), contributions, and streamed AI assistant.
- **`/after-hours`** (`pages/after-hours.js`): Fullscreen 3D interactive room with CSS `matrix3d`-projected HTML desktop (including **Rewind** switcher for 2021/2025/2026 `/simple` pages), exterior city/bridge/trains, pixel cat (`DeskCat` → `MonitorCat`), physics props, and guided tour (`?tour=1`, `?tourDebug=1`).
- **`/city`**, **`/cars`**, **`/cat`**: Standalone studio/inspector routes for city lighting, procedural bridge vehicles, and 23 pixel cat motions.
- **`/privacy`**: Visitor analytics, chat logging, and notification disclosure.

### API Routes (`pages/api/`)
- `/api/about`: GET metadata/read-only `masterPrompt`; POST SSE Gemini streaming assistant with résumé fallback.
- `/api/photos`: Retained gallery & JPEG/thumbnail endpoint (MongoDB `photos`; desktop shortcut and `Photos.js` UI were removed).
- `/api/github-activity`: Live GitHub contribution heatmap for `WorkBuildBoard`.
- `/api/visit`: Production-only (`VERCEL_ENV === 'production'`) batched visitor analytics & India ntfy alerts.
- `/api/admin/session` & `/api/admin/data`: Terminal `sudo <password>` scrypt auth (15-min HMAC `HttpOnly` cookie) + allowlisted read-only MongoDB browser.

## Task → Exact File Index

| Task | Files to Open |
| --- | --- |
| Project titles, tags, descriptions, links | `lib/projects.js` |
| Open-source PRs | `lib/contributions.js` |
| Work experience / résumé dates | `pages/simple.js`, `components/workbench/PortfolioApps.js`, `components/workbench/WorkBuildBoard.js`, `components/workbench/workBoardTiles.mjs`, `lib/profile.js` |
| Assistant prompt, fallback, or architecture context | `lib/assistant-context.js`, `lib/profile.js`, `pages/api/about.js`, `components/AboutChat.js` |
| Homepage chooser / Guided Tour button | `pages/index.js`, `styles/ThemeChooser.module.css` |
| Projected desktop layout / apps | `components/workbench/DesktopWorkspace.js`, `components/workbench/DesktopWindow.js`, `components/workbench/PortfolioApps.js`, `components/workbench/Rewind.js`, `components/workbench/BehindTheScenes.js` |
| After Hours per-app styles | `styles/TaskManager.module.css`, `styles/PortfolioApps.module.css`, `styles/DesktopWorkspace.module.css`, `styles/DesktopMascot.module.css`, `styles/GlassesOverlay.module.css`, `styles/CityControls.module.css`, `styles/MusicMascot.module.css`, `styles/DesktopContextMenu.module.css`, `styles/DesktopZoomControl.module.css`, `styles/Terminal.module.css`, `styles/Workbench.module.css` (shared base/room) |
| 3D room, focus transitions, overlays | `components/workbench/ProductWorkbench.js`, `components/workbench/useRoomFocus.js`, `components/workbench/RoomCameraRig.js`, `components/workbench/propPlacement.js` |
| Preloading & progressive loading | `components/AfterHoursPreload.js`, `components/workbench/PreloadAssets.js`, `components/workbench/ModelLoadingBoundary.js`, `components/workbench/WorkbenchScene.js`, `components/workbench/preloadMonitorApps.js` |
| Postprocessing, DPR, Optimise profile | `components/workbench/NightEffects.js`, `components/workbench/PerformanceDpr.js`, `components/workbench/lensSettings.js` |
| Exterior city, trains, bridge, shutter sideloading | `components/workbench/CityExterior.js`, `components/workbench/CityTrain.js`, `components/workbench/DistantBridge.js`, `components/workbench/bridgeVehicles.js`, `components/workbench/cityLoader.js`, `components/workbench/cityLoadProgress.mjs`, `components/workbench/WindowShutter.js`, `components/workbench/citySettings.js` |
| Desk & monitor pixel cat | `components/workbench/DeskCat.js`, `components/workbench/deskCatStates.mjs`, `components/workbench/MonitorCat.js` |
| Guided tour | `components/GuidedTourContext.js`, `components/workbench/tourSteps.js`, `components/workbench/tourEngine.mjs`, `components/workbench/GuidedTourOverlay.js` |
| Terminal & admin console | `components/workbench/Terminal.js`, `components/workbench/terminalEngine.mjs`, `components/workbench/AdminView.js`, `components/workbench/AdminVisitors.js`, `lib/admin-auth.js`, `pages/api/admin/*` |
| Analytics & notifications | `components/VisitorAnalytics.js`, `lib/visitor-analytics.js`, `pages/api/visit.js`, `lib/photo-notifications.js` |

## Commands

```sh
npm ci                 # Install dependencies (Node 22)
npm run dev            # Dev server on http://localhost:3000
npm run lint           # ESLint (next/core-web-vitals)
npm test               # Node built-in test runner: node --test tests/*.test.mjs (17 suites)
npm run build          # Production build (stop dev server first — shared .next)
git diff --check       # Whitespace/conflict check before commit
```

Known intentional lint warnings: `pages/cat.js` (`@next/next/no-img-element`) and `components/workbench/Radio.js` (`react-hooks/exhaustive-deps`).

## Critical Invariants (Don't Break These)

1. **Demand rendering**: `<Canvas>` uses `frameloop="demand"`. Call `invalidate()` on visual changes; keep per-frame updates in refs/`useFrame`, never React `setState`. Clamp deltas (`Math.min(delta, 0.05)`).
2. **JSX quotes**: `next build` fails on `react/no-unescaped-entities` — never put raw `"` or `'` inside JSX text.
3. **Shared GLTF loaders**: Room assets use `RoomGLTFLoader` (`gltfLoader.js`); exterior city/train assets use `CityGLTFLoader` (`cityLoader.js`). Keep loader cache keys consistent.
4. **Avoid shader recompiles**: Keep all room lights hoisted at the top level of `WorkbenchScene.js` outside `<Suspense>` and `mountWave`/`readyStage`. Do not add `transmission > 0` materials or shadow-casting omnidirectional `pointLight`s.
5. **Stationary shadow cache**: `StationaryShadows` (`shadowCache.mjs`) disables `light.shadow.autoUpdate`. Moving/temporary meshes should not force global shadow refreshes.
6. **DPR caps**: Room rests at DPR `1`; `notebook`, `upliance`, `workBoard` close-ups and `/city` cap at `Math.min(1.5, devicePixelRatio)`. `DynamicMotionDpr` steps down to `0.75` during motion if FPS isn't consistently above `25`.
7. **glTF byte manifest & LF**: `.gitattributes` pins text and `*.gltf` to LF. If regenerating `public/models/city/optimized.*` or `public/models/train/optimized.*`, update `KNOWN_CITY_ASSET_BYTES` in `components/workbench/cityLoadProgress.mjs` (verified by `tests/city-shutter.test.mjs`).
8. **Server-only secrets**: Never use `NEXT_PUBLIC_` or commit secrets. See `.env.example`.
9. **Analytics semantics**: Add `data-analytics="semantic"` to controls emitting explicit `trackInteraction()` events. Never log `sudo` credentials or photo bytes.
10. **Model licenses**: `public/models/pascal` and `public/models/train` are **CC BY-NC 4.0**. Preserve all `license.txt` files.
11. **Retired features (do not re-assume they exist)**: `My Journey` pixel room, `?pixel-editor=1` layout editor, timeline sync, 2021/2025 notebook pages, shared wall notes, `components/workbench/subwayLighting.js`, `FlyingPlane.js`, and `Photos.js` have all been removed.
12. **Verification**: Run `npm run lint`, `npm test`, and `git diff --check` before handoff (note plainly if `node_modules` or browser verification is unavailable).
