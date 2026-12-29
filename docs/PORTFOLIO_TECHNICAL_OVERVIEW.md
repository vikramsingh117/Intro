# Portfolio concepts and technical architecture

**Vikram Singh · Technical overview · 28 December 2026**

This portfolio combines a readable professional website with an interactive 3D workspace. Its most distinctive engineering work is the coordination between a Three.js scene, a real HTML desktop, browser input, custom GLSL shaders, procedural geometry and audio, sprite choreography, and server-backed features. The room is an interface to the portfolio: objects lead to work, conversations, drawings, visitor contributions, and connected playful systems.

This document explains the implementation for someone reviewing the project, discussing it in an interview, or extending the code. It describes implemented behavior, explains why the techniques matter, and separates measured benchmark results from design intent. Source links point to the relevant files in this repository.

## 1. The product concept

There are two experiences for different visitor needs:

- **Simple** presents work, experience, education, contributions, and contact information in a conventional, readable layout.
- **After Hours** presents a personal workspace that visitors can explore at `/after-hours` (the legacy `/workbench` alias was removed). The monitor contains portfolio applications, the Upliance appliance presents work examples, the notebook contains technical scratch work and personal doodles, and a timeline switches both the 2D story and physical 3D room across 2021, 2025, and 2026.

The landing page makes that choice explicit. Visitors who want information quickly can use Simple; visitors who want to explore can enter the room. This keeps the playful experience from becoming the only route to professional information.

The room also gives interactions physical continuity. A notebook can be opened, flipped, and torn; torn sheets become throwable paper balls aimed at a basketball hoop whose scores pulse room lighting and trigger monitor confetti; a desk cat wakes, crosses the desk, and leaps inside the projected monitor; a hanging ceiling light and projector drag on physical constraints; a window sideloads an animated exterior skyline, multi-track trains, and procedural bridge traffic behind a rising roller shutter. Standalone lab/inspection routes (`/city`, `/cars`, `/cat`) also surface inside the desktop **Behind the Scenes** application.

**Sources:** [Home](../pages/index.js), [Simple](../pages/simple.js), [After Hours](../pages/after-hours.js), [ProductWorkbench](../components/workbench/ProductWorkbench.js), [City workspace](../pages/city.js), [Vehicles inspector](../pages/cars.js), [Cat motions](../pages/cat.js).

## 2. Architecture at a glance

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Application | Next.js 12 Pages Router and React 18 | Routes (`/`, `/simple`, `/after-hours`, `/city`, `/cars`, `/cat`, `/privacy`), shared providers, UI state, API endpoints |
| Visual styling | CSS Modules and global styles | Responsive layouts, themed cursors, focus states, desktop windows, zoom-to-eye lens transitions |
| 3D rendering | Three.js and React Three Fiber | Models, cameras, hoisted lights, instanced geometry, custom shaders, raycasting, demand animation |
| 2D rendering | HTML, SVG, and Canvas 2D | Projected desktop apps, generated screen/board/note textures, notebook spreads, pixel rooms, sprite animations |
| Audio | Web Audio API and HTML Audio | Spatial multi-train/ambient soundscape, synthesized vehicle horns, cat meow, radio static and loop, mascot alphabet voice |
| Server data | MongoDB Node driver | Shared sticky notes, visitor photos, production visit analytics, chat observability, authenticated admin queries |
| Assistant | Google Generative AI SDK | Streamed SSE answers with curated portfolio context, opt-in visitor context, and deterministic résumé fallback |
| Notifications | Server-side ntfy requests | Best-effort alerts for photos, live India visit timelines, new sticky notes, and completed chat requests |

```mermaid
flowchart TD
    Home[Experience chooser] --> Simple[Simple portfolio]
    Home --> Room[After Hours room]
    Room --> Scene[Three.js scene and camera]
    Room --> Desktop[Projected HTML desktop]
    Scene --> Objects[Notebook appliance lights radio cat and city]
    Desktop --> Apps[My Work Projects AI CLI Terminal Task Manager BTS About Me]
    Apps --> API[Next.js API routes]
    Objects --> API
    API --> DB[(MongoDB)]
    API --> Gemini[Gemini streaming generation]
    API --> Alerts[ntfy notifications]
```

React coordinates application state and lifecycle. Frame-sensitive work—including camera movement, physics substeps, projection matrices, sprite sheets, particle buffers, audio spatialization, and material changes—uses refs and `useFrame` callbacks instead of updating React state on every rendered frame. Hover labels likewise publish through a dedicated `useSyncExternalStore` store (`useRoomHoverStore`) so hovering objects does not re-render `ProductWorkbench`.

**Sources:** [Dependencies](../package.json), [Application providers](../pages/_app.js), [Scene](../components/workbench/WorkbenchScene.js), [Hover store](../components/workbench/RoomHoverLabel.js), [Database connection](../lib/mongodb.js).

## 3. A real desktop inside a 3D monitor

The monitor's desktop is an actual HTML interface, perspective-projected onto a screen plane in the 3D scene. This is one of the project's most substantial technical details.

`Monitor` in [WorkbenchScene](../components/workbench/WorkbenchScene.js) converts a `1280 × 780` CSS pixel coordinate space into the monitor's local screen plane (`pixelsToScreen`). Each frame when needed, it multiplies a viewport transform, `camera.projectionMatrix`, `camera.matrixWorldInverse`, and `screen.current.matrixWorld`, then sets element `[10]` of the matrix to `1` so the CSS `matrix3d(...)` remains invertible for browser pointer hit-testing.

Conceptually:

```text
Desktop pixels (1280 × 780)
    → monitor local coordinates
    → world coordinates
    → camera coordinates
    → projected viewport coordinates
    → CSS matrix3d (with invertible z-scale)
```

A cached matrix and viewport size avoid repeating the CSS `transform` write when nothing has moved. From the same projected corners, `Monitor` calculates `--screen-edge-x` and `--screen-edge-y` to feather the HTML boundary by roughly one display pixel (because DOM elements sit outside WebGL MSAA/SMAA), publishes the monitor center (`data-screen-x`, `data-screen-y`) for the guided shadow cursor, and computes `--mobile-desktop-width`, `--mobile-touch`, and `--mobile-font` CSS variables so portrait mobile layouts stay legible inside the visible monitor surface.

This preserves native browser capabilities: selectable text, textareas, scrolling, keyboard controls, iframes, and React apps. When a render-space glasses effect (`pixel`, `crayon`, or `sketch`) is worn, `ProductWorkbench` hides the live HTML surface (`opacity: 0`) to reveal the static Three.js monitor texture (`workbench-about-pixel.svg`) underneath so it participates in the WebGL postprocessing pass; focusing the monitor clears the glasses and restores the live HTML desktop.

A dedicated `MonitorBounceLight` (`pointLight` at `[1.4, -1.05, 1.5]`, `#5e61b0`) adjusts spill intensity around the desk depending on whether the monitor is active, which `roomYear` is mounted, and whether `optimised` mode is active.

**Why it is interesting:** it joins WebGL 3D space and the DOM layout/accessibility engine into one coherent interface while retaining the strengths of both.

**Sources:** `Monitor` and `MonitorBounceLight` in [WorkbenchScene](../components/workbench/WorkbenchScene.js), [DesktopWorkspace](../components/workbench/DesktopWorkspace.js), [DesktopWindow](../components/workbench/DesktopWindow.js), [Workbench styles](../styles/Workbench.module.css).

## 4. Camera behavior, spatial navigation, and guided cursors

### Orbit, wheel-to-focus, and rollback

The room camera uses `OrbitControls` with panning disabled and bounded distance (`6–24`), polar angle (`0.75–1.55` rad), and azimuth (`-22°` to `1.2` rad) targeting `[0, 0.2128, -0.51]`. On desktop, moving a fine pointer reveals a right-edge zoom scale (`DesktopZoomControl`) synchronized through `roomZoomBridge`; the initial room distance reads as `1×`, and user zoom ticks emit a rate-limited `600 Hz` sine dot via Web Audio without firing during programmatic camera transitions.

Focusable room objects participate in zoom gestures: beginning an inward wheel/trackpad scroll over the monitor, notebook, photo, Upliance, window, or WORK / BUILD board latches that object's group-level hover target (`userData.roomZoomFocus`). `Camera` captures its starting `position`, `target`, and zoom multiplier, pulls `controls.target` toward the object's measured world bounds while `OrbitControls.zoomToCursor` keeps the pointer ray anchored, and commits focus once either `ROOM_FOCUS_PROGRESS` (`0.78`) or a `ROOM_FOCUS_ZOOM_DELTA` (`0.15×`) burst is reached.

If the visitor stops or moves off the target before committing, an uncommitted aim rolls back over 3 seconds (`0.1 * t + 0.9 * t²` easing) while the line of sight returns to the desk center. That return is interruptible: any new drag, wheel, touch gesture, or zoom-bar drag promotes the current interpolated pose as the new baseline rather than blocking input. Ordinary outward room zooms ease the look target back to desk center over `1.35` seconds. Entering any focused view clears latched aim state and canvas hover identifiers so returning to the room immediately restores clean cursor-relative zooming.

### Cursor-directed window zoom and exit gestures

In focused views, distances are computed dynamically from viewport aspect ratio and FOV (with Upliance aligning along its measured screen panel normal). Once the window camera arrives (`outsideArrived`), the visitor can drag to look around within aspect-aware yaw/pitch limits and scroll/pinch to zoom smoothly up to `WINDOW_MAX_ZOOM_SCALE = 2.85` (starting at `WINDOW_DEFAULT_ZOOM = 0.10`).

To make window zooming feel anchored to what the visitor is inspecting, `Camera` computes normalized screen offsets `(nx, ny)` at the cursor and shifts `look.targetYaw` and `look.targetPitch` proportionally to the change in tangent half-FOV (`dTanX`, `dTanY` × `1.4`) when zooming in, and scales those look offsets back toward center when zooming out. Both FOV (`stepWindowZoom`) and look orientation smooth via exponential decay (`1 - exp(-14 * dt)`).

Focused views exit on Escape, the visible back control, clicking outside (where applicable), browser Back (`useFocusHistory` pushes a same-URL history entry), pinch-in / Safari gestures, or outward wheel scrolling over non-scrollable regions. Wheel capture at the workbench boundary prevents Chromium `Ctrl+wheel` trackpad pinches or Safari gestures from triggering native browser page zoom while keeping wheel events inside `[data-window-body]` or scrollable containers strictly bound to content scrolling.

### Custom cursor, scroll hint, and guided shadow cursors

