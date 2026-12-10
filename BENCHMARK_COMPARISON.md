# After Hours Visual Benchmark Comparison (`main` vs `perf/after-hours-optimization`)

Generated: 2026-12-10T16:07:09.011Z
Environment: Local Next.js production builds (`next start`), headed Chromium (`1440×900`, `deviceScaleFactor=1`), fresh clean cache per run.
GPU Renderer: `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)`
Path (~20s active exploration): `/` Preload -> Enter `/after-hours` -> Continuous Camera Drag (`CP1` 12s) -> Open Notebook & Flip (`CP2` 8s).

## Recorded Comparison Videos (With Live FPS / Draw HUD)
- **Side-by-Side Combined Video**: [side-by-side-comparison.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/side-by-side-comparison.webm)
- **Side-by-Side Interactive Viewer**: [comparison.html](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/comparison.html)
- **Baseline (`main`)**: [main-exploration.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/main-exploration.webm)
- **Optimized (`perf`)**: [optimized-exploration.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/optimized-exploration.webm)

## 1. Cold Load, Preload & Network Transfer (`/` -> `/after-hours`)

| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |
| --- | --- | --- | --- |
| **`/` Preload Ready Time (`aria-busy=false`)** | 2067 ms | 2833 ms | +37.1% |
| **Click -> First WebGL Draw + Interactive Room** | 3575 ms | 7823 ms | +118.8% |
| **Total Network Transferred** | 20.85 MB (170 reqs) | 5.49 MB (163 reqs) | -73.7% (better) |
| **3D Models Transferred** | 14.72 MB | 4.28 MB | -70.9% (better) |
| **Images Transferred** | 5.50 MB | 0.58 MB | -89.4% (better) |
| **JavaScript Transferred** | 0.55 MB | 0.54 MB | -1.2% (better) |
| **Audio Transferred on Entry** | 0.00 MB | 0.00 MB | — |
| **Load-Phase Long Tasks (>50 ms)** | 24 (44951 ms) | 10 (10552 ms) | -76.5% (better) |

## 2. Overall 20s Exploration Runtime Summary

| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |
| --- | --- | --- | --- |
| **Average FPS (Display rAF)** | 16.6 | 24.8 | +49.4% (better) |
| **1% Low FPS (P99 frame time)** | 8.2 | 12.9 | +57.3% (better) |
| **Max Frame Spike** | 172.2 ms | 88.9 ms | -48.4% (better) |
| **Dropped Frames (>33.4 ms / >50 ms)** | 329 / 235 | 301 / 88 | -8.5% (better) |
| **Active WebGL Rendered Frames** | 333 | 496 | — |
| **Avg Draw Calls / WebGL Frame** | 960.8 | 286.1 | -70.2% (better) |
| **Total WebGL Draw Calls (20s)** | 319,950 | 141,918 | -55.6% (better) |
| **Avg Triangles / WebGL Frame** | 1,290,455 | 198,802 | -84.6% (better) |
| **FBO Switches / WebGL Frame** | 27.1 | 22.3 | -17.7% (better) |
| **Texture Uploads (`texImage2D`)** | 32 (74.97 MB) | 26 (31.31 MB) | -58.2% (better) |
| **Runtime Long Tasks (>50 ms)** | 18 (1032 ms) | 3 (228 ms) | -77.9% (better) |
| **JS Heap at End** | 65.7 MB | 50.9 MB | -22.5% (better) |

## 3. Per-Checkpoint Breakdown

### CP1: Camera Drag Look
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 15.1 / 6.9 | 21.8 / 12 |
| Max Frame Spike | 172.2 ms | 88.9 ms |
| WebGL Rendered Frames | 194 | 270 |
| Draws / Frame · Total Draws | 1107.9 · 214,938 | 364.9 · 98,512 |
| Avg Triangles / Frame | 1,500,997 | 232,756 |
| Long Tasks (>50 ms) | 16 (913 ms) | 3 (228 ms) |

### CP2: Open Notebook & Flip
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 19.4 / 8.8 | 29.7 / 13.9 |
| Max Frame Spike | 125 ms | 77.8 ms |
| WebGL Rendered Frames | 139 | 226 |
| Draws / Frame · Total Draws | 755.5 · 105,012 | 192.1 · 43,406 |
| Avg Triangles / Frame | 996,605 | 158,238 |
| Long Tasks (>50 ms) | 2 (119 ms) | 0 (0 ms) |
