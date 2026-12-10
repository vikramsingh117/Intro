# After Hours Visual Benchmark Comparison (`main` vs `perf/after-hours-optimization`)

Generated: 2026-12-10T15:53:57.971Z
Environment: Local Next.js production builds (`next start`), headed Chromium (`1440×900`, `deviceScaleFactor=1`), fresh clean cache per run.
GPU Renderer: `ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)`
Path (~20s active exploration): `/` Preload -> Enter `/after-hours` (`CP1` 4s Settle) -> Look Around by Drag (`CP2` 8s) -> Open Notebook & Flip Spreads (`CP3` 8s).

## Recorded Comparison Videos (With Live FPS / Draw HUD)
- **Side-by-Side Combined Video**: [side-by-side-comparison.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/side-by-side-comparison.webm)
- **Side-by-Side Interactive Viewer**: [comparison.html](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/comparison.html)
- **Baseline (`main`)**: [main-exploration.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/main-exploration.webm)
- **Optimized (`perf`)**: [optimized-exploration.webm](file:///C:/Users/Aditya/OneDrive/Desktop/Intro/benchmark-results/optimized-exploration.webm)

## 1. Cold Load, Preload & Network Transfer (`/` -> `/after-hours`)

| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |
| --- | --- | --- | --- |
| **`/` Preload Ready Time (`aria-busy=false`)** | 1632 ms | 2810 ms | +72.2% |
| **Click -> First WebGL Draw + Interactive Room** | 4068 ms | 7767 ms | +90.9% |
| **Total Network Transferred** | 20.85 MB (168 reqs) | 5.49 MB (161 reqs) | -73.7% (better) |
| **3D Models Transferred** | 14.72 MB | 4.28 MB | -70.9% (better) |
| **Images Transferred** | 5.50 MB | 0.58 MB | -89.4% (better) |
| **JavaScript Transferred** | 0.55 MB | 0.54 MB | -1.2% (better) |
| **Audio Transferred on Entry** | 0.00 MB | 0.00 MB | — |
| **Load-Phase Long Tasks (>50 ms)** | 7 (11262 ms) | 5 (8121 ms) | -27.9% (better) |

## 2. Overall 20s Exploration Runtime Summary

| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |
| --- | --- | --- | --- |
| **Average FPS (Display rAF)** | 14.5 | 22.7 | +56.6% (better) |
| **1% Low FPS (P99 frame time)** | 2 | 8 | +300.0% (better) |
| **Max Frame Spike** | 500 ms | 500 ms | 0.0% |
| **Dropped Frames (>33.4 ms / >50 ms)** | 239 / 170 | 314 / 47 | +31.4% |
| **Active WebGL Rendered Frames** | 241 | 397 | — |
| **Avg Draw Calls / WebGL Frame** | 1055.8 | 343.2 | -67.5% (better) |
| **Total WebGL Draw Calls (20s)** | 254,459 | 136,233 | -46.5% (better) |
| **Avg Triangles / WebGL Frame** | 1,355,463 | 225,173 | -83.4% (better) |
| **FBO Switches / WebGL Frame** | 27.8 | 22.8 | -18.0% (better) |
| **Texture Uploads (`texImage2D`)** | 32 (74.97 MB) | 26 (31.31 MB) | -58.2% (better) |
| **Runtime Long Tasks (>50 ms)** | 32 (36036 ms) | 6 (2016 ms) | -94.4% (better) |
| **JS Heap at End** | 84.9 MB | 40 MB | -52.9% (better) |

## 3. Per-Checkpoint Breakdown

### CP1: Scene Entry Settle
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 5.3 / 2 | 12.8 / 2 |
| Max Frame Spike | 500 ms | 500 ms |
| WebGL Rendered Frames | 11 | 43 |
| Draws / Frame · Total Draws | 1141.7 · 12,559 | 425.5 · 18,295 |
| Avg Triangles / Frame | 1,204,991 | 245,936 |
| Long Tasks (>50 ms) | 9 (15675 ms) | 4 (1891 ms) |

### CP2: Look Around (Drag)
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 14 / 2 | 23.3 / 12 |
| Max Frame Spike | 500 ms | 97.2 ms |
| WebGL Rendered Frames | 134 | 192 |
| Draws / Frame · Total Draws | 1171.2 · 156,945 | 391.8 · 75,232 |
| Avg Triangles / Frame | 1,522,420 | 241,963 |
| Long Tasks (>50 ms) | 16 (19950 ms) | 1 (75 ms) |

### CP3: Open Notebook & Flip
| Metric | Baseline (`main`) | Optimized (`perf`) |
| --- | --- | --- |
| Avg FPS / 1% Low FPS | 19.5 / 7.8 | 27.4 / 13.3 |
| Max Frame Spike | 127.7 ms | 77.8 ms |
| WebGL Rendered Frames | 96 | 162 |
| Draws / Frame · Total Draws | 884.9 · 84,955 | 263.6 · 42,706 |
| Avg Triangles / Frame | 1,139,660 | 199,762 |
| Long Tasks (>50 ms) | 7 (411 ms) | 1 (50 ms) |