- **`ThemeCursor`**: Renders a single `translate3d` layer (`#cursor`) so the themed cursor and rotating glow stay locked without trailing lag. On `glossy` (After Hours) targets it triggers a 90° diamond rotation; during wheel/zoom events (`cursor-zoom`) it rotates the icon (`±45°`) and resets after `450 ms`; during object-aimed zoom (`room-zoom-cursor`) it glides toward the viewport center (`1 - exp(-delta / 0.5)`) and releases Web Animations fill state on finish so physical mouse motion resumes cleanly; and over unloaded objects (`data-cursor-loading`) it renders a `Loading…` pill that pulses (`cursor-loading-pulse`) if clicked early.
- **Guided `ShadowCursor` and `PaperFlick` arc**: On fine-pointer devices without reduced motion, `useShadowGuide` (called by `ProductWorkbench`) schedules a one-time WAAPI-animated ghost cursor (`ShadowCursor`) after `2` seconds of readiness across three progressive steps (`monitor` → `about_me` → `timeline_2025`), reading projected monitor coordinates or live DOM targets. `isShadowCursorOnTarget()` uses `4 px` hysteresis (`HOVER_HYSTERESIS_PX`) so CSS hover scale transforms do not flicker at button edges, and `useShadowGuide` logs `guide_followed` or `guide_ignored` analytics events. Separately, a pointer-following mouse-wheel `Zoom` / `Zoom out` indicator appears after `450 ms` of cursor stillness (pulsing every `2 s` in window view) and dismisses on scroll, while `useFocusExitGestures` handles wheel, pinch, and Safari gesture exits for focused objects. When picking up a paper ball, `PaperFlick` plays its own ghost cursor and parabolic ball guide aimed toward the hoop's projected screen coordinates (`canvas.dataset.hoopX/Y`).

**Sources:** `Camera` in [WorkbenchScene](../components/workbench/WorkbenchScene.js), [ProductWorkbench](../components/workbench/ProductWorkbench.js), [Shadow guide hook](../components/workbench/useShadowGuide.js), [Focus exit gestures hook](../components/workbench/useFocusExitGestures.js), [DesktopZoomControl](../components/workbench/DesktopZoomControl.js), [Zoom math](../components/workbench/cameraZoom.mjs), [Focus history](../components/workbench/useFocusHistory.js), [ThemeCursor](../components/ThemeCursor.js), [ShadowCursor](../components/workbench/ShadowCursor.js), [Shadow hover hysteresis](../components/workbench/shadowCursorHover.mjs), [PaperFlick](../components/workbench/PaperFlick.js).

## 5. Asset loading and window shutter sideloading

### Critical-path room preloading

The loading strategy prioritizes interactive entry over decorative and exterior assets:

1. `AfterHoursPreload` (mounted in `_app.js`) waits until the chooser or `/simple` loads, prefetches `/simple`, and only then imports `PreloadAssets`, `WorkbenchScene`, and `/after-hours`.
2. `PreloadAssets` splits room assets into entry-critical Wave 0 models (`monitor.glb`, `desk-lamp.glb`, `keyboard/optimized.gltf`, `chair/optimized.gltf`) plus `3` SVG screen textures (`CORE_ASSET_COUNT = 7`) and deferred secondary props (`secondaryModels`, totaling `ASSET_COUNT = 16` without unused `plane/optimized.gltf`), loaded through a shared `RoomGLTFLoader` (`MeshoptDecoder` so R3F `useLoader` cache keys match identically across preloading and scene components). On `/`, `AfterHoursPreload` passes `coreOnly` so the entry gate unlocks once the core Wave 0 assets and code resolve, and then calls `warmSecondaryAssets()` via `requestIdleCallback` while idle on `/` or `/simple` to pre-warm Wave 1–2 GLBs into the shared cache without blocking entry.
3. On `/` (`ThemeChooser`), the After Hours card fills by completed core asset count (capped at `99%` until scene code also resolves) rather than raw bytes; clicking early queues entry and enters automatically once ready via `AfterHoursTransition`.
4. When entering `/after-hours`, `AfterHoursTransition` overlaps `router.push('/after-hours')` with the zoom-to-black fade (`420 ms` offset), while `FirstRoomFrame` invokes `gl.compileAsync(scene, camera)` for parallel WebGL shader compilation, marks `firstFramePainted` at frame `1`, and immediately releases the curtain (`~420 ms` fade-out) once the initial room geometry and wireframe boundaries paint. Inside `WorkbenchScene` (`ModelLoadingBoundary.js`), `<ModelSlot>` mounts the room's placed models across progressive waves (`0..3`, waiting for `firstFramePainted` then advancing every `150 ms`, or all at once under `prefers-reduced-motion`) while rendering luminous `#98dfd0`/`#72b5a6` `ModelBoundaryBox` outlines at each prop's exact 3D placement, applying a strong progressive CSS blur (`18 px` → `0 px`) on `.scene` that clears as `roomLoadProgress` reaches `100%`, and showing a centered cardless pixel-block progress rail with a smooth sweep and `loaded/total` counter (hiding the projected HTML monitor, top-left `VIKRAM’S WORKSPACE`, bottom-right FPS/Home, bottom-left hover tip, `#optimise-button`, `.optimiseNotice`, and the guided tour card until all active models settle).
5. `NightEffects` stays mounted at priority `1` from frame 1 (falling back to bare `gl.render(scene, camera)` until `screensReady` enables its `EffectComposer` bloom/SMAA passes, so `StationaryShadows` at `0.5` never disables R3F auto-rendering before boundaries paint). Once `screensReady` settles, `cityLoadAllowed` enables after `180 ms` + `requestIdleCallback`; `Upliance` then independently preloads its showcase SVGs one frame at a time via `requestIdleCallback` so artwork failures or slow fetches never suspend the appliance model itself.

### Byte-tracked window shutter sideloading

Instead of shipping the city and multi-track trains inside the initial loading gate, `WorkbenchScene` gates `<CityExterior>`, `CelestialBody`, `preloadCityBundle()`, and `TRAIN_MODEL_URL` behind `cityLoadAllowed`—which enables `180 ms` after `screensReady` (`monitorReady && (!currentRoom || uplianceReady) && allModelsReady`) so nothing in the exterior world renders or loads during room startup.

- **`cityLoader.js` & `cityLoadProgress.mjs`**: `preloadCityBundle()` fetches `/models/city/optimized.gltf` and `/models/train/optimized.gltf` using `fetch` + `response.body.getReader()`, reports exact received bytes to `sharedCityLoadTracker` (using `Content-Length` when uncompressed or `KNOWN_CITY_ASSET_BYTES` fallback), parses each GLTF's `buffers` and `images` URIs (`extractGltfAssetUrls`), and concurrently streams every referenced `.bin` and `.webp` dependency into in-memory `blob:` URLs. `CityGLTFLoader` attaches a `LoadingManager.setURLModifier` that resolves those `blob:` URLs locally without a second network request, then revokes the object URLs 1 second after both city and train models resolve (`onModelResolved`).
- **Synchronized 3D & 2D roller shutters (`WindowShutter.js`, `PixelDeskScene.js`)**: While the exterior downloads, an 18-slat 3D interior roller shutter (`WindowShutter`) covers the window and smoothly rises into its top cassette proportional to `sharedCityLoadTracker` (`CITY_DOWNLOAD_WEIGHT = 0.94`, releasing the final `0.06` once `CitySkyline` and `CityTrain` finish mounting). `stepShutterOpen()` enforces velocity bounds (`minStep` and `maxStep`) so fast network bursts still glide smoothly, and `computeShutterSlatLayout()` clips slats seamlessly as they enter the cassette. Inside About Me's SVG desk, `PixelWindowShutter` subscribes to the exact same external store so the 2D and 3D shutters open in lockstep. While loading, hovering the window displays `Window · loading city…` and blocks premature exterior camera focus.

**Sources:** [AfterHoursPreload](../components/AfterHoursPreload.js), [PreloadAssets](../components/workbench/PreloadAssets.js), [Room GLTF loader](../components/workbench/gltfLoader.js), [About Me & app preloader](../components/workbench/loadAboutJourney.js), [City sideloader](../components/workbench/cityLoader.js), [Shutter progress & kinematics](../components/workbench/cityLoadProgress.mjs), [WindowShutter](../components/workbench/WindowShutter.js), [Upliance](../components/workbench/Upliance.js).

## 6. Rendering pipeline, shadow caching, and performance profiles

### Demand rendering and avoiding shader recompile storms

The Three.js `<Canvas>` uses `frameloop="demand"`, `alpha: false`, `powerPreference: 'high-performance'`, and `ACESFilmicToneMapping`. Static scenes render zero WebGL frames until pointer input, camera transitions, physics, or timed actors call `invalidate()`.

During profiling (`PERFORMANCE_FINDINGS.md`), mounting lights inside `<Suspense>` gates caused Three.js scene light counts (`NUM_POINT_LIGHTS`, etc.) to change in three waves as models streamed in, forcing every PBR shader in the room to recompile three times—compounded by `gl.debug.checkShaderErrors` triggering synchronous ANGLE D3D11 `getProgramInfoLog` pipeline stalls. Three architectural fixes eliminated these stalls:

1. **Disable production shader debug checks**: In `onCreated`, `WorkbenchScene` sets `gl.debug.checkShaderErrors = false` when `process.env.NODE_ENV === 'production'`.
2. **Hoist and pool lights synchronously**: `DeskLamp`, `CeilingLight`, `Fireflies`'s `strikerLight`, `MonitorBounceLight`, and `CityExterior`'s warm/cool lights plus pre-allocated streetlight (`2`) and train (`2 × 3`) `pointLight` pools all mount synchronously outside `<Suspense>` so light counts stay constant from frame 1.
3. **Avoid cube shadow maps and transmission double renders**: `DeskLamp` and `CityExterior` replaced 6-face omnidirectional `pointLight` cube shadows with single-frustum downward/directional `spotLight`s paired with non-shadow fill lights, and `DeskGlasses` / `CeilingLight` replaced `transmission > 0` with glossy transparent `clearcoat` physical materials (`transmission = 0`) to prevent Three.js from re-rendering the entire opaque scene into an offscreen transmission buffer every frame.

### Cached stationary shadows

`StationaryShadows` runs [shadowCache.mjs](../components/workbench/shadowCache.mjs) at frame priority `0.5` (after `useFrame` animations at `0` and before `NightEffects` postprocessing at `1`). It sets `light.shadow.autoUpdate = false` on marked stationary lights (`userData.cacheStationaryShadow`) and tracks all visible shadow casters' world matrices, geometry/index/instanceMatrix version numbers, and materials. Shadows only recompute when dirty, and always execute a final refresh when motion settles.

