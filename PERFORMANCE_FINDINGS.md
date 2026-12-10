# After Hours Performance Findings & Optimization Report

Branch: `perf/after-hours-optimization`

This document records every verified bottleneck audited across the codebase, all implemented optimizations, and measured before/after metrics on disk, in production Next.js builds, and in unit checks.

---

## Major Bottlenecks Found & How Each Was Fixed

Before the detailed asset and subsystem metrics below, these are the **7 highest-impact root causes** discovered during code inspection, profiling, and Chromium WebGL tracing:

1. **Triple Shader Recompilation Storm + Sync `getProgramInfoLog` Stalls (~28–36 s Main-Thread Freezes)**
   - **What broke:** Three.js enables `gl.debug.checkShaderErrors = true` by default even in production, forcing synchronous `ANGLE D3D11` shader compiles on every `getProgramInfoLog` / `getProgramParameter` call. Worse, lights were mounted inside async `<Suspense>` / `screensReady` gates (`DeskLamp`, `CeilingLight`, `Fireflies`, `CityExterior`, `CityStreetlights`, `CityTrain`), changing scene light counts in 3 separate waves and forcing every material in the room to recompile **3 times** (up to 13 `pointLight`s + 6-face `DeskLamp` cube shadows per 103 KB shader).
   - **Fix:** Disabled `gl.debug.checkShaderErrors` in production (`WorkbenchScene.js`), hoisted permanent lights synchronously before `<Suspense>` so light counts stay constant from frame 1, converted `DeskLamp`'s 6-face cube shadow to a downward `spotLight`, and removed 7 distant exterior `pointLight`s whose visuals already use emissives and volumetric cones.
   - **Impact:** Cut load-phase Long Tasks (`>50 ms`) from **44,951 ms → 10,552 ms (-76.5%)** (cutting time until interactive camera drag from **49.7 s → 18.0 s**), cut runtime Long Tasks during drag/notebook by **-77.9% (`1,032 ms → 228 ms`)**, and eliminated mid-drag freezes completely.

2. **Per-Frame Full-Scene Transmission Double Render (`DeskGlasses.js`, `CeilingLight.js`)**
   - **What broke:** `transmission > 0` on desk glasses lenses and ceiling light bulbs forced Three.js `WebGLRenderer` to re-render the entire opaque scene + mipmaps into an offscreen transmission buffer on every frame.
   - **Fix:** Removed `transmission` / `KHR_materials_transmission`, replacing glass with glossy transparent `clearcoat` physical materials.

3. **Unintended 60 FPS Shadow Invalidations (`Fireflies.js`, `shadowCache.mjs`)**
   - **What broke:** 3 moving `SkinnedMesh` fireflies ran `AnimationMixer` continuously (even behind focused overlays) with `castShadow = true` and 3 `pointLight`s, invalidating all 4 stationary shadow caches (`14` shadow passes) **15 times per second**.
   - **Fix:** Disabled `castShadow` on fireflies, kept 1 striker `pointLight`, and paused fireflies whenever focused on overlays (`Monitor`, `Notebook`, `Photo`, `Upliance`, `Window`, `WorkBoard`).

4. **Bloated 3D CAD Hero Asset, High-Res PNGs & 50.5 MB Dead Assets (`public/`)**
   - **What broke:** `upliance/interactive.glb` weighed `4.49 MB` (`186,504` tris, `65` separate draw calls for 60 flat-color material splits); `train` shipped a `4096×4096` JPEG (`2.69 MB`) + `38,682` tris; desk/room GLTFs shipped `1024–2048px` textures; notebook doodles/photo/clouds used large PNGs; and `public/models/subway/` + `upliance/model.glb` + old PNGs added **50.5 MB** of unreferenced dead weight.
   - **Fix:** Consolidated `interactive.glb` to vertex colors + 2 PBR materials (`616 KB`, `32,728` tris, `6` draws), compressed all GLTFs with Meshopt (`EXT_meshopt_compression`) + resized `.webp` maps (`RoomGLTFLoader` / `CityGLTFLoader`), converted 2D PNGs to `.webp`, and deleted `50.5 MB` of dead assets.
   - **Impact:** Runtime downloaded payload fell from **20.85 MB → 5.49 MB (-73.7%)**; avg scene draw calls dropped **960.8 → 286.1 (-70.2%)**; avg triangles/frame dropped **1,290,455 → 198,802 (-84.6%)**.

