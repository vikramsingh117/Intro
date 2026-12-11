# After Hours Visual Benchmark Comparison (`main` vs `perf/after-hours-optimization`)

Generated: 2026-12-11T06:52:51.434Z
Environment: Local Next.js production builds (`next start`), headed Chromium (`1440×900`, `deviceScaleFactor=1`), fresh clean cache per run.
GPU Renderer: `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)`
Path (~22s active exploration): `/` Preload -> Enter `/after-hours` -> Camera Drag (`CP1`) -> Hover Upliance (`CP2`) -> Window Look, Drag & Zoom (`CP3`) -> Open Notebook & Flip (`CP4`).

## Recorded Comparison Videos (With Live FPS / Draw HUD)
- **Side-by-Side Combined Video**: [side-by-side-comparison.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/side-by-side-comparison.webm)
- **Side-by-Side Interactive Viewer**: [comparison.html](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/comparison.html)
- **Baseline (`main`)**: [main-exploration.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/main-exploration.webm)
- **Optimized (`perf`)**: [optimized-exploration.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/optimized-exploration.webm)

## 1. Cold Load, Preload & Network Transfer (`/` -> `/after-hours`)

| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |
| --- | --- | --- | --- |
| **`/` Preload Ready Time (`aria-busy=false`)** | 1996 ms | 2775 ms | +39.0% |
| **Click -> First WebGL Draw + Interactive Room** | 3003 ms | 9175 ms | +205.5% |
| **Total Network Transferred** | 20.85 MB (169 reqs) | 5.49 MB (164 reqs) | -73.7% (better) |
| **3D Models Transferred** | 14.72 MB | 4.28 MB | -70.9% (better) |
| **Images Transferred** | 5.50 MB | 0.58 MB | -89.4% (better) |
| **JavaScript Transferred** | 0.55 MB | 0.54 MB | -1.1% (better) |
| **Audio Transferred on Entry** | 0.00 MB | 0.00 MB | — |
| **Load-Phase Long Tasks (>50 ms)** | 14 (22641 ms) | 6 (12236 ms) | -46.0% (better) |

## 2. Overall Exploration Runtime Summary (~22s Active)

| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |
| --- | --- | --- | --- |
| **Average FPS (Display rAF)** | 23.8 | 30 | +26.1% (better) |
| **1% Low FPS (P99 frame time)** | 11.2 | 15.6 | +39.3% (better) |
| **Max Frame Spike** | 133.4 ms | 133.4 ms | 0.0% |
| **Dropped Frames (>33.4 ms / >50 ms)** | 290 / 183 | 322 / 12 | +11.0% |
| **Active WebGL Rendered Frames** | 522 | 660 | — |
| **Avg Draw Calls / WebGL Frame** | 776.3 | 280.6 | -63.9% (better) |
| **Total WebGL Draw Calls (Active)** | 405,239 | 185,175 | -54.3% (better) |
| **Avg Triangles / WebGL Frame** | 1,003,606 | 198,140 | -80.3% (better) |
| **Total Triangles Rendered (Active)** | 523,882,319 | 130,772,279 | -75.0% (better) |
| **FBO Switches / WebGL Frame** | 24.3 | 22.4 | -7.8% (better) |
| **Texture Uploads (`texImage2D`)** | 32 (74.97 MB) | 26 (31.31 MB) | -58.2% (better) |
| **Runtime Long Tasks (>50 ms)** | 4 (329 ms) | 3 (244 ms) | -25.8% (better) |
| **JS Heap at End** | 91.6 MB | 58.3 MB | -36.4% (better) |

## 3. Per-Checkpoint Breakdown

### CP1: Camera Drag Look
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 17 / 9.7 | 27.1 / 20 |
| Max Frame Spike | 133.4 ms | 77.5 ms |
| WebGL Rendered Frames | 115 | 183 |
| Draws / Frame · Total Draws | 1102.6 · 126,804 | 351.1 · 64,260 |
| Avg Triangles / Frame · Total | 1,473,189 · 169,416,749 | 232,953 · 42,630,367 |
| Long Tasks (>50 ms) | 1 (132 ms) | 1 (77 ms) |

### CP2: Hover Upliance
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 16.8 / 12 | 24.6 / 21.1 |
| Max Frame Spike | 83.4 ms | 47.3 ms |
| WebGL Rendered Frames | 35 | 49 |
| Draws / Frame · Total Draws | 1367.7 · 47,868 | 582.2 · 28,530 |
| Avg Triangles / Frame · Total | 1,746,070 · 61,112,449 | 389,150 · 19,068,326 |
| Long Tasks (>50 ms) | 1 (60 ms) | 0 (0 ms) |

### CP3: Window · Look & Zoom
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 31.9 / 14.4 | 34.8 / 18.9 |
| Max Frame Spike | 100 ms | 133.4 ms |
| WebGL Rendered Frames | 289 | 323 |
| Draws / Frame · Total Draws | 559.9 · 161,799 | 189.4 · 61,187 |
| Avg Triangles / Frame · Total | 706,644 · 204,220,121 | 142,303 · 45,963,911 |
| Long Tasks (>50 ms) | 1 (78 ms) | 1 (108 ms) |

### CP4: Open Notebook & Flip
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 20.7 / 9.2 | 26.5 / 11.6 |
| Max Frame Spike | 108.3 ms | 88.8 ms |
| WebGL Rendered Frames | 83 | 105 |
| Draws / Frame · Total Draws | 828.5 · 68,768 | 297.1 · 31,198 |
| Avg Triangles / Frame · Total | 1,073,892 · 89,133,000 | 220,092 · 23,109,675 |
| Long Tasks (>50 ms) | 1 (59 ms) | 1 (59 ms) |
