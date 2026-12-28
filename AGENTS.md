# AGENTS.md

Guide for AI coding agents working on Vikram Singh's portfolio (`vikramsingh117/Intro`).

## Project Overview

Next.js **12.1.5** (Pages Router), **React 18**, **Three.js 0.170** / **React Three Fiber 8**, **CSS Modules**, **Node.js 22**. No TypeScript.

Two main portfolio experiences plus inspection labs:

- **`/`** (`pages/index.js`): Experience chooser (Simple vs After Hours) + centered Guided Tour launcher (desktop and mobile). Triggers Simple-first background preloading via `components/AfterHoursPreload.js`.
- **`/simple`** (`pages/simple.js`): Editorial, zero-WebGL résumé, experience tabs, projects, contributions, and streamed AI assistant.
- **`/after-hours`** (`pages/after-hours.js`): Fullscreen 3D interactive room with a CSS `matrix3d`-projected HTML desktop on the monitor, synchronized `2021` / `2025` / `2026` timeline chapters, exterior city/bridge/trains, pixel cat (`DeskCat` → `MonitorCat`), physics props, and guided tour. *(The legacy `/workbench` route was removed.)*
  - `/after-hours?pixel-editor=1` — enables the 2D layout editor inside **About Me** for editing `components/workbench/pixelRoomLayout.mjs` (persists drafts in `localStorage` under `pixel-room-layout-draft-v3`).
  - `/after-hours?tour=1` — auto-launches the guided tour (`?tourDebug=1` opens its debug drawer).
- **`/city`** (`pages/city.js`): Standalone exterior city lighting/skyline studio (`CityStudio.js`).
- **`/cars`** (`pages/cars.js`): Standalone procedural 3D bridge vehicle inspector (`bridgeVehicles.js`).
- **`/cat`** (`pages/cat.js`): Pixel cat sprite motion preview (`23` motions from `22` folders in `public/images/cat/`).
- **`/privacy`** (`pages/privacy.js`): Visitor analytics, chat logging, and notification disclosure.

### API Routes (`pages/api/`)

| Route | Purpose |
| --- | --- |
| `/api/about` | GET non-secret runtime metadata & read-only `masterPrompt`; POST SSE Gemini streaming assistant with résumé fallback |
| `/api/wall-notes` | Shared sticky-note CRUD (MongoDB `wall_notes`, latest 200, SHA-256 browser ownership token) |
| `/api/photos` | Shared photo gallery & JPEG/thumbnail delivery (MongoDB `photos`, browser ownership token). Endpoint remains active even though the desktop shortcut was removed |
| `/api/github-activity` | Live GitHub contribution heatmap data for the `WorkBuildBoard` projector |
| `/api/visit` | Production-only (`VERCEL_ENV === 'production'`) batched visitor analytics & India ntfy alerts |
| `/api/admin/session` | Terminal `sudo <password>` scrypt login → 15-min HMAC-signed `HttpOnly` cookie |
| `/api/admin/data` | Read-only allowlisted MongoDB browser for the terminal admin console |

## Commands

Requires **Node.js 22** (matching `package.json`, `Dockerfile`, and `vercel.json`).

```sh
npm ci                 # Install dependencies
npm run dev            # Dev server on http://localhost:3000
npm run lint           # ESLint (next/core-web-vitals)
npm test               # Node built-in test runner: node --test tests/*.test.mjs (19 suites / 63 tests)
npm run build          # Production build (stop `npm run dev` first — both share `.next`)
npm start              # Serve production build
git diff --check       # Whitespace/conflict marker check before handoff
```

Current known lint warnings (intentional/pre-existing — do not blindly "fix" without checking):
- `pages/cat.js`: `@next/next/no-img-element`
- `components/workbench/Radio.js`: `react-hooks/exhaustive-deps` (player lifetime is intentionally mount-scoped)

Asset optimization scripts (not runtime dependencies; require external tooling such as `sharp` or `@gltf-transform/*`):
- `scripts/optimize-city.cjs`
- `scripts/optimize-room.cjs [asset ...]`
- `scripts/optimize-upliance.mjs INPUT.obj TOOL_DIRECTORY`
- `scripts/benchmark-compare.mjs` + `scripts/benchmark-hud.js` (Playwright/Chromium WebGL benchmark harness)

## Repository Map