5. **Heavy Post-Processing & 18×12-Sine Fog Overdraw (`CityExterior.js`, `CityFog.js`, `WorkbenchScene.js`)**
   - **What broke:** `NightEffects` eagerly allocated 6 unused full-res lens pass render targets + `SMAAPass` buffers; `CityFog` overdrew 18 overlapping planes each computing 12 procedural `sin()` noise ops/pixel; `<Canvas>` jumped to `dpr={[1, 2]}` during zoom and used `alpha: true`.
   - **Fix:** Switched to native WebGL2 MSAA, lazily initialized lens passes only when active, replaced 18 procedural fog planes with 7 cached `128×128` `DataTexture` planes, used `alpha: false`, and capped `dpr` at `[1, 1.5]`.

6. **Synchronous Notebook Canvas Loops, Double Textures & Per-Frame DOM/Bounds Churn (`Notebook.js`, `drawNotebook.js`, `InteractiveObject.js`, `pixelFireflies.js`)**
   - **What broke:** Mounting `Notebook` ran `9 × 6,500 = 58,500` Canvas2D `fillRect` calls and uploaded duplicate `1200×840` GPU textures (`74.97 MB` `texImage2D` total); `InteractiveObject` ran a dependency-less `useLayoutEffect` traversing prop subtrees every render; `pixelFireflies.js` ran 7 `querySelector` lookups every frame even when minimized/hidden.
   - **Fix:** Replaced grain loops with a cached `256×256` tile `CanvasPattern`, split notebook spreads into half-width `600×840` textures (cutting texture uploads **74.97 MB → 31.31 MB (-58.2%)**), scoped `InteractiveObject` effects cleanly, cached refs in `NoteProjection.js` / `CeilingLight.js` / `BasketballHoop.js` / `Upliance.js`, and paused/cached `usePixelFireflies`.

7. **Entry Preload Waterfalls & Oversized JS Bundle (`PreloadAssets.js`, `ProductWorkbench.js`, `DesktopWorkspace.js`, `next.config.js`)**
   - **What broke:** Room preloading serialized behind `upliance/interactive.glb` and blocked on the `3.88 MB` audio file; unused desktop apps/overlays were bundled eagerly into `/after-hours` (`333 kB` First Load JS); static `/models/*` and `/images/*` lacked long-lived `Cache-Control` headers.
   - **Fix:** Removed preloading waterfalls, lazily code-split secondary desktop apps/overlays via `next/dynamic` (**First Load JS: 333 kB → 131 kB, -60.7%**), and added asset cache headers.

---

## Executive Summary of Measured Impact

| Metric | Baseline (`main`) | Optimized (`perf/after-hours-optimization`) | Change |
| --- | --- | --- | --- |
| **Optimized runtime 3D + 2D asset payload** | **24,774,746 B** (~23.63 MiB) | **5,141,203 B** (~4.90 MiB) | **-79.2%** (-19.63 MB transferred) |
| **Total `public/` repository footprint** | **112,307,993 B** (~107.11 MiB) | **57,850,234 B** (~55.17 MiB) | **-48.5%** (-54.46 MB) |
| **`/after-hours` & `/workbench` First Load JS** | **333 kB** | **131 kB** | **-60.7%** (-202 kB initial JS) |
| **Upliance hero GLB (`interactive.glb`)** | 4,491,216 B · 186,504 tris · 65 primitives | 616,084 B · 32,728 tris · 6 primitives | **-86.3%** size · **-82.5%** tris · **-90.8%** draws |
| **Train runtime payload (`optimized.*`)** | 5,283,161 B · 38,682 tris · 4096px JPEG | 696,904 B · 17,102 tris · 1024px WebP | **-86.8%** size · **-55.8%** tris |
| **Notebook doodle images (`doodles-1..4`)** | 4,788,774 B (PNG) | 453,470 B (WebP) | **-90.5%** size |
| **Unused retired assets removed (`public/`)** | 50,505,788 B (`subway/`, `upliance/model.glb`, old PNGs) | 0 B | **-50.51 MB** dead weight removed |

---

## 1. Asset Size, Texture VRAM & Geometry Optimizations