To keep stationary shadow maps valid during continuous animations:
- **Held paper balls** set `castShadow = false` and `receiveShadow = false` while dragged (`preparePaperMeshes`), restoring normal shadows upon release.
- **Notebook turning leaves** disable shadow casting/receiving to prevent self-shadow acne across closely stacked curved faces.
- **Fireflies** disable `castShadow` and `receiveShadow` completely rather than forcing shadow map refreshes across the room while flying.
- **Ceiling light** shade sets `castShadow = false` to avoid magnifying oversized ceiling silhouettes from nearby fill lights, and exits its `InstancedMesh` wire update early once `wireSettled` becomes true.

### Static instancing, procedural fog, and postprocessing

- **Room shell instancing, AO decals & window glass (`CozyRoom.js`)**: `StaticBlocks` merges 18 room shell, trim, and desk-leg boxes and 8 window frame boxes into two `InstancedMesh` draw batches with per-instance matrices and deeper contrast wall/trim tones. In full-quality mode, `RoomAOOverlays` places lightweight radial contact-shadow decals (`getContactShadowTexture`) beneath static desk/floor props and baked-style linear AO gradient strips (`getEdgeShadowTexture`) along wall/floor seams and the desk overhang, the window glass samples a subtle 4-pane sheen/edge-tint `CanvasTexture` (`getWindowGlassTexture`) on `MeshBasicMaterial`, `BasketballHoop` skips `castShadow` on the thin woven net (`Material.001`) while keeping rim/backboard shadows clean, `CityExterior` keeps `castShadow` static on the outdoor `spotLight` and `CitySkyline` (letting `StationaryShadows` cache its `512×512` shadow map once after background mount, then asynchronously pre-compiles exterior shaders with `gl.compileAsync` and steps `gl.initTexture` uploads during idle so first outside-view entry never triggers a global shadow-shader recompile or city re-clone), and `WorkbenchScene` tightens the `1024×1024` directional shadow frustum (`[-7.6, 7.6, 7.6, -5.2]`), lowers washed ambient contrast slightly, and dials the window fill `pointLight` intensity down (`2.8–4.2`) (AO overlays and glass texture bypassed in `Optimise` mode).
- **Noise-texture fog (`CityFog.js`)**: Replaced 18 procedural planes computing 12 `sin()` hash ops per fragment with 7 planes sampling a single cached `128×128` tileable 2-octave `DataTexture` (`RedFormat`, `RepeatWrapping`), clipping fragments with `worldZ >= -3.5` and fading smoothly from `-5.5` to `-3.5` so clouds stay strictly behind the window glass regardless of city scale or rotation.
- **Postprocessing, sharpen/vignette/dither & native WebGL2 MSAA (`NightEffects` in `CityExterior.js`)**: In full-quality mode, `NightEffects` allocates a `HalfFloatType` `WebGLRenderTarget` using native WebGL2 MSAA (`samples = Math.min(4, maxSamples)` when `maxSamples > 0`), only falling back to `SMAAPass` (enabled once lookup textures finish loading) when `samples === 0`. Because 4× MSAA resolves subpixel highlights before bloom, `UnrealBloomPass` adjusts its threshold (`0.9` vs `1.05` non-MSAA) and scales strength by `1.15×` to match visual bloom intensity. A lightweight `ShaderPass` (`VIGNETTE_DITHER_SHADER`) runs right after `OutputPass` for clamped 4-tap edge sharpening (stepping from `0.14` to `0.24` during `0.75×` spatial drag upscaling), gentle filmic midtone contrast, elliptical corner vignetting, and interleaved gradient dithering against dark-wall/sky 8-bit banding. The three render-space lens passes (`LensPixelatedPass`, `LensCrayonPass`, `LensSketchPass`) are **lazily instantiated** and inserted before `OutputPass` only when first worn. Viewport resizes update existing composer render targets instead of rebuilding passes.
- **DPR, Spatial Motion Upscaling & `Optimise` mode (`PerformanceDpr.js`, `WorkbenchScene.js`, `ProductWorkbench.js`)**: Full-quality views rest at DPR `1` (or `[1, 1.5]` during `notebook || upliance || workBoard` close-ups, and `[1, 1.5]` on `/city`), while `DynamicMotionDpr` steps internal DPR down to `0.75` during active camera movement (paired with the boosted sharpen pass) and snaps back to native DPR `140 ms` after camera settle—unless active rendering stays consistently above `25 FPS` across two consecutive `0.5 s` windows, in which case DPR stays at native `targetDpr` during camera motion. `Optimise` mode—off by default in both local development and production and toggled at bottom center—replaces the WebGL context behind a direction-aware opaque cover (`covering` → `loading` until `FirstRoomFrame` observes 4 rendered frames → `revealing`, guarded by a 15-second watchdog). It bypasses postprocessing (`NightEffects`), shadows, WebGL MSAA, extra exterior/firefly lights, dust motes, and background animations, starts at DPR `1`, and uses `AdaptivePerformanceDpr` (ignoring demand-loop idle deltas `> 0.1 s`) to step DPR down toward `0.6` only under sustained `< 42 FPS` load before recovering toward `1` above `57 FPS`. On slow startups (`FpsMeter` measuring `< 20 FPS` within the first 4 seconds), `workbench:slow-start` highlights the Optimise button and displays a 6-second recommendation toast once loading completes.
- **Room focus & camera modularity (`useRoomFocus.js`, `useShadowGuide.js`, `useFocusExitGestures.js`, `RoomCameraRig.js`, `MonitorProjection.js`, `lib/leetcodeData.mjs`)**: Focus transitions and monitor-return refs live in `useRoomFocus`, multi-step ghost cursor state in `useShadowGuide`, focused wheel/pinch exit handlers in `useFocusExitGestures`, camera OrbitControls/zoom-to-cursor/window-look math in `RoomCameraRig`, `matrix3d` monitor projection in `MonitorProjection`, and saved LeetCode snapshot metrics (`600` solved, `Python3`) in `lib/leetcodeData.mjs`.

### Render-space glasses and zoom-to-eye transitions

Four procedurally constructed pairs of glasses sit beside the sticky-note pad in the 2026 room (`DeskGlasses.js`), each built with clearcoat transparent lenses (`transmission = 0`) and selectable via click or keyboard:

| Desk pair | Visual treatment | Implementation |
| --- | --- | --- |
| Vintage round wire | Full-screen backdrop blur | CSS `backdrop-filter: blur(4px)` on `.glassesFullEffect` (remains available in Optimised mode) |
| Chunky pixel frames | 2.5D pixelation with edges | `LensPixelatedPass` (extends `RenderPixelatedPass` at pixel size `7`, depth/normal edge lighting) |
| Mismatched pastel frames | Saturated quantized crayon | `LensCrayonPass` (palette quantization, dual diagonal pastel strokes, depth/normal charcoal outlines) |
| Angular monochrome frames | Graphite sketch shading | `LensSketchPass` (luminance tonal ramp, shadow hatching, Sobel image edges + depth/normal outlines) |

Putting on any pair triggers a coordinated **zoom-to-eye animation** (`Workbench.module.css`): `.glassesFrames` sweeps upward from below the viewport and scales from `0.45` through `1.05` to `3.4` (`750 ms` `glassesOn`, reversing over `500 ms` on `glassesOff`) while fading the frame out and bringing the full-screen `.glassesFullEffect` or WebGL shader pass (`LensPixelatedPass`, `LensCrayonPass`, `LensSketchPass` outputting full-screen without dual-lens masks) to full opacity (`NightEffects` coordinates `lensCenterY` and `lensOpacity` uniforms). Wearing non-blur glasses in Optimised mode shows an explicit notice (`This lens effect needs full quality`), and opening the monitor or Upliance automatically removes worn glasses.

Additionally, `PhotoFrame` computes a `192 × 192` Canvas 2D Sobel edge pass over `/images/workbench-framed-photo.webp` for its resting muted silhouette, cross-fading smoothly (`1.45 s` cubic ease) to the original color photograph when focused.

**Sources:** [WorkbenchScene](../components/workbench/WorkbenchScene.js), [NightEffects](../components/workbench/NightEffects.js), [StationaryShadows](../components/workbench/StationaryShadows.js), [Shadow cache](../components/workbench/shadowCache.mjs), [CozyRoom](../components/workbench/CozyRoom.js), [CityExterior](../components/workbench/CityExterior.js), [CityFog](../components/workbench/CityFog.js), [DeskGlasses](../components/workbench/DeskGlasses.js), [GlassesOverlay](../components/workbench/GlassesOverlay.js), [Pixel lens pass](../components/workbench/LensPixelatedPass.js), [Crayon lens pass](../components/workbench/LensCrayonPass.js), [Sketch lens pass](../components/workbench/LensSketchPass.js), [PhotoFrame](../components/workbench/PhotoFrame.js), [Workbench styles](../styles/Workbench.module.css).

## 7. Responsive hover without sacrificing precise interaction

Treating every mesh inside a multi-part prop as a hover raycast target causes redundant ray intersections and hover label churn across internal submeshes. `InteractiveObject` separates input into two paths:

| Input | Picking strategy | Purpose |
| --- | --- | --- |
| Unpressed mouse or pen movement | One cached world-space bounding box per wrapped `InteractiveObject` (`roomHoverOnly`) | Fast, churn-free hover and `Box3Helper` outline |
| Clicks, pressed movement, and captured drags | Mesh-level targets and precomputed local `roomHitboxes` | Preserves tile clicks, dragging, and `userData.precisePicking` (such as the tearable notebook sheet) |
| Touch | Existing mesh/object picking rules | Preserves tap interaction |

`roomEvents` in `WorkbenchScene` marks `state.raycaster.roomHoverOnly` via `isRoomHover()`, allowing `installObjectHover()` to return the wrapped group immediately without descending into child meshes. Static props compute their outline bounds once; `moving` props (notebook, ceiling light, wall notes, projector) update their `Box3` before rendering (`priority = -0.25`) only when world matrices or geometry versions change. Hover label and outline visibility updates are guarded against redundant writes.

**Measured microbenchmark (`tests/room-hover.test.mjs` / earlier synthetic check):** 5,000 hover picks against a 200-mesh object took ~89 ms with per-mesh hitboxes vs ~1 ms with the group hover path (isolated CPU benchmark, not full-frame production FPS).

**Sources:** [InteractiveObject](../components/workbench/InteractiveObject.js), [Room hover](../components/workbench/roomHover.mjs), [Mesh hitboxes](../components/workbench/roomHitboxes.mjs), [Hover tests](../tests/room-hover.test.mjs).

## 8. A notebook with physical continuity

The notebook combines year-specific procedural scratch-work spreads (`notebookPagesForYear`), a tear-instruction sheet at index 3, and four WebP doodle pages (`doodles-1..4.webp`, reduced 90.5% from PNGs) at indices 4–7. Each year returns eight entries (`2021` Mumbai→Chennai/Pokémon modding/map-to-idea; `2025` graduation/Hash Code/systems/20+ projects; `2026` Upliance/Fibonacci/agent-harness), keeping tear indices and `localStorage` (`cozy-notebook`) state compatible across year transitions.