```text
pages/                    Next.js Pages Router views and API endpoints
components/               Shared UI (AboutChat, AfterHoursPreload, GuidedTourContext, ThemeCursor, VisitorAnalytics)
components/workbench/     After Hours 3D scene, projected desktop apps, pure `.mjs` simulation/math modules, hooks
  *.mjs                   Pure logic modules (no React/DOM/WebGL where possible) — directly unit-testable via `npm test`
lib/                      Server & shared domain data (profile, assistant-context, mongodb, admin-auth, visitor-analytics, mascot art/states)
styles/                   CSS Modules and canonical tokens (`styles/globals.css`)
public/models/            3D GLTF/GLB assets and licenses (see `public/models/README.md`)
public/images/            2D artwork, textures, pixel cat sprite sheets/frames
public/audio/             Radio loop, ambient city/metro/dog audio
public/videos/            Side-by-side benchmark video shown in BTS → Build Log
scripts/                  Asset optimizers and Playwright benchmark scripts
tests/                    19 pure-Node test suites (`*.test.mjs`)
docs/                     Deep technical architecture reference (`PORTFOLIO_TECHNICAL_OVERVIEW.md`)
```

### Where to Make Common Changes

| Task | Files |
| --- | --- |
| Homepage chooser / Guided Tour button | `pages/index.js`, `styles/ThemeChooser.module.css` |
| Simple portfolio content | `pages/simple.js`, `styles/Home.module.css`, `lib/profile.js` |
| Assistant prompt, fallback, or architecture knowledge | `lib/assistant-context.js`, `lib/profile.js`, `pages/api/about.js`, `components/AboutChat.js` |
| Preloading & progressive room loading | `components/AfterHoursPreload.js`, `components/workbench/PreloadAssets.js`, `components/workbench/ModelLoadingBoundary.js`, `components/workbench/WorkbenchScene.js` |
| 3D room state, focus transitions, overlays | `components/workbench/ProductWorkbench.js`, `components/workbench/useRoomFocus.js`, `components/workbench/RoomCameraRig.js` |
| Chapter visibility (`2021` / `2025` / `2026`) | `components/workbench/roomYears.mjs` (single source of truth for mounted objects) |
| 3D prop coordinates | `components/workbench/propPlacement.js` |
| 2D About Me pixel room layout | `components/workbench/pixelRoomLayout.mjs`, `components/workbench/PixelDeskScene.js` |
| Projected monitor desktop & apps | `components/workbench/DesktopWorkspace.js`, `components/workbench/DesktopWindow.js`, `components/workbench/PortfolioApps.js`, `components/workbench/BehindTheScenes.js` |
| Postprocessing, DPR, Optimise profile | `components/workbench/NightEffects.js`, `components/workbench/PerformanceDpr.js`, `components/workbench/lensSettings.js` |
| Exterior city, trains, bridge, shutter sideloading | `components/workbench/CityExterior.js`, `components/workbench/CityTrain.js`, `components/workbench/DistantBridge.js`, `components/workbench/bridgeVehicles.js`, `components/workbench/cityLoader.js`, `components/workbench/cityLoadProgress.mjs`, `components/workbench/WindowShutter.js`, `components/workbench/citySettings.js` |
| Desk & monitor pixel cat | `components/workbench/DeskCat.js`, `components/workbench/deskCatStates.mjs`, `components/workbench/MonitorCat.js` |
| Guided tour steps & overlay | `components/GuidedTourContext.js`, `components/workbench/tourSteps.js`, `components/workbench/tourEngine.mjs`, `components/workbench/GuidedTourOverlay.js` |
| Terminal & admin browser | `components/workbench/Terminal.js`, `components/workbench/terminalEngine.mjs`, `components/workbench/AdminView.js`, `components/workbench/AdminVisitors.js`, `lib/admin-auth.js`, `pages/api/admin/*` |
| Shared sticky notes | `components/workbench/useStickyNotes.js`, `components/workbench/StickyNotes.js`, `components/workbench/NoteProjection.js`, `lib/wall-notes.mjs`, `pages/api/wall-notes.js` |
| Analytics & notifications | `components/VisitorAnalytics.js`, `lib/visitor-analytics.js`, `pages/api/visit.js`, `lib/photo-notifications.js` |
| Design tokens & global styling | `styles/globals.css`, `STYLE_GUIDE.md` |

## Key Invariants & Gotchas