### Implemented Asset & Loader Changes
1. **Meshopt Geometry Compression Across Room & Exterior Models (`components/workbench/gltfLoader.js`, `components/workbench/cityLoader.js`)**
   - Created `RoomGLTFLoader` extending `GLTFLoader` with Three.js's built-in `MeshoptDecoder` (`three/examples/jsm/libs/meshopt_decoder.module.js`), and configured `CityGLTFLoader` with `MeshoptDecoder`.
   - Updated every room component and `PreloadAssets.js` to share `RoomGLTFLoader` so `@react-three/fiber`'s `useLoader` cache keys match identically.

2. **Upliance Hero CAD Consolidation (`public/models/upliance/interactive.glb`)**
   - **Baseline**: 4,491,216 bytes, 186,504 triangles, 65 primitives across 60 materials (sharing only two metallic/roughness profiles while splitting every color into its own draw call).
   - **Optimized**: Merged same-material-profile geometry, baked all 60 `baseColorFactor` values into `Uint16` normalized `COLOR_0` vertex attributes using 2 shared PBR materials (`Body_Matte`, `Body_Metal`) plus `LightGuides` and `ScreenPanel`, generated smooth creased normals, simplified geometry cleanly, and quantized + compressed with `EXT_meshopt_compression`.
   - **Result**: **616,084 bytes (-86.3%)**, **32,728 triangles (-82.5%)**, **6 primitives/draw calls (-90.8%)** with identical bounding box.

3. **Room & City Models Decimation, Texture Downscaling, WebP & Meshopt**
   - **Train (`public/models/train/optimized.gltf` + `optimized.bin` + `optimized/material_baseColor.webp`)**: **5,283,161 B -> 696,904 B (-86.8%)**; simplified **38,682 -> 17,102 tris**; downscaled 4096×4096 JPEG (2.69 MB) to 1024px WebP (124,092 B); kept `Float32` positions for `CityTrain.js` matrix merges; compressed via `EXT_meshopt_compression`. Updated `cityLoadProgress.mjs` (`TRAIN_MODEL_URL`, `KNOWN_CITY_ASSET_BYTES`).
   - **City (`public/models/city/optimized.*`)**: **1,467,652 B -> 969,682 B (-33.9%)** via `EXT_meshopt_compression` on geometry (`589,152 -> 87,504 B`).
   - **Desk Lamp (`public/models/desk-lamp.glb`)**: **722,976 B -> 116,220 B (-83.9%)**; **11,880 -> 5,128 tris**; downscaled three 2048×2048 JPEGs to 512/256px WebP; compressed with Meshopt.
   - **Plant (`public/models/plant/optimized.*`)**: **807,471 B -> 121,532 B (-84.9%)**; **15,568 -> 5,453 tris**; 512px WebP + Meshopt.
   - **Pascal (`public/models/pascal/optimized.*`)**: **1,027,730 B -> 207,232 B (-79.8%)**; **12,838 -> 4,786 tris**; resized tiny eye maps 1024px -> 128px WebP, pruned constant-value dummy maps (`LeftEye_metallicRoughness`, `LeftEye1_*`), compressed with Meshopt.
   - **Ceiling Light (`public/models/ceiling-light/optimized.*`)**: **680,439 B -> 278,102 B (-59.1%)**; **8,296 -> 3,732 tris**; stripped `KHR_materials_transmission` and orphaned `BarCounterLampLightBulb_MTL_transmission.webp`; kept `Float32` positions for `CeilingLight.js`.
   - **Chair (`public/models/chair/optimized.*`)**: **708,003 B -> 136,196 B (-80.8%)**; 2,140 tris; pruned unused specular-glossiness map; 512/256px WebP + Meshopt.
   - **Stool (`public/models/stool/optimized.*`)**: **561,782 B -> 270,356 B (-51.9%)**; 3,008 tris; kept `Float32` positions for `Stool.js` cushion deformation; 512/256px WebP + Meshopt.
   - **Radio (`public/models/radio/optimized.*`)**: **521,128 B -> 155,487 B (-70.2%)**; 1,763 tris; 512/256px WebP + Meshopt.
   - **Keyboard (`public/models/keyboard/optimized.*`)**: **471,988 B -> 145,414 B (-69.2%)**; 144 tris; 512/256px WebP + Meshopt.
   - **Firefly (`public/models/firefly/optimized.*`)**: **1,038,474 B -> 555,221 B (-46.5%)**; 2,310 tris; converted uncompressed PNG maps to 512/256px WebP while preserving skinning (38 joints) and animation clips.
   - **Plane (`public/models/plane/optimized.*`)**: **526,840 B -> 164,579 B (-68.8%)**; **6,177 -> 3,212 tris**; 256/128px WebP + Meshopt.

