# After Hours Performance Findings & Optimization Report

Branch: `perf/after-hours-optimization`

This document records every verified bottleneck audited across the codebase, all implemented optimizations, and measured before/after metrics on disk, in production Next.js builds, and in unit checks.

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

- **Total Network Transferred**: **20.85 MB -> 5.49 MB (-73.7%)**
- **Average FPS / 1% Low FPS**: **14.5 / 2.0 -> 22.7 / 8.0 FPS** (**+56.6% avg · +300% 1% low**; Drag `CP2` 1% low **2.0 -> 12.0 FPS**)
- **Avg Draw Calls / WebGL Frame**: **1,055.8 -> 343.2 (-67.5%)**
- **Avg Triangles / WebGL Frame**: **1,355,463 -> 225,173 (-83.4%)**
- **Texture Uploads (`texImage2D`)**: **74.97 MB -> 31.31 MB (-58.2%)**
- **Runtime Long Tasks (>50 ms)**: **36,036 ms -> 2,016 ms (-94.4%)** (20s scripted exploration finished in **20,003 ms** vs **57,964 ms** on `main`)
- **JS Heap at End**: **84.9 MB -> 40.0 MB (-52.9%)**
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
