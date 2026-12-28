# Monitor asset
“Computer Screen” by Kenney. Public Domain (CC0).
Source: https://poly.pizza/m/V5Qo141OcB
License: https://creativecommons.org/publicdomain/zero/1.0/
Downloaded 2026-10-23. Original GLB retained; custom screen overlay added in code.

## Desk lamp

“Desk Lamp” by Grab3D, CC0-1.0.
Source: https://grab3d.com/models/furniture/desk-lamp/
Original GLB retained; scaled and positioned in the scene, with runtime bulb emission and lighting toggles.
See `desk-lamp-LICENSE.txt`.

## Keyboard

“Keyboard” by thethieme, CC BY 4.0.
Source: https://sketchfab.com/3d-models/keyboard-cc7e7ed38d9a469ea499893295bc767a
Author: https://sketchfab.com/thethieme
License: https://creativecommons.org/licenses/by/4.0/
Original glTF, binary, and textures retained in `keyboard/`; scaled and positioned in the scene. Static prop, without interactions. Original license: `keyboard/license.txt`. Visitor-facing credit appears below the preview.

## Subway (removed)

Earlier builds included “Lowpoly Berlin U-bahn Station” by n-malmberg (CC BY 4.0, https://sketchfab.com/3d-models/lowpoly-berlin-u-bahn-station-2a02d3f2eccf4cd29bbaa1348787395e). The `public/models/subway/` files were removed during asset optimization; the current exterior is the night city, elevated trains, and distant bridge.

## Chair

“Rustic chair” by Araon, CC BY 4.0.
Source: https://sketchfab.com/3d-models/rustic-chair-77afa26a76614fc2b8ed845024af0b58
Author: https://sketchfab.com/araon
License: https://creativecommons.org/licenses/by/4.0/
Original download preserved in `chair/`. `runtime.gltf` approximates legacy specular/glossiness materials with metallic=0, roughness=0.8 and the original diffuse, normal and occlusion maps. Scaled, centered, and rotated to face the desk.

## Night city — current window exterior

“Low Poly Night City Building Skyline” by 99.Miles, CC BY 4.0.
Source: https://sketchfab.com/3d-models/low-poly-night-city-building-skyline-b0035b8713b048bb8ddf311ee67c28c8
Author: https://sketchfab.com/99.Miles
License: https://creativecommons.org/licenses/by/4.0/
Original glTF, binary, textures, and license retained in `city/`. Geometry normalized to a 20-unit maximum dimension and centered, then positioned/scaled/rotated using scene settings. Original PBR materials preserved; emission adjustable. Replaces the subway at runtime. Runtime uses `city/optimized.gltf`: 1536px WebP color and emissive maps (quality 80/85), with 512px lossless WebP normal, roughness/metallic and clearcoat maps. Resized normals are renormalized. Rebuild using `scripts/optimize-city.cjs` with Sharp available. Original assets remain unchanged. Note: if `city/optimized.gltf` or its referenced files change, update `KNOWN_CITY_ASSET_BYTES` in `components/workbench/cityLoadProgress.mjs` (LF bytes) so `tests/city-shutter.test.mjs` stays accurate.

## Distant bridge

“Bridge” by Maxim Samsonkin, CC BY 4.0.
Source: https://sketchfab.com/3d-models/bridge-346220b3831141a19bd8911bdbb823f4
Author: https://sketchfab.com/Maximus159
License: https://creativecommons.org/licenses/by/4.0/ (`bridge/license.txt`).
Used by `components/workbench/DistantBridge.js` alongside procedural multi-class vehicles from `components/workbench/bridgeVehicles.js`.

## Elevated train

“superconductor train concept WIP” by 3DHaupt, CC BY-NC 4.0 (non-commercial).
Source: https://sketchfab.com/3d-models/superconductor-train-concept-wip-7ZA2tOVNoMbYbll27zJ0RWsMdxC
Author: https://sketchfab.com/dennish2010
License: https://creativecommons.org/licenses/by-nc/4.0/ (`train/license.txt`).
Runtime uses `train/optimized.gltf` (Meshopt compressed with 1024px WebP color map), loaded by `CityGLTFLoader` in `components/workbench/CityTrain.js` with arc-bend vertex shader deformation. Note: if `train/optimized.*` changes, update `KNOWN_CITY_ASSET_BYTES` in `components/workbench/cityLoadProgress.mjs`.

## Radio

“Iskra-Unitra RM 312 Radio” by thecalcman, Sketchfab Standard License.
Source: https://sketchfab.com/3d-models/iskra-unitra-rm-312-radio-384de87761704f848127e8b4460c97e3
Author: https://sketchfab.com/calcman
License: https://sketchfab.com/licenses
User-provided download retained in `radio/`, including its license. Geometry preserved; optimized textures loaded at runtime. Placed in front of the lamp, with click-to-play/pause user-provided audio.

## Aircraft (retired from live room)

“Lowpoly AC-130” by SIpriv, CC BY 4.0.
Source: https://sketchfab.com/3d-models/lowpoly-ac-130-63238efa8edd4c5ca518cf8fa7f49747
Author: https://sketchfab.com/S1Priv
License: https://creativecommons.org/licenses/by/4.0/
Files remain in `plane/` for reference; `FlyingPlane.js` is no longer mounted in `WorkbenchScene.js` or preloaded by `PreloadAssets.js`.

## Firefly

“Lowpoly Firefly” by Caledhril, CC BY 4.0.
Source: https://sketchfab.com/3d-models/lowpoly-firefly-5effa6605b5545f2915da8b8fff8fa48
Author: https://sketchfab.com/caledhril_01
License: https://creativecommons.org/licenses/by/4.0/ (`firefly/license.txt`).
Runtime uses `firefly/optimized.gltf` (rigged skeleton cloned 3× via `SkeletonUtils.clone` in `components/workbench/Fireflies.js`).

## Basketball hoop

“Basketball Hoop” by President1990, CC BY 4.0.
Source: https://sketchfab.com/3d-models/basketball-hoop-d5e0f44a6ddd4bb792ec085110f99f28
Author: https://sketchfab.com/President1990
License: https://creativecommons.org/licenses/by/4.0/ (`basketball-hoop/license.txt`).
Loaded via `RoomGLTFLoader` in `components/workbench/BasketballHoop.js` with swept backboard, rim collision, and downward score detection.

### Rhyzome Plant
- Source: https://sketchfab.com/3d-models/rhyzome-plant-7191a1b935ac452987866573713e4da5
- Author: Blizzy (https://sketchfab.com/jeffbas)
- License: CC BY 4.0; original license retained in `plant/license.txt`.
- Original geometry and textures; normalized and positioned on the floor to the left of the desk at `[-6.65, -4.8, 0.2]`.

### Bar Ceiling Light - 2048px²
- Source: https://sketchfab.com/3d-models/bar-ceiling-light-2048px2-2ba27702aabe4d37822956a2b7bf43d8
- Author: Mark Peters (https://sketchfab.com/mark-peters)
- License: CC BY 4.0; original license retained in `ceiling-light/license.txt`.
- Suspended above the right side of the desk, with modified bulb emission and toggleable warm lighting. Fixture lowered into the room framing: anchor Y=7.2, ceiling Y=24. The cord and ceiling cap remain connected.

## Optimized room textures

Plant, ceiling light, chair, radio, and keyboard load their own `optimized.gltf` manifests. Color textures use WebP quality 85 at up to 1024px, with full-quality alpha; data maps use lossless WebP at up to 512px. Normal vectors are renormalized after resizing. Geometry and material settings are unchanged, and original assets and licenses remain available. Run `scripts/optimize-room.cjs` with Sharp available to regenerate these textures. Both preloading and scene components use `RoomGLTFLoader` with the optimized manifests.

## Upliance appliance

User-provided Autodesk OBJ/MTL: `Upliance Gen ll Assembly v29`, with originals retained outside the repo (not shipped with the website). `upliance/interactive.glb` preserves the assembly and supplied material colors, approximates metal roughness, removes unused UVs, consolidates flat-color material splits into normalized `COLOR_0` vertex colors under shared PBR materials, simplifies geometry, and applies `EXT_meshopt_compression` (decoded via `RoomGLTFLoader` / Three.js `MeshoptDecoder`). Reduced from ~1,946,197 triangles (~240 MB OBJ) to `186,504` (4.49 MB) in pass 1, then consolidated to **`32,728` triangles / `616,084` bytes / `6` primitives** in pass 2. Named body, lid assembly, light guides and screen nodes are retained for interaction. Rendered as a hover-activated appliance on the stool to the right of the desk; final position `[6.61, -1.36, -0.17]`, rotation `0°`, scale `0.79`.

Rebuild with `scripts/optimize-upliance.mjs INPUT.obj TOOL_DIRECTORY`; the temporary tool directory needs `@gltf-transform/core`, `@gltf-transform/functions`, `@gltf-transform/extensions`, and `meshoptimizer`. Original OBJ and matching MTL must be alongside one another.

## Pascal soft toy

“Pascal” by Nordban, CC BY-NC 4.0 (non-commercial).
Source: https://sketchfab.com/3d-models/pascal-bc8582ae72e24ae6a30816ea452f50a0
Author: https://sketchfab.com/Nordban
License: https://creativecommons.org/licenses/by-nc/4.0/
Original files and license retained in `pascal/`. Runtime uses `pascal/optimized.gltf`, with WebP color textures at up to 1024px and lossless data maps at up to 512px. Normal vectors renormalized after resizing. Approximately 2.92 MB reduced to 1.03 MB; geometry preserved. Static toy placed beside the desk lamp at `[-4.02, -1.53, -1.11]`, rotation `-31°`, scale `1`. Rebuild using `scripts/optimize-room.cjs pascal` with Sharp available.

## Wooden stool

“wooden stool” by diana_ver, CC BY 4.0.
Source: https://sketchfab.com/3d-models/wooden-stool-79847abac75a4211a4f072c45516fbea
Author: https://sketchfab.com/diana_ver
License: https://creativecommons.org/licenses/by/4.0/
Originals and license retained in `stool/`. Runtime `optimized.gltf` uses 1024px WebP color and 512px lossless WebP data maps, with renormalized normals. Payload reduced from 7.70 MB to 0.56 MB; original geometry preserved in the asset, with a runtime deformation to extend the legs 30% while retaining the seat size. Regenerate with `scripts/optimize-room.cjs stool` with Sharp available. Initial height is 2.4 scene units, before the 30% leg extension. Final position `[6.53, -4.8, 0.13]`, rotation `0°`, scale `1.12`. Temporary placement controls have been removed.

The upliance lid opens and blue LEDs/display fade on together on hover, reversing on pointer exit; click/tap focuses its physical display to show upliance work pages, keeping the appliance awake while focused. The original lid pieces move as one assembly around a presentation pivot. The SVG cooking screen is drawn from the supplied reference, not a live recipe or appliance backend. Runtime screen geometry follows the measured CAD panel plane. Work pages use a generated canvas texture; controls are projected onto the screen edges and appear after camera arrival. LED segments are instanced in one draw call. The former static `upliance/model.glb` was removed from the repo.

## Paper ball

“Paper Ball (HN Renovated/Hello Neighbor Renovate” by TheodorePeterson, CC BY 4.0.
Source: https://sketchfab.com/3d-models/paper-ball-hn-renovatedhello-neighbor-renovate-f797c9190a0548c980ce360e6edfebc3
Author: https://sketchfab.com/FamilyMasters246
License: https://creativecommons.org/licenses/by/4.0/
User-provided download retained in `paper-ball/`, including the original license, glTF, binary, base color and normal textures. Original geometry and materials preserved; centered and scaled to a 0.48-unit maximum dimension at runtime. Used for both flick aiming and thrown balls. Visitor-facing attribution appears in Asset credits.

## Rendering quality

In full-quality mode, `NightEffects` allocates a `HalfFloatType` render target with native WebGL2 MSAA (up to `4×` samples) and only falls back to `SMAAPass` after `OutputPass` when `maxSamples === 0`. A lightweight sharpen/contrast/vignette/dither pass runs after `OutputPass`, and render-space lens passes instantiate lazily on first wear. The normal room renders at DPR `1`; notebook, Upliance, and WORK / BUILD projector close-ups and `/city` cap at `Math.min(1.5, devicePixelRatio)`. `DynamicMotionDpr` steps internal DPR down to `0.75` during camera motion if active FPS is not consistently above `25`. The uncapped Optimise profile bypasses that composer, shadows, and MSAA, pauses decorative background motion/lights, and adaptively lowers room DPR from `1` only during sustained active-frame pressure. The perspective-projected HTML desktop is outside this pipeline; a thin CSS mask smooths only its perimeter. These changes do not alter model geometry or source licensing.