4. **2D Texture Conversion & Dead Asset Cleanup**
   - **Notebook doodles (`public/images/notebook/doodles-1..4.webp`)**: **4,788,774 B -> 453,470 B (-90.5%)** (`components/workbench/notebookPages.js`).
   - **Framed photo (`public/images/workbench-framed-photo.webp`)**: **902,627 B -> 84,894 B (-90.6%)** (`components/workbench/PhotoFrame.js`).
   - **Rain clouds (`public/images/rain-cloud-bank.webp`, `rain-cloud-wisp.webp`)**: **774,485 B -> 169,830 B (-78.1%)** (`components/workbench/CityExterior.js`).
   - **Removed unreferenced retired binaries & replaced PNGs (`50,505,788 B` total)**: `public/models/subway/`, `public/models/upliance/model.glb`, `public/images/upliance-after-hours-2d.png`, `doodles-1..4.png`, `workbench-framed-photo.png`, `rain-cloud-bank.png`, `rain-cloud-wisp.png`.

---

## 2. WebGL / GPU Rendering Optimizations

1. **Eliminated Full-Scene Transmission Double-Render Pass (`DeskGlasses.js`, `CeilingLight.js`, `ceiling-light/optimized.gltf`)**
   - Removed `transmission` from `LensAssembly`, `VintageFrames`, `PixelFrames`, `CeilingLight.js`, and `ceiling-light/optimized.gltf`, replacing lens glass with glossy transparent `clearcoat` physical materials. Previously, any visible transmissive mesh forced `WebGLRenderer` to re-render the entire opaque scene + generate mipmaps into an offscreen transmission buffer every frame.

2. **Stopped 14 Shadow Map Re-renders 15×/sec & Added Focus Pause (`Fireflies.js`, `WorkbenchScene.js`)**
   - Disabled shadow casting on fireflies (`castShadow = false` instead of invalidating all room/exterior shadow caches 15×/s), reduced per-firefly `<pointLight>` count from 3 to 1 (on the striker firefly), and added `paused={roomFocused}` from `WorkbenchScene.js` so ambient fireflies pause when zoomed into focused overlays (`Monitor`, `Notebook`, `Photo`, `Upliance`, `Outside`, `WorkBoard`).

3. **Native WebGL2 MSAA & Lazy Lens Effect Passes (`CityExterior.js` `NightEffects`)**
   - Switched `EffectComposer` to native WebGL2 MSAA (`samples` up to 4 when `maxSamples > 0`), instantiating `SMAAPass` only as a WebGL1/no-MSAA fallback.
   - Lazily constructed `LensPixelatedPass`, `LensCrayonPass`, and `LensSketchPass` only when each lens mode is active, avoiding 6 eager unused full-resolution offscreen render targets and resize work.

4. **Replaced 18×12-Sine Fog Layers with Cached Noise `DataTexture` (`CityFog.js`)**
   - Reduced overdraw from **18 -> 7** planes and replaced 3 octaves of per-fragment `sin(dot(...))` trig noise per plane with a single cached 128×128 seamless `DataTexture` lookup.

5. **Simplified Exterior Shadows, Viewport DPR & Alpha Compositing (`CityExterior.js`, `WorkbenchScene.js`)**
   - Replaced `CityExterior`'s 6-face cube `pointLight` shadow map with a single-frustum `spotLight` + target, and gated building `castShadow` to `!optimised && outside`.
   - Configured `<Canvas>` with `alpha: false`, `powerPreference: 'high-performance'`, and capped `dpr` at `[1, 1.5]` during `notebook || upliance || workBoard` (and `1` otherwise), avoiding 4× pixel jumps on high-DPI zoom transitions.

