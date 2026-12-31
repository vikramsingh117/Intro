# Vikram Singh — portfolio

Two experiences in one Next.js app: a readable **Simple** portfolio and **After Hours**, an interactive cozy 3D workspace. The homepage offers both, with a lightweight SVG illustration matching the room.

## Development

Use Node.js 22 (declared in `package.json`, `Dockerfile`, and `vercel.json`). See `AGENTS.md` for a quick codebase map, architecture invariants, and task-to-file index.

```sh
npm ci
cp .env.example .env.local   # fill in optional server-only keys
npm run dev
```

Open http://localhost:3000. Optional explicit binding: `npm run dev -- -H 127.0.0.1 -p 3000`.
Run `npm run lint` for ESLint checks and `npm test` for the 19 pure-Node test suites in `tests/` (63 tests). Historically, the owner prefers minimal/focused automated tests and handles visual/browser review personally.
Stop the dev server before `npm run build`; both use `.next`. Then `npm start` serves the build.

Before handing off a change, review the intended diff and run `git diff --check`. Keep approved visual tuning as named source constants or manifest data, remove temporary controls once values are accepted, and state plainly when browser verification has not been performed.

## Routes and loading

- `/`: experience chooser; Simple loads first, then the room code and core assets (`CORE_ASSET_COUNT = 7`) preload.
- `/simple`: résumé, selected projects, career timeline, contributions, and assistant.
- `/after-hours`: fullscreen 3D room. *(The legacy `/workbench` alias was removed.)*
- `/city`: standalone exterior city lighting and skyline studio.
- `/cars`: standalone procedural 3D bridge vehicle inspector.
- `/cat`: sprite motion preview page for the 23 pixel cat motions from `public/images/cat/`.
- `/after-hours?tour=1`: auto-launches the guided tour (`?tourDebug=1` opens its debug inspector).
- `/api/about`: assistant metadata/prompt (GET) and streaming SSE endpoint (POST).
- `/api/photos`: retained gallery API endpoint (the desktop shortcut and `Photos.js` UI were removed).
- `/api/github-activity`: GitHub contribution heatmap feed for the `WorkBuildBoard` projector.
- `/api/visit`: production-only visit, interaction and duration recording.
- `/api/admin/session` & `/api/admin/data`: scrypt-authenticated, read-only MongoDB console endpoints for the Terminal `sudo` admin browser.
- `/privacy`: visitor data collection and notification disclosure.

The After Hours card fills as entry-critical model/texture loader groups complete (`CORE_ASSET_COUNT = 7`; secondary models warm during idle time via `warmSecondaryAssets()`, not byte-level progress). There is no loading/ready notification popup. Clicking it while loading enters automatically when ready. Entry zooms into the preview, fades through black, then reveals the rendered room. A centered **Guided Tour** emblem button on `/` (desktop and mobile) shares the same preload gate (displaying a circular progress ring and auto-entering when ready) to launch an interactive tour of `/after-hours`. On mobile, the tour narrative card docks to the bottom and hides during the outside window view so trains and city stay unobstructed. The mobile recommended label does not affect card alignment. The static monitor fallback illustration is `public/images/workbench-about-pixel.svg` and does not require WebGL.

## After Hours

React Three Fiber and Three.js render the room. Click the monitor, notebook, or window for smooth camera transitions; orbit the main room and use limited look-around at the window. Touch, pinch zoom, reduced motion, and mobile monitor layouts are supported.

- Rewind: minimal switcher inside the projected desktop displaying the 2021, 2025, and 2026 (`/simple`) portfolio webpages. *(The former My Journey pixel room, `?pixel-editor=1` layout editor, timeline sync, 2021/2025 notebook pages, and shared wall notes were removed.)*