`drawNotebook.js` replaces `9 × 6,500` synchronous Canvas2D grain `fillRect` calls with a single cached `256 × 256` tileable `CanvasPattern` (`getPaperGrainTile()`), draws onto a single transient `1200 × 840` spread canvas, and slices left and right halves into `600 × 840` `CanvasTexture`s (`anisotropy: 4`) instead of duplicating full-spread uploads.

Dragging the right page in `Notebook` deforms a `16 × 32` subdivided `PlaneGeometry` via `deformTearingPage()`, releasing the binding edge as drag reaches `tearThreshold` (`max(72, min(width, height) * 0.18)`). Each page has a deterministic ragged scrap profile (`tornEdgeWidth`). Tearing records the leaf in `tornPages`, appends a ball to `paperInventory`, keeps the notebook open, and advances to the next surviving sheet. Reverse navigation and flip animations (`notebookTurnLeaves`, `visibleLeftPage`) skip consecutive torn gaps while still flipping their remaining ragged strips; if every sheet is removed, the backing displays the cover's muted green (`#354d43`) rather than stale paper. Notebook open/page state persists in `localStorage`; torn pages and paper inventory are session React state.

**Sources:** [Notebook](../components/workbench/Notebook.js), [Page data](../components/workbench/notebookPages.js), [Drawing code](../components/workbench/drawNotebook.js), [Paper geometry and navigation](../components/workbench/notebookPaper.mjs), [Notebook tests](../tests/notebook-paper.test.mjs).

## 9. Paper balls, basketball scoring, and lightweight physics

Torn sheets and the three starter balls (`PaperPile`) enter `paperInventory`. Clicking the pile (or bottom-left ball icon) raises a ball smoothly (`0.32 s` cubic ease) to `PAPER_AIM_DISTANCE = 2.3` in front of the camera (`paperAim.mjs`), opening the `PaperFlick` aiming overlay. Dragging away from the ball rotates the camera within room OrbitControls bounds (`rotatePaperCamera`); dragging on the ball tracks recent pointer samples over a `100 ms` window and launches the ball in camera-aligned world space (`6.534 * clamp(speed / 0.9, 0.4, 2.5)`), with keyboard arrows also supported for accessibility.

`PaperBalls` runs custom lightweight physics (`stepBody` with gravity `9.8`, air drag, desk surface vs floor contact, room wall bounces, rolling rotation, and `1/120 s` bounded substeps to prevent tunneling) until velocity drops below sleep threshold. Thrown balls remain mounted at rest, and `BasketballHoop` / `basketball.mjs` provide swept backboard collision, torus rim collision, and downward crossing detection (`crossedHoop`) calibrated across responsive `hoopForWidth` desktop (`x: -7.85, y: 2.5, z: -2.02`) and mobile (`x: -6.35, y: 2.85, z: -1.86`) placements.

Scoring a basket (`onBasket`) drives three coordinated effects over `3,000 ms` (`CELEBRATION_MS`):
- `useBasketPulse` dips and recovers `DeskLamp` and `CeilingLight` brightness (`celebrationLight`), while `kickLightRope()` nudges the ceiling rope.
- `Upliance` wakes its lid and LEDs (`celebrating={true}`).
- `MonitorConfetti` paints a 64-particle `384 × 232` `NearestFilter` confetti canvas burst onto the monitor screen plane (using a static scatter under reduced motion).

Once the final ball is flicked, if the visitor has not yet seen the tear hint (`notebook-tear-hint-shown`), `ProductWorkbench` waits 3 seconds (unless focused elsewhere) and automatically opens the notebook to the tear instruction page (`refillPage`) so visitors discover how to make more balls.

**Sources:** [PaperBalls](../components/workbench/PaperBalls.js), [PaperFlick](../components/workbench/PaperFlick.js), [PaperPile](../components/workbench/PaperPile.js), [Paper inventory](../components/workbench/paperInventoryState.mjs), [Paper aim](../components/workbench/paperAim.mjs), [Paper rendering](../components/workbench/paperRendering.mjs), [BasketballHoop](../components/workbench/BasketballHoop.js), [Basketball physics](../components/workbench/basketball.mjs), [MonitorConfetti](../components/workbench/MonitorConfetti.js), [Basket light pulse](../components/workbench/useBasketPulse.js).

## 10. Upliance CAD optimization and interactive display

The Upliance appliance (`public/models/upliance/interactive.glb`) started as a ~240 MB CAD OBJ assembly (`1,946,197` triangles) with 60 separate flat-color materials. The first simplification pass reduced it to `4,491,216` bytes (`186,504` triangles across `65` draw calls). A second consolidation pass (`PERFORMANCE_FINDINGS.md`, `optimize-upliance.mjs`) merged compatible primitives, baked all 60 `baseColorFactor` hues into `Uint16` normalized `COLOR_0` vertex color attributes under two shared PBR materials (`Body_Matte`, `Body_Metal`) plus `LightGuides` and `ScreenPanel`, simplified geometry, and compressed attributes with `EXT_meshopt_compression`.

- **Final `interactive.glb` metrics:** `616,084` bytes (`-86.3%` vs `4.49 MB`), `32,728` triangles (`-82.5%`), and `6` primitives/draw calls (`-90.8%`) while preserving identical bounding box dimensions and separately addressable `JarLid` and `LightGuides` nodes.

Hovering or focusing `Upliance` smoothly lifts `LidPivot` (`-0.57π` rad), illuminates the `LightGuides`, activates a `56`-instance `InstancedMesh` blue LED ring with a single shared `MeshStandardMaterial`, adds a local blue spill `pointLight`, and fades on the angled display panel. Focusing projects a dynamic `clipPath` polygon onto `.uplianceSurface` so clicking left/right halves or pressing Arrow keys cycles four work pages (`overview`, `upliance app`, `upliance mobile app`, `internal tool orchestrator`), pairing text and independently preloaded SVG frame sequences (`1.5 s` interval paused when `document.hidden` or reduced-motion) onto `1200 × 740` `CanvasTexture`s (`anisotropy` up to `8`).

**Sources:** [Upliance](../components/workbench/Upliance.js), [Work content](../components/workbench/uplianceWork.js), [Artwork preloader](../components/workbench/uplianceArtwork.mjs), [Appliance optimizer](../scripts/optimize-upliance.mjs), [Model README](../public/models/README.md).

## 11. The projected desktop, apps, and mascot

### Window manager, taskbar, and active applications

`DesktopWorkspace` provides overlapping draggable, resizable, minimizable, maximizable, and focus-ordered `DesktopWindow` instances inside the `1280 × 780` projected coordinate space (`localPoint`), plus a keyboard-accessible right-click `DesktopContextMenu` (toggle icons, refresh icon entrance animation, open apps, show desktop) and taskbar controls. Closing an app unmounts its component; minimizing preserves state; mobile layouts enlarge touch targets (`--mobile-touch`, `--mobile-font`) and switch to plain backdrop geometry.