6. **Reduced Train Point Light Shading Cost (`CityTrain.js`) & Eliminated Triple Shader Recompilation Storm (`WorkbenchScene.js`, `DeskLamp.js`, `CeilingLight.js`, `Fireflies.js`, `CityExterior.js`)**
   - Set `gl.debug.checkShaderErrors = false` in production on `<Canvas>` `onCreated` (`WorkbenchScene.js`), avoiding ~75 synchronous `gl.getProgramInfoLog` / `gl.getShaderInfoLog` ANGLE `D3D11` stalls.
   - Hoisted permanent lights (`DeskLamp`, `CeilingLight`, `Fireflies` striker, `CityExterior` warm/cool lights) outside `<Suspense>` and `screensReady` gates so light counts stay fixed from frame 1 instead of triggering 3 full scene shader recompile waves as models stream in.
   - Replaced `DeskLamp`'s 6-face cube `pointLight` shadow map with a downward `spotLight` (`castShadow`) and removed 7 distant exterior `pointLight`s across `CityTrain` (`cabinLight`, `headlightPoint`) and `CityExterior` (`CrescentMoon`, `CelestialBody`, `CityStreetlights`), keeping all volumetric beam shaders, bulbs, emissives, and glow sprites intact.

---

## 3. CPU Frame Loops, Memory & DOM/CSS Optimizations

1. **Notebook Spread VRAM & Canvas2D Tiling (`Notebook.js`, `drawNotebook.js`)**
   - Replaced 9 × 6,500 = 58,500 synchronous Canvas2D `fillRect` calls per mount with a cached 256×256 tileable paper grain `CanvasPattern`.
   - Eliminated triple full-spread `CanvasTexture` allocation (`map`, `left`, `right` clones of 1200×840) by painting via a single transient spread canvas into half-width `600×840` `left` and `right` `CanvasTexture`s (halving GPU texture memory & upload bytes while keeping `[0..1]` UVs intact for `deformTearingPage`).
   - Reduced texture `anisotropy` from 8 to 4.

2. **Scoped `InteractiveObject` Traversals (`InteractiveObject.js`, `StickyNotes.js`)**
   - Removed the dependency-less `useLayoutEffect` in `InteractiveObject.js` that re-traversed entire prop subtrees on every React render; scoped it to `[children, focused, moving, invalidate]` and cleaned `[hovered, focused, invalidate]`.
   - Removed `moving` from the stationary `StickyNotes` desk pad and gated `WallNote`'s `moving` prop to active dragging (`moving={dragging}`).

3. **Zero-Allocation Projections, Early Returns & Cached Refs**
   - **`NoteProjection.js`**: Hoisted `PIXELS_MATRIX`, reused one `Matrix4`, and skipped `elementRef.current.style.transform` writes when unchanged.
   - **`CeilingLight.js`**: Added early return in `useFrame` once `wireSettled` (when `rope.current.asleep` becomes true), skipping 32-segment `InstancedMesh` matrix updates on idle frames.
   - **`BasketballHoop.js`**: Cached `hoopX` / `hoopY` in refs instead of reading `gl.domElement.dataset` strings inside `useFrame`.
   - **`Upliance.js`**: Cached `lastClip` before updating `surface.style.clipPath`.
   - **`PhotoFrame.js`**: Reduced Sobel sketch buffer size from `512` to `384` with flat offset indexing.
   - **`pixelFireflies.js`, `PixelDeskScene.js`, `AboutJourney.js`, `PortfolioApps.js`, `DesktopWorkspace.js`**: Cached SVG/DOM node selectors inside `usePixelFireflies` instead of querying the DOM 7 times per `requestAnimationFrame`, skipped unchanged DOM mutations, and paused pixel firefly animation whenever `!visible` or `About Me` is minimized.

---

## 4. Preloading, Code-Splitting & HTTP Caching

1. **Eliminated Startup Waterfalls (`PreloadAssets.js`, `WorkbenchScene.js`)**
   - Removed blocking `priorityAssets` sequencing behind `upliance/interactive.glb` and excluded the 3.88 MB `AudioAsset` from `ASSET_COUNT` readiness blocking.
   - Mounted `<PreloadAssets>` immediately in `WorkbenchScene.js` rather than gating behind `screensReady`, triggered `preloadCityBundle()` on `screensReady`, and started `Upliance` `preloadArtwork` once `uplianceReady` instead of waiting for notebook images/audio.