1. **Demand rendering & frame loops**: `<Canvas>` runs `frameloop="demand"`. Call `invalidate()` when visual state changes. Keep per-frame updates (camera, physics, sprites, `matrix3d` projection) in refs and `useFrame` — never call React `setState` every frame. Clamp physics deltas (`Math.min(delta, 0.05)`) and pause loops when hidden, reduced-motion, or `optimised`.
2. **Shared GLTF loader cache keys**: Room components and `PreloadAssets.js` must both use `RoomGLTFLoader` (`components/workbench/gltfLoader.js`, configured with `MeshoptDecoder`) so R3F `useLoader` cache keys match. Exterior city/train assets use `CityGLTFLoader` (`components/workbench/cityLoader.js`) so blob URL rewriting works during shutter sideloading.
3. **Avoid shader recompile storms**: Keep lights hoisted and pooled synchronously outside `<Suspense>` (constant light counts from frame 1). Do not add `transmission > 0` materials (double-renders the opaque scene) or omnidirectional shadow-casting `pointLight`s. In production, `gl.debug.checkShaderErrors` is disabled.
4. **Stationary shadow caching**: `StationaryShadows` (`shadowCache.mjs`, frame priority `0.5`) caches static light shadow maps (`light.shadow.autoUpdate = false`). Moving/temporary meshes like held paper balls, turning notebook leaves, and fireflies disable shadows rather than forcing global refreshes.
5. **DPR caps**: Full-quality room rests at DPR `1`; `notebook`, `upliance`, and `workBoard` close-ups and `/city` cap at `Math.min(1.5, devicePixelRatio)`. `DynamicMotionDpr` steps down to `0.75` during camera motion if active FPS isn't consistently above `25`.
6. **Manifest-driven constants**: Keep approved visual/layout values in source manifests (`propPlacement.js`, `lensSettings.js`, `citySettings.js`, `pixelRoomLayout.mjs`, `roomYears.mjs`). Do not leave temporary tuning sliders or browser overrides in production code.
7. **LF line endings & glTF byte manifest**: `.gitattributes` pins text and `*.gltf` files to LF. `KNOWN_CITY_ASSET_BYTES` in `components/workbench/cityLoadProgress.mjs` is checked against exact disk byte sizes by `tests/city-shutter.test.mjs`. If you regenerate `public/models/city/optimized.*` or `public/models/train/optimized.*`, update `KNOWN_CITY_ASSET_BYTES` to match.
8. **Environment variables**: See `.env.example`. All env vars are server-only — **never** use `NEXT_PUBLIC_` or commit secrets. Restart the server after changing `.env.local`.
9. **Keep `lib/assistant-context.js` honest**: When changing architecture, routes, models, or features, update `lib/assistant-context.js` so the live AI assistant describes the actual codebase accurately.
10. **Analytics semantics**: Add `data-analytics="semantic"` to controls that log explicit `trackInteraction()` events so global click listeners don't emit duplicate generic rows. Never record `sudo` credentials or photo bytes.
11. **Retired/unused modules left for reference**: `components/workbench/subwayLighting.js`, `components/workbench/FlyingPlane.js`, and `components/workbench/Photos.js` are currently unimported by the live room/desktop UI (though `/api/photos` remains active). Do not assume they are mounted.
12. **Model licenses**: `public/models/pascal` and `public/models/train` are **CC BY-NC 4.0** (non-commercial). Preserve all `license.txt` files and update `public/models/README.md` and `components/workbench/AssetCredits.js` if assets change.
13. **Note on testing & verification**: The owner historically prefers minimal/focused automated tests and handles visual/browser review personally. Run `npm run lint`, `npm test` (existing 19 pure-Node suites), and `git diff --check` before handoff. For 3D/visual changes, state clearly if browser verification was not performed.

## Documentation Map

- **`README.md`** — Project overview, routes, features, env vars, asset optimization summary.
- **`docs/PORTFOLIO_TECHNICAL_OVERVIEW.md`** — Detailed technical architecture reference (21 sections, diagrams, benchmarks).
- **`STYLE_GUIDE.md`** — Visual design direction, palette tokens, typography, Simple vs After Hours conventions.
- **`public/models/README.md`** — 3D model sources, licenses, and optimization details.
- **`COZY_WORKSPACE_TODO.md`** — Feature checklist and remaining optional ideas.
- **Historical archives (do not treat as current roadmap/specs)**: `THEME_TODO.md` (old Simple/Glossy plan), `PERFORMANCE_FINDINGS.md`, `BENCHMARK_COMPARISON.md` (Dec 2026 perf pass reports).