`FirstRoomFrame` reveals the room immediately once its initial shell & luminous 3D wireframe `ModelBoundaryBox` outlines render (avoiding a long black curtain while shaders/models mount), gating progressive model waves (`150 ms` after frame 1 paints) under a strong progressive blur (`18 px` → `0 px`) that clears as `roomLoadProgress` reaches `100%` alongside a centered cardless pixel progress rail (`loaded/total` count and smooth sweep, hiding the projected HTML monitor, workspace label, FPS meter, Home link, hover tip, Optimise controls/popup, and tour card until all models finish placing). `NightEffects` postprocessing mounts after `screensReady`, and the exterior `CityExterior` (`CitySkyline`, `DistantBridge`, `CityBackdrop`, `CelestialBody`, and `TRAIN_MODEL_URL`) stays unmounted until `cityLoadAllowed` (`180 ms` + idle after `screensReady`), while `AfterHoursPreload` pre-warms Wave 1–2 `secondaryModels` during idle time on `/` and `/simple`.
- Monitor: persistent projected HTML desktop with My Work, Rewind, Projects, AI Assistant, Terminal, Task Manager, Behind the Scenes (BTS, housing the Build Log performance video & metrics at the top), GitHub (whose Live profile action opens the projector's GitHub detail), LeetCode (600 solved, Python3), Credits, and LinkedIn link. *(The standalone desktop `Photos`, `Build Log`, and `Email` shortcuts were removed; `/api/photos` remains active.)* Windows drag, resize, minimize, maximize, and close. Portrait mobile steps the monitor camera back (`1.56×` distance scale) for extra usable width, pairs a slim `48 px` top bar with a full-width `66 px` taskbar and full-height windows, and keeps `MonitorCat` scaled and positioned inside the visible workspace. Monitor, outside, notebook, projector, and Upliance focus views share an all-caps, borderless monospace `← BACK TO DESK` control. Desktop right-click offers refresh and app shortcuts.
- Terminal: simulated Linux commands, session-only files, history and completion; `sudo`, `top`, `ps`, `df`, and `free` are simulated. On first open it types `tree` and displays the directory output before handing control to the user; typing `adminview` directly also prints the visitor activity log. App snapshots use actual open desktop windows; CPU/RAM figures are not invented. No host shell or network access.
- Notebook: rough product notes, recursion/pseudocode and ~600 LeetCode problems, agent-harness learning doodles; animated opening/page turns and locally saved page state.
- Atmosphere: full 3D city with emissive materials, fog, and exterior lights. Behind the foreground skyline, `CityBackdrop` adds a transparent-top horizon haze plane and left-side distant skyscraper silhouettes with rooftop masts and blooming beacons (rendered in front of `NightStars`), while `DistantBridge` and `bridgeVehicles` place a 3D bridge with tapered pole lights and procedural multi-type traffic (sedans, SUVs, box trucks, coupes, hatchbacks, and buses with tapered non-cubical bodies, two-tone secondary accents, smoked windshields, 5-spoke rims, forward-cast headlight beams, backlights, car-following, headlight flashing, and synthesized distant/muffled car horns). `/cars` provides a standalone OrbitControls vehicle inspection page. Window zoom extends up to `2.85×`. The 2026 sky uses an illuminated crescent moon with a restrained cool halo.
- Drawer: opens to reveal glasses; putting them on blurs the lens regions while preserving room exploration.
- Props: chair, keyboard, plant left of the desk, Pascal beside the lamp, and the upliance on a stool to the right; the Work / Build projector cycles through its 4 tiles every 10 seconds in 3D view (returning to the main board between picks) and plays the switch static click when toggled. Hovering the upliance opens its real lid assembly, fades on blue jar LEDs, and wakes a reference-inspired cooking display; leaving closes it and switches it off. Click/tap zooms to work pages on its physical display: overview, upliance app, upliance mobile app, and internal tool orchestrator. Plain arrows and × appear inside the screen after zooming; clicking outside or Escape also returns to the desk. The screen is a visual demo, not live device control. Stool legs are 30% longer; ceiling light is positioned to remain in the room view. Final coordinates live in `components/workbench/propPlacement.js`; temporary placement sliders/storage are removed.
- Desk & monitor cat (`components/workbench/DeskCat.js`, `components/workbench/deskCatStates.mjs`, `components/workbench/MonitorCat.js`): an unlit `NearestFilter` Y-billboard pixel cat starts sleeping to the right of the keyboard (with an `#e8c595` hover boundary box only while asleep). Clicking wakes it up with a stretch, then walks over the keyboard to sit on the notebook (meowing with paw), walks to the back of the desk and jumps onto the window sill (`facingBack`). When the visitor returns from the window view, it jumps down (`jumpDownFront`), walks diagonally forward-right in front of the monitor (`walkDownRight`), accelerates across the desk (`runRight`), leaps onto the upliance (`longJumpRight`) for a slow `lick`, jumps back left to the desk edge, idles, and long-jumps left into the projected HTML monitor (`MonitorCat`) to lick, sleep, wake on click, and swat (`punchLeft`) the `DesktopMascot` if it approaches within range. `/cat` previews all 23 extracted sprite motions.
- Guided tour (`components/GuidedTourContext.js`, `components/workbench/tourEngine.mjs`, `components/workbench/tourSteps.js`, `components/workbench/GuidedTourOverlay.js`): launched on both desktop and mobile from the compass-star emblem on `/` (or `/after-hours?tour=1`; `?tourDebug=1` opens the debug inspector; mobile docks the narrative card to the bottom of the screen, widens portrait outside-view yaw to `±0.56`, and hides the card during `outside` view so the trains and city stay unobstructed). Each step waits on real readiness checks and emits `afterhours:tour:*` events inside a single frosted theme-tinted glass info card combining a compact progress bar with small baked-in Pause/Play (`Space`), Stop, and Code Debug icon controls while hiding both the simulated cursor and resting pointer cursor when idle (and restoring the pointer immediately when paused or moved). While the tour is active, 2021/2025 year transitions, 2025 wall-note fetches, `AboutJourney` preloads, notebook doodle image fetching (`deferDoodles`), and the bottom-left `"Drag to look around"` tip wait or hide until the tour ends so only active 2026 tour visuals render. The tour waits cleanly behind the completion bar until models are placed, counts down `3, 2, 1`, starts playing the radio music as the countdown hits `0`, wakes the cat, runs slow orbital zooms and a desk lamp flick, hovers Upliance, settles at `1.4×` in the 3D room view to open and flip the notebook before returning smoothly to centered `1.2×` (`resetToHome`) to flick two paper balls (the second forcefully toward center, with `PaperFlick` UI suppressed), interacts with the ceiling light and its Verlet rope physics (`kickLightRope`) right after the throws, enters the window to pan/zoom right onto the elevated metros and distant bridge for 6+ seconds and then focus smoothly toward the bottom-left area 2 seconds before returning to 3D, frames the cat's leap onto Upliance, slides the card smoothly to the right side at 20% narrower width while zooming into the first two Upliance pages and holding the cat on Upliance (`holdOnUpliance`, tour-only) until zooming out releases the cat to continue into the monitor (where `MonitorCat` remains awake in `idleLoop` rather than sleeping during the guide), and concludes by opening **Projects** and **Credits**, zooming back out into the room 2 seconds after the credits start rolling, and fading away cleanly as the credits keep playing.

Both portfolios have themed Home links; the room link hides while a view is focused. Browser Back exits that view before navigating away. Mobile horizontal orbit is bounded from -0.3 to 1.15 radians, balancing upliance visibility against the window wall.

In full-quality mode, `NightEffects` uses a `HalfFloatType` render target with native WebGL2 MSAA (up to `4×` samples), falling back to `SMAAPass` after bloom and `OutputPass` only when `maxSamples === 0`, followed by a lightweight sharpen/contrast/vignette/dither pass. The projected HTML desktop sits outside WebGL, so its perimeter uses a separate approximately one-display-pixel mask. The normal room renders at DPR `1`, while the notebook, Upliance, and WORK / BUILD projection close-ups and the standalone `/city` studio cap at `Math.min(1.5, devicePixelRatio)`. `DynamicMotionDpr` steps internal DPR down to `0.75` during camera movement if active FPS is not consistently above `25`. Optimise is an uncapped performance profile: it disables postprocessing, shadows, MSAA, and nonessential background motion/lights, starts all room views at DPR `1`, and adaptively lowers DPR only during sustained active-frame pressure. Social sharing metadata uses the supplied screenshot in `public/images/portfolio-social.png`.

## Environment and assistant knowledge

Copy `.env.example` to untracked `.env.local`, set server-only variables, then restart the server:

| Variable | Purpose |
| --- | --- |
| `GEMINI_KEY` or `GEMINI_API_KEY` | Generated assistant replies |
| `GEMINI_MODEL` | Optional override; current code default is `gemini-3.1-flash-lite` |
| `MONGODB_URI` | Photos and visitor analytics database connection |
| `MONGODB_DB` | Database name, currently `Portfolio` (case-sensitive) |
| `NTFY_PHOTO_TOPIC` | Server-only ntfy topic for photos, India visits, and completed chats |
| `ADMIN_PASSWORD_HASH` | Terminal `sudo` admin console hash (`salt:scrypt-64-byte-hex`) |
| `ADMIN_SESSION_SECRET` | Random signing secret for 15-min HMAC-signed admin session cookies |

Never use `NEXT_PUBLIC` for these credentials. Configure them separately on the deployment host.

The assistant combines `lib/profile.js` and `lib/assistant-context.js`; it does not inspect live repositories, search vectors, or query GitHub/LeetCode. `/api/about` streams Gemini responses, validates input/history, enforces timeouts, and falls back to labelled “Résumé mode” when generation is unavailable. Its rate limiter is process-local, not distributed.

## Assets and optimization

See `public/models/README.md` for source links, licenses, and modifications. The Credits app supplies visible attribution. Pascal and the elevated train are **CC BY-NC 4.0** (non-commercial); other asset terms differ.

Runtime manifests preload the same URLs used by scene components via `RoomGLTFLoader` (and `CityGLTFLoader` for the sideloaded exterior). Unused `public/models/subway/` and `public/models/upliance/model.glb` files were removed. City textures are 1.47 MB including geometry; plant, ceiling light, chair, radio, and keyboard together use about 3.19 MB of referenced resources. Pascal is 1.03 MB and the stool 0.56 MB. The upliance CAD OBJ was converted from ~240 MB (`1,946,197` tris) to a 4.49 MB intermediate GLB and then consolidated with Meshopt compression into a **`616 KB` (`616,084` bytes), `32,728`-triangle, `6`-primitive** `interactive.glb` with a separately retained lid; original OBJ/MTL remain outside the repo.

- `scripts/optimize-city.cjs`: city WebP textures and reduced data maps (update `KNOWN_CITY_ASSET_BYTES` in `components/workbench/cityLoadProgress.mjs` if regenerated).
- `scripts/optimize-room.cjs [asset ...]`: selected room texture optimization.
- `scripts/optimize-upliance.mjs INPUT.obj TOOL_DIRECTORY`: CAD conversion, simplification, and quantization.

Texture scripts require Sharp in the tool environment. CAD tooling is documented in the script and model README; it is not a runtime dependency. Preserve licenses and originals when regenerating assets. Validate manifests and compare texture detail before switching loaders.

## Main files

- `AGENTS.md`: concise agent onboarding guide, commands, invariants, and task-to-file lookup.
- `.env.example`: server-only environment variable template.
- `pages/index.js`, `styles/ThemeChooser.module.css`: chooser and silent fill.
- `components/AfterHoursPreload.js`: Simple-first background loading.
- `components/workbench/`: room, desktop apps, props, and interactions.
- `lib/projects.js`, `lib/contributions.js`, `lib/profile.js`, `lib/assistant-context.js`: centralized project/extension data, résumé, and architecture knowledge.
- `styles/*.module.css`: per-app CSS Modules split from `styles/Workbench.module.css`.
- `components/AboutChat.js`, `pages/api/about.js`: shared assistant.
- `lib/ids.mjs`, `lib/mongodb.js`: shared UUID validation and MongoDB connection pool.
- `STYLE_GUIDE.md`: design conventions.
- `COZY_WORKSPACE_TODO.md`: implemented scope and remaining work.
- `docs/PORTFOLIO_TECHNICAL_OVERVIEW.md`: architecture, verified constraints, and engineering practices.

Visual/browser review is performed by the owner; `npm run lint`, `npm test` (17 pure-Node suites / 58 tests), and `git diff --check` complement that review.

## Retained APIs and notifications

`/api/photos` remains active as a backend endpoint (storing validated JPEGs/thumbnails in MongoDB `photos`), although the desktop `Photos` shortcut and `Photos.js` UI were removed.

### Notifications (photos, visits and chats)

Set the server-only `NTFY_PHOTO_TOPIC` environment variable to a long, random topic on ntfy.sh, then subscribe to that topic in the ntfy app. Keep the topic out of source control: free topics are accessible to anyone who knows their name. No account or email is required. Newly inserted photos trigger a text notification linking to the saved photo; duplicate retries and failed saves do not notify. Delivery is best-effort with a three-second timeout and cannot fail a successful upload. ntfy outages or rate limits can cause missed alerts; there is no delivery retry queue.

### Visitor analytics

Production requests to `/api/visit` record the IP address and Vercel country/region headers in MongoDB. `visitor_activity` holds one document per browser page load, including the landing route and up to 1,000 deduplicated timestamped actions; `visitor_totals` records IP-based landing counts. Client-side route changes are page views, not new landings. IPs identify network connections, not reliably individual people (shared networks, VPNs and changing addresses affect counts). Geolocation is approximate; missing state information remains unknown.

The existing private ntfy topic receives a notice for each new landing located in India. No IP address or interaction history is sent to ntfy. Alerts use the same free-service quota as photo alerts and are best-effort. Analytics are batched every four seconds and flushed when the page hides; blocking scripts, abrupt closes or network failures can cause missing events. Recorded interactions cover control/app actions and typed/submitted in-app inputs (assistant prompts, commands, and drafts; terminal commands and drafts), while redacting `sudo` credentials and never recording photo contents. Semantic controls use `data-analytics="semantic"` so opening, closing, or interacting inside monitor apps does not emit duplicate generic `click` rows. There is no public analytics read endpoint. Counts are based on retained visit documents, and no automatic retention deletion is configured.

Visit documents also store `durationSeconds` (elapsed time since landing) and `activeSeconds` (time the tab was visible on a tracked portfolio route). Heartbeats run roughly every 15 seconds even without clicks; hiding/leaving sends a final best-effort update. Values are cumulative and merged with `$max` so retries or reordered requests cannot double-count time. These are estimates, not a guarantee of attention or exact exit timing.

## Career knowledge: Office Solutions

Owner-supplied experience, March–June 2025, Backend Trainee: refactored and delivered a Java/Spring Boot benchmarking application for Power BI report loading performance in three weeks. A small Node.js server integrated the project's Microsoft embedding workflow with the Java application. Reports were embedded in a browser, controlled through supported Power BI JavaScript APIs, and timed to help assess performance and complexity. Selenium automated the browser workflow; the Spring Boot app used multithreading. Cucumber supported BDD and JUnit testing (50+ tests). Existing contributions also include database/query simplification with a reported 50% performance improvement and Redis rate limiting.

Keep these distinctions in interviews and assistant answers: direct cross-origin iframe DOM access is restricted by the same-origin policy; the integration used supported APIs rather than bypassing CORS. The Power BI embedding client library is JavaScript/TypeScript, not universally Node-only. Selenium automated the browser, while the embedding integration hosted the report. Exact SDK version, event names, complexity formula, and thread-pool details have not been provided. Technical reference: [Microsoft Power BI Client API](https://learn.microsoft.com/en-us/javascript/api/overview/powerbi/embedded-analytics-client-api). The project history itself comes from the owner, not from inspecting that employer's repository.

## Indian-time timestamps and chatbot activity

New database writes retain BSON date fields for sorting and pagination and add matching IST strings (for example, `createdAtIST`, `updatedAtIST`, `landedAtIST`, `lastSeenIST`, `firstSeenIST`, and chatbot `finishedAtIST`). Event timestamps also include `atIST`. These strings use ISO 8601 with `+05:30`; BSON dates themselves always represent UTC instants. Existing records are not migrated. For example, `2026-10-27T18:35:48.752Z` is `2026-10-28T00:05:48.752+05:30`.

Validated, rate-limit-accepted assistant requests create a `chatbot_requests` document with the question and creation time. Completion stores the response (including partial text for interrupted streams), AI/resume mode, status, and finish time. An abruptly terminated server process may leave a record in `generating` state. Storage is best-effort and does not prevent streaming when MongoDB is unavailable. Chat history is not duplicated in each record; no IP is added to these chat records.

Completed AI and résumé-fallback replies send one best-effort ntfy notification per request through the existing `NTFY_PHOTO_TOPIC`, containing the question, response mode, and request time in IST. Interrupted replies do not notify. Client retries are separate requests. Notification and database work are awaited within the API handler; there is no durable retry queue. The assistant and Privacy page disclose this collection. No automatic chat retention policy is configured.

## Terminal admin browser

In the After Hours Terminal, `sudo <numeric password>` authenticates with the server and opens a read-only MongoDB browser inside the terminal window. The configured password is never embedded in frontend code or recorded in command history/output. Regular simulated sudo commands still work. Collection reads begin only after login succeeds, and every data request verifies the HttpOnly, SameSite=Strict session cookie (Secure in production). Sessions expire after 15 minutes; Sign out clears the cookie.

The browser opens on Visitor activity: one card per IP, sorted by its latest activity timestamp descending (falling back to landing time for older records). Summary counts cover all recorded IPs and visits; cards show location, first/last seen in IST, visits, interactions and accumulated active time. Expanding a card fetches only that IP’s visits, newest activity first, in pages of 10 with expandable interaction timelines. IP groups paginate in batches of 25. Refresh reloads the current view. An IP is not a unique person, and simultaneous tabs can overlap in accumulated active time.

Other collections—chatbot requests, visitor totals, historical wall notes, and photo metadata—retain pages of 25 expandable JSON records sorted by descending ID, not guaranteed creation order for random UUIDs. Binary photo data and ownership hashes are excluded. It accepts no arbitrary database commands or writes.

Configure server-only `ADMIN_PASSWORD_HASH` (`salt:scrypt-64-byte-hex`) and `ADMIN_SESSION_SECRET` (random signing secret). Local credentials are configured in the untracked `.env.local`; production requires these same environment variable names to be set on the deployment host. The API fails closed without configuration. Restart the development server after environment changes. Login permits five attempts per address per 15-minute window using a bounded process-local limiter; this is not a distributed rate limit. Rotating the signing secret invalidates outstanding sessions.