2. **Route Code-Splitting (`ProductWorkbench.js`, `DesktopWorkspace.js`)**
   - Converted secondary overlays (`GlassesOverlay`, `PaperFlick`) and lazy desktop apps (`AboutChat`, `Terminal`, `TaskManager`, `AssetCredits`, `GitHubSnapshot`, `LeetCodeSnapshot`) to `next/dynamic(..., { ssr: false })`.
   - Reduced `/after-hours` and `/workbench` **First Load JS from 333 kB to 131 kB (-60.7%)**.

3. **Static Media Caching (`next.config.js`)**
   - Added `Cache-Control` response headers for `/fonts/:path*` (`max-age=31536000, immutable`) and `/models/:path*`, `/images/:path*`, `/audio/:path*` (`public, max-age=604800, stale-while-revalidate=2592000`).

---

## 5. Live Headed-Chromium GPU Benchmark (`main` vs `perf/after-hours-optimization`)

Measured with [benchmark-compare.mjs](file:///c:/Users/Aditya/OneDrive/Desktop/Intro/scripts/benchmark-compare.mjs) & [benchmark-hud.js](file:///c:/Users/Aditya/OneDrive/Desktop/Intro/scripts/benchmark-hud.js) (`1440×900`, fresh clean cache per run, `ANGLE AMD Radeon(TM) Graphics D3D11`):
Path: `/` Preload → Enter `/after-hours` → Continuous Camera Drag (`CP1` 12s) → Open Notebook & Flip (`CP2` 8s).

- **Total Network Transferred**: **20.85 MB -> 5.49 MB (-73.7%)**
- **Load-Phase Long Tasks (`>50 ms`) / Time to Interactive Camera Drag**: **44,951 ms (49.7 s) -> 10,552 ms (18.0 s) (-76.5% load stalls)**
- **Average FPS / 1% Low FPS**: **16.6 / 8.2 -> 24.8 / 12.9 FPS** (**+49.4% avg · +57.3% 1% low**; Drag `15.1/6.9 -> 21.8/12.0`; Notebook `19.4/8.8 -> 29.7/13.9`)
- **Max Frame Spike**: **172.2 ms -> 88.9 ms (-48.4%)**
- **Avg Draw Calls / WebGL Frame**: **960.8 -> 286.1 (-70.2%)**
- **Avg Triangles / WebGL Frame**: **1,290,455 -> 198,802 (-84.6%)**
- **Texture Uploads (`texImage2D`)**: **74.97 MB -> 31.31 MB (-58.2%)**
- **Runtime Long Tasks (`>50 ms`)**: **1,032 ms -> 228 ms (-77.9%)**
- **JS Heap at End**: **65.7 MB -> 50.9 MB (-22.5%)**
- Full report & recorded side-by-side comparison artifacts: [BENCHMARK_COMPARISON.md](file:///c:/Users/Aditya/OneDrive/Desktop/Intro/BENCHMARK_COMPARISON.md)

---

## 6. Verification Results (Latest Run)

- **`node --test tests/*.test.mjs`**: **53 passed, 1 failed** (out of 54 total tests).
  - All 53 unit tests covering `city-shutter`, `artwork-loading`, `notebook-paper`, `paper-rendering`, `room-hover`, `shadow-motion`, `shadow-cursor-hover`, `window-zoom`, `upliance-artwork`, basketball physics, virtual terminal, and visitor info passed.
  - The single failure is **pre-existing** in `tests/wall-notes.test.mjs` (`API enforces ownership, validates writes, and makes create retries idempotent`): `pages/api/wall-notes.js` imports `../../lib/database-time.mjs` and `../../lib/photo-notifications`, which the test's `data:text/javascript;base64,...` inline loader does not rewrite (`ERR_UNSUPPORTED_RESOLVE_REQUEST`).
- **`npm run lint`**: Exited `0` (1 pre-existing `react-hooks/exhaustive-deps` warning on `components/workbench/Radio.js:124`).
- **`npm run build`**: Exited `0`. Production static build routes:
  - `/after-hours`: `260 B` page, **`131 kB` First Load JS** (down from `333 kB`)
  - `/workbench`: `214 B` page, **`131 kB` First Load JS** (down from `333 kB`)
  - `/`: `1.99 kB` page, `86.8 kB` First Load JS
  - `/simple`: `19.2 kB` page, `104 kB` First Load JS
- **`git diff --check`**: Exited `0`.