Active shortcuts and apps in `DesktopWorkspace` (`DC` order):
- **Portfolio & work:** **My Work** (Upliance, Office Solutions, Cribble Org with handoff to physical Upliance), **Projects** (Go Web Crawler, Personal Portfolio, **MoneyManager** offline-first reverse-engineered Android app built via `javac → D8 → baksmali → Smali` + `Apktool`, **TV Remote** Node.js/Chrome CDP/Gemini/Playwright AI TV remote & air mouse with stdio MCP server, Chrome Web Store extensions *LeetCode Classic Dot* and *Tab Reminder*, and open-source PRs), **About Me** (`My Journey`), **GitHub** (whose `Live profile` button zooms to the projector's GitHub detail), **LeetCode** (600 solved, Python3), and LinkedIn. *(Note: the standalone desktop `Photos`, `History`/`Build Log`, and `Email` shortcuts were removed from `DesktopWorkspace`; `History` (`Build Log`) now lives at the top inside **Behind the Scenes**, while physical desk `PhotoFrame`, `/api/photos`, and `Photos.js` remain in the repo.)*
- **AI & simulated system tools:** **AI Assistant** (observability-rich CLI), **Terminal** (session-only virtual Linux filesystem that auto-types `tree` on initial open, supports bare `adminview`, and handles real authenticated `sudo` MongoDB console), and **Task Manager** (2-second local-only browser/WebGL diagnostics via `collectSystemInformation`, app task killer, and live chapter-aware Room dashboard).
- **Engineering showcases & attribution:**
  - **Behind the Scenes (`BTS`, `BehindTheScenes.js`):** An interactive engineering lab window combining at the top: (1) **`History` (`Build Log`, `History.js`):** embedding the recorded side-by-side comparison video (`/videos/side-by-side-comparison.webm`) from `BENCHMARK_COMPARISON.md`, auto-pausing when the window is minimized or unfocused while preserving manual user pauses (`programmaticPause` ref), alongside headline metrics (`20.85 → 5.49 MB`, `23.8 → 30 FPS`, `183 → 12` heavy stutters `>50 ms`, `91.6 → 58.3 MB` heap) and the top 3 optimization summaries; followed by (2) a live embedded `/cars` OrbitControls 3D vehicle studio iframe, (3) a `CatSpriteCarousel` stepping through the desk/monitor cat sprite animations (all 23 extracted motions across 22 folders are previewed at `/cat`), and (4) a `/city` studio preview card with direct launcher.
  - **Credits (`AssetCredits.js` & `DesktopWorkspace.js`):** Renders third-party model attributions inside `.creditsStage` / `.creditsTrack` as a continuous 36-second rolling movie credits sequence (`@keyframes creditsRoll`) that keeps playing uninterrupted across pointer hover and degrades to a normal scrollable panel under `prefers-reduced-motion`.

### Stateful SVG `DesktopMascot` and `MusicMascot`

`DesktopMascot` upgraded from static geometric shapes to **`GitHubMascotSprite`** paired with a procedural pixel-block SVG/CSS `steps(1, end)` animation compiler (`lib/mascotStudioArt.js` + `lib/mascotGithubStates.json`, preserving the `85 × 65` torso and `107 × 86` sprite viewport):

- **Context-reactive poses:** Automatically switches poses based on desktop state: `greeting-fluid` / `idle-fluid` / `thinking-fluid` on the empty desktop, `waiting-for-you-fluid` when showing a hint, and when any window is focused it starts on the window's initial pose (`running-commands-fluid` for `Terminal`, `Task Manager`, `GitHub`, `LeetCode`, `Behind the Scenes`; `using-tool` for `My Work`, `Projects`, `Credits`; `using-tool-fluid` for other windows) and cycles sequentially through all three working animations upon each `animationend`, alongside `done-fluid` for 5 seconds when exiting the monitor back to the room and transitional outro clips (`outro-walk-stop`, `outro-packup`, `outro-ready`).
- **Music & speech:** `MusicMascot` transitions through `putting` / `on` / `removing` headphone animations when radio playback is enabled after a user toggle. Clicking the mascot cycles unseen room/app hints revealed character-by-character using a synthetic alphabet Web Audio voice (`useMascotVoice`, `mascotVoice.mjs`), paginated dynamically via `CanvasRenderingContext2D.measureText` (`paginateHint`) on mobile after `MascotPixel` loads.
- **Taskbar stroll & `MonitorCat` interaction:** When no window is open, the mascot strolls along `--walk-look` bounds (`walk` state flipped by `walkDirection`). When `MonitorCat` is active (`window.__monitorCatBounds`), `DesktopMascot` clamps its right walk boundary to `catBounds.left - 14`, becomes progressively more likely over 18 seconds (`sinceHitMs`) to wander toward the cat, emits `monitorcat:mascot-near` on arrival (`waitingForPunch`), and recoils left when receiving `monitorcat:punch-hit` (`justHit`)!

### About Me: pixel room, layout editor, and 3D bridge

`AboutJourney` presents an interactive SVG desk (`PixelDeskScene`) on a shared `480 × 240` canvas across three cyclic timeline stops (`2021`, `2025`, `2026`; month offsets `2`, `56`, `60`).

- **Single-source manifest & `?pixel-editor=1`:** `pixelRoomLayout.mjs` defines `{ x, y, width, height }` placements per year, transforming both SVG artwork groups (`PixelItem`) and HTML hotspot buttons (`objectBoxAt`, `placePixelBox`). Appending `?pixel-editor=1` to `/after-hours` enables `PixelLayoutEditor` with live sliders, numeric fields, selection outlines, `localStorage` draft persistence (`pixel-room-layout-draft-v3`), and one-click JSON export.
- **Shared ceiling & projector physics (`ceilingLightBridge.js`, `usePixelCeilingDrag.js`, `projectorMotion.mjs`):** Dragging the 2D pixel ceiling light in `2026` routes SVG-scaled deltas through `ceilingLightBridge.api` into the real 3D Verlet rope simulation in `CeilingLight.js`, while `usePixelFireflies` synchronizes the 2D pixel fixture, quadratic SVG cord curve (`data-pixel-rope`), hotspot transform, striker flicker opacity, and `projectFirefly()` landmark projections (`inverse-distance-squared` weighting from 3D world waypoints onto 2D SVG landmarks) with the live 3D `Fireflies` swarm (`liveFireflies` map). Similarly, dragging the 2026 2D pixel projector uses the same `resistedPull()` hyperbolic curve and damped cosine release as the 3D `WorkBuildBoard` projector.
- **Year embeds & `WindowBackContext`:** `2021` and `2025` computer monitors embed separately deployed archived portfolios (`portfolioHistory.js`) beside chapter margin notes (`PortfolioYearNotes`); `2026` embeds `/simple` directly inside an in-monitor iframe with 2026 side notes and a full-page link. `WindowBackContext` lets the window `×` button and `Escape` exit in-app close-ups before closing About Me.

**Sources:** [DesktopWorkspace](../components/workbench/DesktopWorkspace.js), [DesktopWindow](../components/workbench/DesktopWindow.js), [DesktopContextMenu](../components/workbench/DesktopContextMenu.js), [PortfolioApps](../components/workbench/PortfolioApps.js), [History](../components/workbench/History.js), [BehindTheScenes](../components/workbench/BehindTheScenes.js), [TaskManager](../components/workbench/TaskManager.js), [System diagnostics](../lib/system-info.js), [Terminal](../components/workbench/Terminal.js), [Terminal engine](../components/workbench/terminalEngine.mjs), [AssetCredits](../components/workbench/AssetCredits.js), [DesktopMascot](../components/workbench/DesktopMascot.js), [GitHubMascotSprite](../components/workbench/GitHubMascotSprite.js), [Mascot art compiler](../lib/mascotStudioArt.js), [MusicMascot](../components/workbench/MusicMascot.js), [AboutJourney](../components/workbench/AboutJourney.js), [PixelDeskScene](../components/workbench/PixelDeskScene.js), [Pixel layout manifest](../components/workbench/pixelRoomLayout.mjs), [Pixel fireflies & ceiling sync](../components/workbench/pixelFireflies.js), [Ceiling light bridge](../components/workbench/ceilingLightBridge.js), [Pixel ceiling drag](../components/workbench/usePixelCeilingDrag.js), [WorkBuildBoard](../components/workbench/WorkBuildBoard.js), [Work board tiles](../components/workbench/workBoardTiles.mjs).

## 12. Lighting, fireflies, dust motes, and room props

- **Draggable hanging ceiling light (`CeilingLight.js`, `lightRope.mjs`):** A 32-segment constrained Verlet rope (`1/120 s` substeps in full quality, `1/60 s` and 12 constraint iterations in Optimised mode) suspends the bar fixture (`HANG_HEIGHT = 7.2`, ceiling `24`), settles to sleep when quiet (`wireSettled` early-out skips `InstancedMesh` updates), and updates an `InstancedMesh` of 32 cylinder segments plus shade tilt (`±0.3` rad). Dragging uses pointer capture on a camera-facing plane; basketball scores call `kickLightRope()`, and a firefly strike triggers an asymmetric dual-dip flicker (`53 → 0.06× → 0.86× → 0.025× → recover`).
- **Firefly swarm (`Fireflies.js`, `fireflyChoreography.mjs`):** Three `SkeletonUtils.clone` instances of `/models/firefly/optimized.gltf` (`2,310` tris, `38` joints, 512/256px WebP maps) follow a 36.5-second `CatmullRomCurve3` choreography across plant, monitor, chair, Upliance, ceiling light, and radio. Only one `strikerLight` (`pointLight` hoisted outside `<Suspense>`) illuminates surfaces along the striker's route; firefly meshes disable shadow casting/receiving, tick via a `45 ms` interval (`!document.hidden`), and pause automatically when `roomFocused || reduced || optimised`.
- **Plant dust motes (`DustMotes.js`):** Renders 36 additive radial sprite points (`32×32` cached `CanvasTexture`) slowly rising and swaying around the floor plant (`[-6.65, 0.2]`), hidden/paused in `2021`, `roomFocused`, `reduced`, or `optimised` modes.
- **Radio (`Radio.js`):** Waits until all 3D models and screen surfaces finish loading (`deferAutoplay = tourActive || !screensReady`, so music never starts while model-loading boundary boxes or the tour countdown are active), then begins playback (`cozy-nordic-quiet-spot.m4a`) via `RADIO_VOLUME` scaled by `musicVolume` (retrying on first user interaction if browser autoplay is blocked). Emits a brief Web Audio bandpass-filtered white-noise static burst (`1400 Hz`, `140 ms`) on toggles, animates three floating transparent 3D music notes, and smoothly fades out over `520 ms` when transitioning into the `2021` room before hiding.
- **Stool & drawer (`Stool.js`, `GlassesDrawer.js`):** `Stool` procedurally elongates its lower legs by 30% in world space below `seatBase = 2.5` while keeping the upper seat undeformed; `GlassesDrawer` slides along Z with quintic easing.
- **Note on retired props:** Earlier iterations included an exterior AC-130 `FlyingPlane` in `WorkbenchScene` and a subway station; both were retired from the live room (replaced by the distant skyline, bridge, traffic, and elevated multi-track trains).

**Sources:** [CeilingLight](../components/workbench/CeilingLight.js), [Light rope physics](../components/workbench/lightRope.mjs), [DeskLamp](../components/workbench/DeskLamp.js), [Fireflies](../components/workbench/Fireflies.js), [Firefly choreography](../components/workbench/fireflyChoreography.mjs), [DustMotes](../components/workbench/DustMotes.js), [Radio](../components/workbench/Radio.js), [Stool](../components/workbench/Stool.js), [GlassesDrawer](../components/workbench/GlassesDrawer.js).

## 13. Streamed AI assistant CLI, observability, and visitor context

The assistant shares one React component (`AboutChat`) and API endpoint (`/api/about`) across Simple (flip card paired with illustrative `AssistantJourney`) and After Hours (terminal-style AI CLI).

```mermaid
sequenceDiagram
    participant UI as AboutChat UI / CLI
    participant Info as system-info / analytics
    participant API as /api/about
    participant DB as MongoDB
    participant Gemini as Gemini Stream
    UI->>Info: Collect device snapshot if visitor-info query
    UI->>API: Prompt, bounded history (≤8), temp, optional visitorContext
    API->>API: Validate, rate-limit (15/min/IP), sanitize visitorContext
    API->>DB: Lookup visitHistory (2s timeout) + start chatbot_requests record
    API->>Gemini: System instruction + résumé + repo + visitorSummary
    Gemini-->>API: Stream chunks
    API-->>UI: SSE delta / done / error events
    API->>DB: Store response, tokens, latency, finishReason
    API->>Alerts: notifyChatResponse via ntfy (completed only)
```

### CLI harness and observability controls (`AboutChat.js`)

- **Slash commands & controls:** Embedded CLI mode supports `/help`, `/prompt` (fetches read-only server `masterPrompt` via `GET /api/about` without exposing résumé/repo text), `/model`, `/temp <0.1–1.0>` (also cyclable in the header status strip between `0.2`, `0.4`, and `0.8`), `/trace` (toggles raw SSE event timeline logs `+t ms request_start / first_token / done`), `/stats`, `/clear`, `Tab` command completion, `↑`/`↓` command history recall (last 30 inputs), multiline `Shift+Enter`, and in-flight cancellation (`AbortController` / `^C`).
- **Metrics, rich formatting, & action chips:** Completed turns display a proportional TTFT-to-total visual timeline bar, `in` / `out` / `total` provider tokens, estimated `tok/s`, `server` latency, `ttft`, `round-trip`, and `finish` reason. `FormattedMessage` renders fenced code blocks, bold, inline code, links, and lists; `replyActions()` extracts up to 3 contextual action chips (`Explore Upliance ↗`, `Open Projects ↗`, `Open BTS ↗`, `Open GitHub ↗`, `Open LeetCode ↗`, `Open My Work ↗`) that either open desktop apps directly in After Hours or link to `/simple` / profiles.
- **Deterministic fallback with simulated streaming:** When no provider key is set (`providerConfigured === false`) or Gemini fails before sending any delta, `/api/about` streams a `resume` fallback answer (`resumeAnswer` or `visitorFallbackAnswer`) tagged with unavailability reasons rather than fabricated token counts. `AboutChat` detects topic keywords (`cachedCardMeta`) to render categorized fallback badges/tags and reveals cached text 3 words at a time every `18 ms` so fallback replies stream smoothly rather than flashing instantaneously.

### Opt-in visitor context pipeline (`visitor-question.mjs`, `visitor-context.mjs`)

When a visitor asks what the site knows about them (matched by `VISITOR_INFO_PATTERN` in `visitor-question.mjs`, e.g., `"What do you know about me?"`, `"What is my IP / city / GPU?"`), `AboutChat` calls `collectVisitorDeviceInfo()` (skipping the 700 ms FPS sample) and `getSessionActivity()`, attaching an optional `visitorContext` payload:
1. On the server, `sanitizeVisitorContext()` strictly allowlists 25 scalar fields (`browser`, `platform`, `cores`, `memory`, `gpuRenderer`, `viewport`, `screen`, `storageUsed`, etc.) and strips control characters, capping `sessionInteractions` (`0–10000`).
2. `extractServerVisitorInfo()` resolves IP (trusting `x-vercel-forwarded-for` / `x-forwarded-for` only when `process.env.VERCEL === '1'`), decodes Vercel geo headers (`x-vercel-ip-city`, `country`, `timezone`), and maps `IN-*` region codes via `INDIA_REGIONS`.
3. `lookupVisitHistory()` hashes the IP with SHA-256, queries `visitor_totals` and `visitor_activity` with `maxTimeMS: 2000`, and passes either formatted context to Gemini's `systemInstruction` or generates a structured deterministic `visitorFallbackAnswer()` when Gemini is unavailable.

**Implementation limits:** Curated text context only (no vector DB or live repo retrieval); rate limiting (`15 req/min/IP`) is process-local; `chatbot_requests` records persist best-effort in MongoDB without IP addresses and notify `ntfy` only on completed runs.

**Sources:** [AboutChat](../components/AboutChat.js), [Assistant API](../pages/api/about.js), [Visitor context builder](../lib/visitor-context.mjs), [India region lookup](../lib/india-regions.mjs), [Visitor question matcher](../lib/visitor-question.mjs), [System diagnostics](../lib/system-info.js), [Profile knowledge](../lib/profile.js), [Curated context](../lib/assistant-context.js), [Chat activity](../lib/chat-activity.js), [AssistantJourney](../components/AssistantJourney.js).

## 14. Shared notes, ownership, and photo pipeline

- **Wall notes (`StickyNotes.js`, `NoteProjection.js`, `useStickyNotes.js`, `/api/wall-notes`):** Sticky notes are active in the `2025` room. Writing and editing project an interactive HTML paper editor (`512 × 512`) onto the desk pad or wall note plane (`NoteProjection`, using a hoisted `PIXELS_MATRIX` and skipped DOM writes when unchanged). Notes render deterministically onto `512 × 512` `CanvasTexture`s with paper fibers, creases, folded corners, and creation dates (`noteDate`), dragging along the wall plane (`z = -3.075`) with width-responsive `clampNotePosition`. MongoDB stores up to 200 latest notes (`≤ 240` chars), fetched once on startup rather than polled; mutations authenticate via SHA-256 hashes of browser ownership tokens (never returned in reads) and use insert-only IDs for retry idempotency.
- **Photos (`Photos.js`, `/api/photos`):** Retains validated JPEG/thumbnail storage (`≤ 1280 px`, `< 600 KB`, `320 px` thumbnails) in MongoDB with cursor pagination (`40` per batch), `nosniff` image headers, explicit camera stream teardown on blur/unmount, and browser-token ownership deletion. While removed from the projected monitor shortcut grid, the endpoint and `AdminView` collection remain active.

**Sources:** [StickyNotes](../components/workbench/StickyNotes.js), [NoteProjection](../components/workbench/NoteProjection.js), [Notes hook](../components/workbench/useStickyNotes.js), [Notes API](../pages/api/wall-notes.js), [Photos](../components/workbench/Photos.js), [Photos API](../pages/api/photos.js).

## 15. Analytics, live India visit alerts, and the admin boundary

- **Client batching & server deduplication (`/api/visit`, `visitor-analytics.js`):** Tracks route views, semantic interactions (`data-analytics="semantic"` prevents duplicate generic clicks inside monitor apps), room state changes (`useTrackedState` skips initial baseline setup), and typed drafts/commands (redacting `sudo` credentials and omitting photo bytes). Events batch every `4 s` and flush via beacon on hide; `visit.js` accepts production requests only (`VERCEL_ENV === 'production'`), rejects bots and cross-site origins, and atomically updates `visitor_activity` using MongoDB pipeline `$max` on `durationSeconds`/`activeSeconds` and `$slice` (`1,000` events) on `$setUnion` of events so retries never double-count.
- **Live India visit timelines (`lib/photo-notifications.js`):** When an India visit (`country === 'IN'`) lands or appends events/duration, `notifyIndiaVisit()` sends a best-effort `ntfy` update keyed by `sequence_id: visitId`, summarizing state, landing path, elapsed vs active duration, and a chronologically sorted `formatTimeline(events)` log (`HH:MM:SS` IST, truncated from the front to stay within `3,000` characters). Separate ntfy alerts fire once on new photo uploads, new sticky-note inserts, and completed chat requests (`3 s` timeout, no retry queue).
- **Authenticated admin console (`AdminView.js`, `AdminVisitors.js`, `/api/admin/*`):** Completely separate from simulated terminal commands. Typing `sudo <numeric password>` in `Terminal` hides the input as `type="password"`, strips credentials from history/analytics, and hits `/api/admin/session` (`scrypt` + constant-time verification, `5` attempts / `15 min` process-local limiter, HMAC-signed `15 min` `HttpOnly` `SameSite=Strict` cookie). `AdminView` queries `/api/admin/data` across 5 allowlisted collections (`visitor_activity`, `chatbot_requests`, `visitor_totals`, `wall_notes`, `photos`) with fixed sort-field allowlists, `80`-char regex-escaped search, pagination (`25` records; per-IP visit timelines in pages of `10`), and IST/UTC timestamps while omitting photo binary payloads and ownership hashes.

**Sources:** [VisitorAnalytics](../components/VisitorAnalytics.js), [Client analytics](../lib/visitor-analytics.js), [Tracked room state](../components/workbench/useTrackedState.js), [Visit API](../pages/api/visit.js), [Notifications](../lib/photo-notifications.js), [Admin auth](../lib/admin-auth.js), [Admin session API](../pages/api/admin/session.js), [Admin data API](../pages/api/admin/data.js), [AdminView](../components/workbench/AdminView.js), [AdminVisitors](../components/workbench/AdminVisitors.js).

## 16. Accessibility and responsive interaction

The portfolio pairs visual spatial interactions with accessible alternatives: keyboard object cycling across active chapter objects (`availableRoomObjects` gated by `roomHasObject(roomYear)`), `Enter`/`Space` activation, `Escape` returns, `aria-live` status announcements for room year swaps, Optimise covers, Upliance work pages, and mascot hints, plus screen-reader `<article>` text mirroring the active 3D notebook spread. Touch users receive larger mobile monitor dimensions, `touchAction: 'none'` camera mappings, and mobile-repositioned hoop/projector framing (`MOBILE_HOOP_POSITION`, `MOBILE_WORK_BOARD_FRAME_OFFSET = 2.65`, `MOBILE_WORK_BOARD_LOOK_DOWN = 3`). `prefers-reduced-motion: reduce` disables animated transitions, CSS frame zooms, custom cursors, rolling credits motion, and ambient particle/sprite loops. Simple remains the zero-WebGL, conventional accessible counterpart.

**Sources:** [ProductWorkbench](../components/workbench/ProductWorkbench.js), [DesktopWindow](../components/workbench/DesktopWindow.js), [Basketball physics](../components/workbench/basketball.mjs), [Workbench styles](../styles/Workbench.module.css).

## 17. Verification, test coverage, and coding practices

The repository includes 19 targeted Node test suites (`npm test` / `tests/*.test.mjs`, 63 tests) covering deterministic core logic without requiring a headless WebGL GPU context:

- `artwork-loading.test.mjs`, `upliance-artwork.test.mjs` — SVG preload priority and fallback behavior.
- `city-shutter.test.mjs` — GLTF dependency URL extraction, monotonic byte progress, and shutter slat kinematics.
- `window-zoom.test.mjs` — window FOV scaling and exponential zoom stepping.
- `room-hover.test.mjs`, `shadow-cursor-hover.test.mjs`, `shadow-motion.test.mjs` — coarse group-hover vs precise click picking, outline bounds caching, shadow cursor hysteresis, and stationary shadow invalidation.
- `notebook-paper.test.mjs`, `paper-aim-flow.test.mjs`, `paper-pile.test.mjs`, `paper-rendering.test.mjs`, `basketball.test.mjs` — page deformation, multi-tear skipping, inventory consumption, held-ball shadow exclusion, and hoop scoring geometry.
- `note-placement.test.mjs`, `wall-notes.test.mjs` — wall clamping, validation, and browser-token ownership.
- `desk-cat.test.mjs`, `guided-tour.test.mjs`, `mascot-cycle.test.mjs` — pure `stepDeskCatSimulation` state transitions, check-gated tour progression, and mascot pose cycling.
- `terminal-engine.test.mjs`, `visitor-context.test.mjs` — virtual filesystem parser, visitor-question regex matching, sanitization, and fallback summaries.

### Coding practices maintained in this codebase

- Keep authored visual constants in source manifests (`propPlacement.js`, `lensSettings.js`, `citySettings.js`, `pixelRoomLayout.mjs`, `roomYears.mjs`) and strip temporary tuning UIs once accepted.
- Separate React mode state from `useFrame` mutation refs (`transition`, `simRef`, `projection`, `lastProjection`, `rope`, `pixelDrag`) so rendered frames never trigger React re-renders.
- Bound every allocated resource with explicit cleanup (`dispose()` on procedural geometries/materials/textures/render targets, `URL.revokeObjectURL` on sideloaded blobs, `AbortController` on fetch/SSE, `cancelAnimationFrame` / `clearInterval` / `clearTimeout`, pointer capture release, and Web Audio node/context teardown).
- Gate all physics deltas (`Math.min(delta, 0.05)`) and pause background loops on `document.hidden`, `reduced`, `optimised`, or `roomFocused`.

**Sources:** [Tests directory](../tests/), [Prop placement](../components/workbench/propPlacement.js), [Lens settings](../components/workbench/lensSettings.js).

## 18. Interactive pixel cat across 3D and 2D (`DeskCat`, `MonitorCat`, `/cat`)

One of the room's most intricate cross-renderer interactions is the pixel cat (`DeskCat` in 3D WebGL handing off seamlessly to `MonitorCat` inside the projected HTML desktop).

```mermaid
stateDiagram-v2
    [*] --> Sleeping: Desk right (at rest)
    Sleeping --> Waking: Click (Web Audio meow)
    Waking --> WalkToNotebook: Keyboard arc
    WalkToNotebook --> AtNotebook: meowPaw clip
    AtNotebook --> WalkToWindow: walkUp
    WalkToWindow --> OnWindowSill: jumpUpBack -> facingBack
    OnWindowSill --> ReturnJourney: Close window view
    ReturnJourney --> RunToUpliance: walkDownRight -> runRight -> longJumpRight
    RunToUpliance --> DeskRightIdle: lick -> jumpBackLeft
    DeskRightIdle --> InMonitor: longJumpToMonitor + deskcat:enter-monitor
    InMonitor --> MonitorCat: Landing -> licking -> sleeping / pet / swat mascot
```

### 3D sprite-sheet billboard (`DeskCat.js`)

- **Zero-reallocation single sprite sheet:** Loads `/images/cat/cat-sheet.png` (`1024 × 1792`, `8 × 14` grid of `128 × 128` cells) with `NearestFilter` and `generateMipmaps = false`. Each animation switches rows (`ROW_FROM_BOTTOM`) and frames (`col`) via `texture.repeat` and `texture.offset`, supporting horizontal mirroring (`repeat.x = -1 / 8`, `offset.x = (col + 1) / 8`) and skipping UV writes when `(anim, frame, flipX)` is unchanged.
- **Y-axis cylindrical billboarding:** Rotates only the inner `billboardRef` around Y (`Math.atan2(camX - sim.x, camZ - sim.z)`) whenever camera or cat XZ coordinates move, keeping the sprite crisp while standing vertically on desk surfaces.
- **Choreography & demand-loop pacing:** Only clickable while `sleeping` (displaying an `#e8c595` `EdgesGeometry` box on hover). Clicking emits a synthesized Web Audio meow (`triangle` oscillator gliding `520 → 760 → 440 Hz` through an `1100 Hz` bandpass filter), runs a multi-timing `WAKE_SEQUENCE`, steps over the keyboard along a sinusoidal arc (`keyboardArcY`), meows on the notebook, and leaps onto the window sill (`facingBack`). Once the visitor looks outside and closes the window (`outsideWasOpen` → `!outside`), the cat jumps back down, dashes across the desk (`RUN_SPEED_START = 1.45` accelerating to `3.65`), leaps onto the Upliance lid for a slow `lick`, returns to the desk edge, and long-jumps left onto the monitor edge, dispatching `deskcat:enter-monitor`. Demand-frameloop ticks slow to `620–650 ms` while idle/sleeping and `125 ms` while traversing, pausing when `outside`, `inMonitor`, `tourPaused`, or `document.hidden`; toggling `Optimise` while `inMonitor` resets a sleeping cat onto the desk. During the guided tour only (`holdOnUpliance`), `DeskCat` holds in `uplianceLick` while Upliance zooms in to show its starting two pages and resumes `jumpBackLeft` → `longJumpToMonitor` only after zooming out.

### Projected monitor handoff & mascot rivalry (`MonitorCat.js`, `/cat`)

When `deskcat:enter-monitor` fires, `MonitorCat` mounts inside `DesktopWorkspace` using crisp pixelated frame PNGs (`/images/cat/<anim>/<frame>.png`), glides down onto the taskbar (`left: 1010, bottom: 48`), licks, and curls into `sleeping` (with click-to-wake and click-to-pet random idle cycling). While awake or sleeping on the taskbar, it publishes `window.__monitorCatBounds`. When `DesktopMascot` approaches within `catBounds.left - 26` and dispatches `monitorcat:mascot-near`, `MonitorCat` runs `quickWakePunch` → `punchLeft`, emitting `monitorcat:punch-hit` at frame 3 so `DesktopMascot` recoils leftward (`justHit`), before running `REVERSE_SLEEP_SEQUENCE` back to sleep. Both interactions log semantic analytics (`cat_click`, `cat_in_monitor`). All 23 extracted sprite motions can be inspected independently at `/cat` (`pages/cat.js`) or inside the **Behind the Scenes** desktop app.

### Guided tour orchestration (`GuidedTourContext.js`, `tourEngine.mjs`, `GuidedTourOverlay.js`)

The homepage centered compass-star emblem button (bottom-centered on mobile, center-seam on desktop) queues entry against `AfterHoursPreload` and launches a pause-aware, check-gated tour of `/after-hours` (also reachable via `/after-hours?tour=1`, with `?tourDebug=1` or the compact code-icon button baked into the tour card opening a live state/event drawer). On mobile viewports (`<= 760px`), `.narrativeWrap` anchors to the bottom of the screen (`max-height: 36 dvh`, `transform: none`) with touch-sized `34 px` controls, and hides cleanly (`data-outside="true"`) during the exterior window view while portrait `windowBounds` (`±0.56` yaw) and portrait `lookOutside` framing keep the elevated trains and bridge visible:
- **Check-gated state machine & deferred non-tour assets:** Instead of advancing on blind fixed timers, `evaluateCheckGate` requires both `minDurationMs` and live readiness predicates (`screensReady`, `catState` milestones via `deskcat:state-change`, `cityReady`, `outsideArrived`, `uplianceArrived`, `desktop`, and mounted monitor window selectors), emitting `afterhours:tour:*` custom events and updating `window.__afterHoursTour`. While `tourActive` is `true`, user scroll/wheel zoom, room/desktop interactions, `#optimise-button`, the bottom-left `RoomHoverLabel` (`Drag to look around`) tip, non-tour 2021/2025 year features, `useStickyNotes` polling, `preloadAboutJourney`, and notebook doodle image fetching (`deferDoodles` in `Notebook.js`) are disabled/deferred until the tour finishes (`effectiveYear = '2026'`).
- **Tour-specific camera & prop choreography:** Waits behind the model-placement completion bar until `screensReady` settles before revealing the frosted mint-tinted glass tour card for its 3-second `3, 2, 1` countdown, starting the looping radio track (`radio-play` / `ensurePlaying`) right as the countdown hits `0`. The glass card bakes a slim progress bar and subtle icon-only Pause/Play (`Space`), Stop, and Code Debug buttons into its bottom strip (omitting redundant bottom titles and timestamps), while auto-hiding both the simulated cursor and resting `ThemeCursor`/native pointer cursor when idle and restoring the pointer immediately on pause or movement (and re-invalidating demand-rendered `Camera` + `DeskCat` timelines on resume). Wakes the cat, performs slow orbital zoom-in/out sweeps and a desk-lamp flick; sweeps the desk and hovers Upliance; zooms to `1.4×` in the 3D room to open/flip the notebook in place before calling `resetToHome({ zoomMultiplier: 1.2, azimuth: 0 })` to return straight-on facing center at `1.2×` prior to picking and flicking two paper balls (the second thrown forcefully toward center, with `PaperFlick` overlay suppressed), then interacts with and swings the suspended ceiling lamp (`toggleCeilingLight` + `kickLightRope`); pans and zooms right in the exterior window view (`lookOutside({ yaw: -0.22, pitch: -0.06, zoom: 0.72, rate: 1.15 })`) holding for 6+ seconds on the elevated metros and distant bridge before gliding toward the bottom-left exterior view (`lookOutside({ yaw: 0.22, pitch: -0.1, zoom: 0.56, rate: 1.45 })`) 2 seconds before exiting back to 3D; frames Upliance as soon as the cat lands there and slides the card smoothly to the right side at 20% narrower width from `upliance-focus` onward (keeping the left Upliance text and monitor shortcuts clear) while holding `uplianceLick` across the first two Upliance pages until camera zoom-out; then follows the cat into the monitor (where `MonitorCat` remains awake in `idleLoop` instead of sleeping during the active tour) to open **Projects** (smooth scrolling down) and **Credits**, zooming out back to the room 2 seconds after credits begin rolling before fading the tour overlay out cleanly.

**Sources:** [DeskCat](../components/workbench/DeskCat.js), [Desk cat states](../components/workbench/deskCatStates.mjs), [MonitorCat](../components/workbench/MonitorCat.js), [Cat preview page](../pages/cat.js), [BehindTheScenes](../components/workbench/BehindTheScenes.js), [DesktopMascot](../components/workbench/DesktopMascot.js), [GuidedTourContext](../components/GuidedTourContext.js), [Tour engine](../components/workbench/tourEngine.mjs), [Tour steps](../components/workbench/tourSteps.js), [Tour overlay](../components/workbench/GuidedTourOverlay.js).

## 19. Exterior world, spatial soundscape, and procedural traffic

Beyond the room window, `CityExterior` coordinates multiple layered world-space systems shared with the standalone `/city` studio (`CityStudio.js`, `CityControls.js`, `citySettings.js`):

### Sky, sun glare, rain shaders, and horizon backdrop

- **Year-tuned celestials & safe sun glare (`CityExterior.js`):** `2021` renders a 1-unit world-space sun with an ivory-to-gold halo and six warm camera-axis glare sprites (`SunGlare`) mounted only after `outsideArrived`. Three's built-in `Lensflare` is deliberately avoided because its framebuffer occlusion probe mis-interacts with the floating-point postprocessing target and produces cyan/magenta rings. `2025` floats four layered 2.5D parallax cloud formations (`rain-cloud-bank.webp`, `rain-cloud-wisp.webp`, stacking shadow, body, additive highlight, and underside sprites) plus single-draw-call GPU shader rain (`rainMaterial.js`)—76 clipped streaks and pulsing gravity-slip trickle drops on the interior window glass (`CozyRoom`) paired with 220 cylindrical-billboarded 3D exterior streaks (`CityRain`) mounted after `outsideArrived`. `2026` renders an alpha-cut `CrescentMoon` and `NightStars` (340 seeded points with twinkling vertex shader, horizon fade, and moon occlusion check).
- **Far skyline & beacons (`CityBackdrop.js`):** Adds a `CanvasTexture` horizon haze plane (`renderOrder={-2}`) transparent at the top so `NightStars` and `CrescentMoon` remain clear, plus 9 instanced far skyscrapers (`renderOrder={1}`) with rooftop masts and HDR blooming red beacons (`toneMapped={false}`, `AdditiveBlending`) in front of the stars.

### Configurable arc-bent viaducts & multi-track trains (`CityTrain.js`)

`CityTrain` loads `/models/train/optimized.gltf` once (`696,904` bytes total, `17,102` tris, `1024px` WebP map), strips wide ground shadow-catcher triangles from the viaduct (`bakeTrackGeometry`), merges configurable segment counts (`mergeTrackSegments`), and bends both viaducts and trains smoothly along circular arcs in the vertex shader (`applyArcBendShader` via `onBeforeCompile`, rotating both vertex positions and `objectNormal` by `bendAngle = z * uCurvature` and extending bridge pillars downward with `uPillarExtend`). Trains oscillate along arc length `s` with smooth station dwell (`tanh(2.2 * sin(phase)) / tanh(2.2)`), toggle nose headlight cones (`BEAM_VERTEX`/`BEAM_FRAGMENT`) and taillights on direction reversal, borrow pre-allocated pooled `pointLight`s (`trainLightPool`), pause automatically via `IntersectionObserver` + `document.hidden`, and publish normalized velocity/world position telemetry (`trainTelemetryRef`) every frame.

### Distant bridge, 6 procedural vehicle classes, & synthesized horns/dogs (`DistantBridge.js`, `bridgeVehicles.js`, `pages/cars.js`)

- **Zero-asset procedural vehicles (`bridgeVehicles.js`):** Builds six distinct silhouettes—**Sedan**, **SUV**, **Box Truck**, **Sports Coupe**, **Hatchback**, and **City Bus**—entirely in code using `ExtrudeGeometry`, `CylinderGeometry`, and `mergeGeometries` deformed by `taperGeometry` (inward cabin tumblehome and tapered nose/tail). Each vehicle is split into three instanced draw batches per type: metallic-palette `bodyGeom` (per-instance colors), true-color vertex-tinted `trimGeom` (5-spoke alloy rims with brake cavities, interiors/dash/seats, grilles, wipers, door seams/handles, twin exhausts), and smoked `glassGeom` (`#334d6e`, `opacity: 0.72`). All vehicles can be inspected up close at `/cars` (`pages/cars.js`) and inside **Behind the Scenes**.
- **Car-following simulation & Web Audio (`DistantBridge.js`):** Vehicles travel along `/models/bridge/bridge.gltf` (`bridge.bin` + tapered additive pole-light sprites) under a per-lane car-following model (`gap < minGap * 2.4` matches leading speed; close tailgating triggers double-pulse headlight flashes and synthesized dual-tone sawtooth horns routed through air-absorption bandpass/lowpass filters and a `0.24 s` delayed city echo). Inside the room (`roomMuffled`), horns switch to deeper muffled filters (`440 Hz` low-pass) alongside periodic randomized distant dog barks (`/audio/ambient/dog-bark-1.mp3`, `dog-bark-2.mp3`, low-passed at `260 Hz` inside vs full-band outside).

### Spatial Web Audio soundscape (`AmbientSoundscape.js`)

`AmbientSoundscape` initializes after `cityReady` and drives spatialized audio from `trainTelemetryRef` at ~20 Hz (`0.05 s` accumulator):
- `metro-real.mp3` feeds two independent train channels (`metro1`, `metro2`), dynamically starting/stopping bounded `BufferSource` loop segments for departure (`leave`, `pathPct` 8–30%) and arrival (`arrive`, `pathPct` 72–93%) plus a bandpass-filtered (`1250 Hz`) white-noise steam burst at `triggerPct = 93`. (`city.wav` ambient bed is supported in code and currently turned off at volume `0`.)
- Each channel computes camera-gaze alignment (`((dot + 1) * 0.5) ^ 1.2`), distance rolloff, FOV zoom boost (`45 / fov`), dominance scaling, and `StereoPannerNode` left/right panning, routed through a shared window `lowpass` filter (`420 Hz` inside → `18,000 Hz` outside). When `!outside`, ambient gain fades out cleanly, and `document.hidden` mutes master gain and immediately cleans up active train cuts so sound never drifts or leaks across tabs.

**Sources:** [CityExterior](../components/workbench/CityExterior.js), [NightEffects](../components/workbench/NightEffects.js), [CityBackdrop](../components/workbench/CityBackdrop.js), [CityTrain](../components/workbench/CityTrain.js), [Rain shader](../components/workbench/rainMaterial.js), [DistantBridge](../components/workbench/DistantBridge.js), [Bridge audio](../components/workbench/bridgeAudio.js), [Procedural vehicles](../components/workbench/bridgeVehicles.js), [Cars inspector](../pages/cars.js), [AmbientSoundscape](../components/workbench/AmbientSoundscape.js), [City settings](../components/workbench/citySettings.js), [CityStudio](../components/workbench/CityStudio.js).

## 20. Synchronized timeline and physical room

`ProductWorkbench` owns the committed `roomYear` (`2026` initially) and passes `roomYear` + `onRequestYear` into `AboutJourney`, while `roomYears.mjs` acts as the single manifest gating mounted 3D objects, keyboard cycle lists (`availableRoomObjects`), and registered room actions (`registerRoomAction`). Requesting a year triggers a monitor-preserving near-black room cover (`340 ms` darken → commit at peak darkness + `120 ms` hold → `600 ms` reveal, or immediate under reduced motion) without unmounting the Canvas, camera, or open About Me app. Ephemeral states (paper aiming, thrown flight, worn glasses, open physical focus, active celebrations) reset cleanly, and entering `2021` fades radio audio over `~520 ms` before hiding the radio while preserving notebook `localStorage` and sticky-note data.

| Layer | 2021 (`College room`) | 2025 (`Graduation room`) | 2026 (`Current room`) |
| --- | --- | --- | --- |
| Persistent core | Room shell, desk, drawers, window, notebook, toggleable desk lamp, monitor/computer, chair, keyboard | Same core | Same core |
| Active period props | Sunrise shared 3D city & horizon backdrop; interior daylight tint | Shared radio & plant; overcast rainy city, layered 2.5D parallax clouds, window glass streaks/droplets & 3D rain; desk & wall **Sticky Notes** (`MongoDB`) | Night city, crescent moon, stars, far beacons, multi-track trains, distant bridge + traffic; **WORK / BUILD** ceiling projector (live `/api/github-activity` 12-week heatmap, draggable spring return); **Ceiling Light**, **Upliance**, **DeskGlasses** (4 lenses), **PaperPile & Hoop**, **PhotoFrame**, **Fireflies**, **DustMotes**, **DeskCat** |
| About Me screen | 2021 pixel room + archived early portfolio iframe + 5′2″ mark | 2025 pixel room + legacy portfolio iframe + sticky-pad/wall-note sync + 5′4″ mark | 2026 pixel room + `/simple` iframe with 2026 side notes + live 2D/3D ceiling rope & projector drag + 5′6″ mark |

**Sources:** [Room year manifest](../components/workbench/roomYears.mjs), [AboutJourney](../components/workbench/AboutJourney.js), [PixelDeskScene](../components/workbench/PixelDeskScene.js), [ProductWorkbench](../components/workbench/ProductWorkbench.js), [WorkbenchScene](../components/workbench/WorkbenchScene.js), [CozyRoom](../components/workbench/CozyRoom.js), [WorkBuildBoard](../components/workbench/WorkBuildBoard.js), [Notebook pages](../components/workbench/notebookPages.js).

## 21. Performance engineering and live GPU benchmarking

The `perf/after-hours-optimization` optimization pass documented in [PERFORMANCE_FINDINGS.md](../PERFORMANCE_FINDINGS.md) and [BENCHMARK_COMPARISON.md](../BENCHMARK_COMPARISON.md) built an automated Playwright + Chromium WebGL instrumentation harness (`scripts/benchmark-compare.mjs` + `scripts/benchmark-hud.js`). The HUD script monkey-patches `WebGLRenderingContext` / `WebGL2RenderingContext` (`drawElements`, `drawArrays`, instanced draws, `bindFramebuffer`, `texImage2D`) and `PerformanceObserver('longtask')` before app boot to compare `main` vs optimized production builds side-by-side across an identical 22-second tour (`/` preload → `/after-hours` → camera drag → Upliance hover → window look/zoom → notebook flip).

### Key asset, bundle, and runtime improvements recorded

- **Bundle code-splitting & HTTP caching (`DesktopWorkspace.js`, `ProductWorkbench.js`, `next.config.js`):** Lazy-loaded secondary overlays (`GlassesOverlay`, `PaperFlick`) and desktop apps via `next/dynamic(..., { ssr: false })`, reducing `/after-hours` **First Load JS from `333 kB` to `131 kB` (`-60.7%`)**. Added immutable `Cache-Control` headers (`max-age=31536000`) for `/_next/static/*` and `/fonts/*`, and week-long SWR headers (`max-age=604800, stale-while-revalidate=2592000`) for `/models/*`, `/images/*`, `/audio/*`, and `/videos/*`.
- **3D & 2D asset compression (`optimize-upliance.mjs`, `optimize-city.cjs`, `optimize-room.cjs`):** Applied Meshopt (`EXT_meshopt_compression`), geometry decimation, lossless/lossy WebP texture downscaling (renormalizing downsampled tangent-space normal maps), and dead asset removal (`50,505,788` bytes removed including retired `subway/` and duplicate PNGs), cutting total `public/` repository footprint from `112.3 MB` to `57.9 MB` (`-48.5%`).

### Measured comparison summary (`BENCHMARK_COMPARISON.md` / `PERFORMANCE_FINDINGS.md`)

*(Measured Dec 10–11, 2026 on local `next start` builds in headed Chromium `1440×900`, `ANGLE AMD Radeon(TM) Graphics D3D11`, fresh clean cache per run.)*

| Metric | Baseline (`main`) | Optimized | Measured Change |
| --- | --- | --- | --- |
| Total Network Transferred | `20.85 MB` | `5.49 MB` | **-73.7%** |
| `/after-hours` First Load JS | `333 kB` | `131 kB` | **-60.7%** |
| Avg FPS / 1% Low FPS (22s active tour) | `23.8 / 11.2 FPS` | `30.0 / 15.6 FPS` | **+26.1% avg · +39.3% 1% low** |
| Dropped Frames (`>50 ms`) | `183` | `12` | **-93.4%** |
| Avg Draw Calls / WebGL Frame | `776.3` | `280.6` | **-63.9%** |
| Avg Triangles / WebGL Frame | `1,003,606` | `198,140` | **-80.3%** |
| Texture Uploads (`texImage2D`) | `74.97 MB` | `31.31 MB` | **-58.2%** |
| Load-Phase Long Tasks (`>50 ms`) | `22,641 ms` | `12,236 ms` | **-46.0%** |
| JS Heap at End | `91.6 MB` | `58.3 MB` | **-36.4%** |

**Sources:** [Performance findings report](../PERFORMANCE_FINDINGS.md), [Benchmark comparison report](../BENCHMARK_COMPARISON.md), [Benchmark runner](../scripts/benchmark-compare.mjs), [WebGL HUD probe](../scripts/benchmark-hud.js), [Next.js config](../next.config.js), [City optimizer](../scripts/optimize-city.cjs), [Room optimizer](../scripts/optimize-room.cjs).
