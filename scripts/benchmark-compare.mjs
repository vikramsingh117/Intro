// Runs a deterministic 20-second headed-GPU WebGL + loading benchmark comparing main vs current branch.
// Outputs JSON telemetry, recorded HUD-overlaid videos, and BENCHMARK_COMPARISON.md.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync, createReadStream, statSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HUD_SCRIPT_PATH = path.join(REPO_ROOT, 'scripts', 'benchmark-hud.js');

function parseArgs(argv) {
  const opts = {
    mainUrl: null,
    optUrl: null,
    mainRef: 'main',
    portMain: 3101,
    portOpt: 3102,
    skipBuild: false,
    keepWorktree: false,
    noVideo: false,
    outDir: path.join(REPO_ROOT, 'benchmark-results'),
    reportPath: path.join(REPO_ROOT, 'BENCHMARK_COMPARISON.md'),
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--main-url') opts.mainUrl = argv[++i];
    else if (arg === '--opt-url') opts.optUrl = argv[++i];
    else if (arg === '--main-ref') opts.mainRef = argv[++i];
    else if (arg === '--port-main') opts.portMain = Number(argv[++i]);
    else if (arg === '--port-opt') opts.portOpt = Number(argv[++i]);
    else if (arg === '--out-dir') opts.outDir = path.resolve(argv[++i]);
    else if (arg === '--skip-build') opts.skipBuild = true;
    else if (arg === '--keep-worktree') opts.keepWorktree = true;
    else if (arg === '--no-video') opts.noVideo = true;
  }
  return opts;
}

function findBrowserExecutable() {
  const candidates = [
    process.env.BENCH_BROWSER_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error('Could not find Chrome or Edge executable. Set BENCH_BROWSER_PATH env var.');
}

function runSync(cmd, args, cwd = REPO_ROOT) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

function spawnNextBuild(cwd) {
  const nextBin = path.join(cwd, 'node_modules', 'next', 'dist', 'bin', 'next');
  execFileSync(process.execPath, [nextBin, 'build'], { cwd, stdio: 'inherit' });
}

async function removeWorktree(worktreeDir) {
  if (!worktreeDir) return;
  const junctionPath = path.join(worktreeDir, 'node_modules');
  try {
    const stat = await fs.lstat(junctionPath);
    if (stat.isSymbolicLink() || process.platform === 'win32') {
      if (process.platform === 'win32') {
        execFileSync('cmd', ['/c', 'rmdir', junctionPath], { stdio: 'ignore' });
      } else {
        await fs.unlink(junctionPath);
      }
    }
  } catch {
    // Ignore if junction does not exist.
  }
  if (existsSync(junctionPath)) {
    throw new Error(`Refusing to remove worktree while node_modules still exists at ${junctionPath}`);
  }
  try {
    execFileSync('git', ['worktree', 'remove', '--force', worktreeDir], { cwd: REPO_ROOT, stdio: 'ignore' });
  } catch {
    // Ignore if not registered.
  }
  await fs.rm(worktreeDir, { recursive: true, force: true }).catch(() => {});
}

async function prepareMainWorktree(mainRef, skipBuild) {
  const worktreeDir = path.join(os.tmpdir(), 'intro-main-benchmark');
  if (!skipBuild || !existsSync(worktreeDir)) {
    await removeWorktree(worktreeDir);
    runSync('git', ['worktree', 'add', '--detach', worktreeDir, mainRef]);
    const junctionPath = path.join(worktreeDir, 'node_modules');
    const targetModules = path.join(REPO_ROOT, 'node_modules');
    if (process.platform === 'win32') {
      execFileSync('cmd', ['/c', 'mklink', '/J', junctionPath, targetModules], { stdio: 'inherit' });
    } else {
      await fs.symlink(targetModules, junctionPath, 'dir');
    }
    console.log(`\n[build] Building baseline (${mainRef}) in ${worktreeDir}...`);
    spawnNextBuild(worktreeDir);
  }
  return worktreeDir;
}

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until ready.
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

function startLocalServer(cwd, port) {
  const nextBin = path.join(cwd, 'node_modules', 'next', 'dist', 'bin', 'next');
  const child = spawn(process.execPath, [nextBin, 'start', '-p', String(port), '-H', '127.0.0.1'], {
    cwd,
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  return {
    child,
    url: `http://127.0.0.1:${port}`,
    async stop() {
      if (child.killed || child.exitCode !== null) return;
      if (process.platform === 'win32') {
        try {
          execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' });
        } catch {
          child.kill('SIGTERM');
        }
      } else {
        child.kill('SIGTERM');
      }
      await new Promise((r) => setTimeout(r, 300));
    },
    getStderr: () => stderr,
  };
}

function classifyUrl(urlPath, cdpType = '') {
  if (cdpType === 'Script' || urlPath.endsWith('.js')) return 'js';
  if (urlPath.startsWith('/models/') || /\.(glb|gltf|bin)(\?|$)/i.test(urlPath)) return 'models';
  if (urlPath.startsWith('/images/') || cdpType === 'Image' || /\.(webp|png|jpe?g|svg)(\?|$)/i.test(urlPath)) return 'images';
  if (urlPath.startsWith('/audio/') || cdpType === 'Media' || /\.(m4a|mp3|wav|ogg)(\?|$)/i.test(urlPath)) return 'audio';
  return 'other';
}

function summarizeSamples(samples, longTasks = []) {
  if (!samples.length) {
    return {
      totalSamples: 0,
      renderedFrames: 0,
      avgFps: 0,
      low1Fps: 0,
      avgDtMs: 0,
      maxDtMs: 0,
      jank16: 0,
      jank33: 0,
      jank50: 0,
      avgDrawsPerRender: 0,
      totalDrawCalls: 0,
      avgTrisPerRender: 0,
      avgFboSwitchesPerRender: 0,
      longTaskCount: longTasks.length,
      longTaskMs: Number(longTasks.reduce((s, t) => s + t.duration, 0).toFixed(1)),
    };
  }
  const dts = samples.map((s) => s.dt);
  const sortedDts = [...dts].sort((a, b) => a - b);
  const avgDtMs = dts.reduce((a, b) => a + b, 0) / dts.length;
  const p99DtMs = sortedDts[Math.min(sortedDts.length - 1, Math.floor(sortedDts.length * 0.99))] || avgDtMs;
  const maxDtMs = sortedDts[sortedDts.length - 1] || 0;
  const rendered = samples.filter((s) => s.drawCalls > 0);
  const totalDrawCalls = rendered.reduce((s, r) => s + r.drawCalls, 0);
  const totalTris = rendered.reduce((s, r) => s + r.triangles, 0);
  const totalFbo = rendered.reduce((s, r) => s + r.fboSwitches, 0);

  return {
    totalSamples: samples.length,
    renderedFrames: rendered.length,
    avgFps: Number((1000 / Math.max(0.1, avgDtMs)).toFixed(1)),
    low1Fps: Number((1000 / Math.max(0.1, p99DtMs)).toFixed(1)),
    avgDtMs: Number(avgDtMs.toFixed(2)),
    maxDtMs: Number(maxDtMs.toFixed(1)),
    jank16: dts.filter((d) => d > 18).length,
    jank33: dts.filter((d) => d > 33.4).length,
    jank50: dts.filter((d) => d > 50).length,
    avgDrawsPerRender: rendered.length ? Number((totalDrawCalls / rendered.length).toFixed(1)) : 0,
    totalDrawCalls,
    avgTrisPerRender: rendered.length ? Math.round(totalTris / rendered.length) : 0,
    avgFboSwitchesPerRender: rendered.length ? Number((totalFbo / rendered.length).toFixed(1)) : 0,
    longTaskCount: longTasks.length,
    longTaskMs: Number(longTasks.reduce((s, t) => s + t.duration, 0).toFixed(1)),
  };
}

async function openNotebookViaKeyboard(page) {
  const roomGroup = page.locator('[role="group"][aria-label*="Interactive room"]');
  await roomGroup.focus();
  let foundNotebook = false;
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(90);
    const labelText = await page.evaluate(() => {
      const hover = document.querySelector('[class*="enterRow"]');
      return hover ? hover.textContent || '' : '';
    });
    if (/notebook/i.test(labelText)) {
      foundNotebook = true;
      break;
    }
  }
  await page.keyboard.press('Enter');
  try {
    await page.locator('[aria-label*="Notebook page text"]').waitFor({ state: 'attached', timeout: 3000 });
    return { opened: true, selectedByKeyboard: foundNotebook };
  } catch {
    return { opened: false, selectedByKeyboard: foundNotebook };
  }
}

async function smoothDrag(page, x0, y0, x1, y1, durationMs) {
  const start = performance.now();
  while (true) {
    const t = Math.min(1, (performance.now() - start) / durationMs);
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    await page.mouse.move(x0 + (x1 - x0) * ease, y0 + (y1 - y0) * ease);
    if (t >= 1) break;
    await page.waitForTimeout(16);
  }
}

async function benchmarkDeployment({ name, label, accent, baseUrl, browser, hudCode, outDir, videoFileName, noVideo }) {
  console.log(`\n[bench] Running 20s benchmark for ${label} at ${baseUrl}...`);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    ...(noVideo ? {} : { recordVideo: { dir: outDir, size: { width: 1440, height: 900 } } }),
  });

  await context.addInitScript(`window.__BENCH_CONFIG__ = ${JSON.stringify({ label, accent })};\n${hudCode}`);
  const page = await context.newPage();

  const network = {
    totalBytes: 0,
    totalRequests: 0,
    byType: { js: 0, models: 0, images: 0, audio: 0, other: 0 },
    reqByType: { js: 0, models: 0, images: 0, audio: 0, other: 0 },
    urls: [],
  };
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  const pendingReqs = new Map();
  cdp.on('Network.responseReceived', (ev) => {
    pendingReqs.set(ev.requestId, { url: ev.response.url, type: ev.type });
  });
  cdp.on('Network.loadingFinished', (ev) => {
    const meta = pendingReqs.get(ev.requestId);
    pendingReqs.delete(ev.requestId);
    if (!meta) return;
    try {
      const urlObj = new URL(meta.url);
      if (urlObj.origin !== baseUrl) return;
      const bytes = ev.encodedDataLength || 0;
      const kind = classifyUrl(urlObj.pathname, meta.type);
      network.totalBytes += bytes;
      network.totalRequests += 1;
      network.byType[kind] += bytes;
      network.reqByType[kind] += 1;
      network.urls.push({ path: urlObj.pathname, kind, bytes });
    } catch {
      // Ignore malformed URLs.
    }
  });

  const navStartMs = performance.now();
  console.log(`  [${name}] Loading / ...`);
  await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });

  // Wait for AfterHoursPreload gate (when 3D room assets + scene chunk finish preloading on /).
  const afterHoursLink = page.locator('a[aria-label="Explore the After Hours portfolio"]');
  await afterHoursLink.waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForFunction(
    () => {
      const el = document.querySelector('a[aria-label="Explore the After Hours portfolio"]');
      return el && el.getAttribute('aria-busy') === 'false';
    },
    null,
    { timeout: 60000 }
  );
  const preloadReadyMs = Number((performance.now() - navStartMs).toFixed(0));
  console.log(`  [${name}] Preload ready in ${preloadReadyMs} ms -> entering /after-hours`);

  // Click into After Hours & record scene mount / first WebGL draw time.
  const enterClickMs = performance.now();
  await page.evaluate(() => window.__BENCH_MARK_AFTER_HOURS__?.());
  await afterHoursLink.click();
  await page.waitForURL(/\/after-hours/, { timeout: 20000 });
  await page.locator('[role="group"][aria-label*="Interactive room"]').waitFor({ state: 'visible', timeout: 20000 });
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => window.__BENCH__?.firstWebglDrawPerf !== null, null, { timeout: 20000 });

  const entryToFirstDrawMs = Number((performance.now() - enterClickMs).toFixed(0));
  console.log(`  [${name}] Scene mounted & first WebGL draw in ${entryToFirstDrawMs} ms`);

  // --- 20.0s Active Exploration Begins ---
  const exploreStart = performance.now();

  // CP1 (0.0s - 4.0s): Enter scene & initial room render settle.
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP1: Scene Entry Settle', true));
  console.log(`  [${name}] CP1: Scene Entry Settle (4s)`);
  await page.waitForTimeout(4000);

  // CP2 (4.0s - 12.0s): Look around by dragging canvas (right-up, left-down, center).
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP2: Look Around (Drag)', true));
  console.log(`  [${name}] CP2: Look Around (Drag) (8s)`);
  const canvasBox = await page.locator('canvas').first().boundingBox();
  const cx = canvasBox ? canvasBox.x + canvasBox.width * 0.5 : 720;
  const cy = canvasBox ? canvasBox.y + canvasBox.height * 0.5 : 450;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await smoothDrag(page, cx, cy, cx + 250, cy - 65, 2200);
  await smoothDrag(page, cx + 250, cy - 65, cx - 270, cy + 55, 3200);
  await smoothDrag(page, cx - 270, cy + 55, cx + 10, cy - 10, 1700);
  await page.mouse.up();
  await page.waitForTimeout(700);

  // CP3 (12.0s - 20.0s): Open Notebook and flip pages.
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP3: Open Notebook & Flip', true));
  const nbResult = await openNotebookViaKeyboard(page);
  console.log(`  [${name}] CP3: Open Notebook & Flip (opened=${nbResult.opened})`);
  await page.waitForTimeout(2400);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1900);
  await page.keyboard.press('ArrowRight');

  const remainingMs = Math.max(0, 20000 - (performance.now() - exploreStart));
  if (remainingMs > 0) await page.waitForTimeout(remainingMs);
  const actualExploreMs = Number((performance.now() - exploreStart).toFixed(0));

  await page.evaluate(() => window.__BENCH_SET_CP__?.('Complete', false));
  console.log(`  [${name}] Finished 20s capture (${actualExploreMs} ms), flushing video...`);

  const benchSnapshot = await page.evaluate(() => ({
    renderer: window.__BENCH__.renderer,
    totals: window.__BENCH__.totals,
    samples: window.__BENCH__.samples,
    longTasks: window.__BENCH__.longTasks,
    firstWebglDrawAfterClickMs:
      window.__BENCH__.firstWebglDrawPerf && window.__BENCH__.afterHoursEnteredPerf
        ? Math.round(window.__BENCH__.firstWebglDrawPerf - window.__BENCH__.afterHoursEnteredPerf)
        : null,
    heapMb: performance.memory
      ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1))
      : null,
  }));

  const video = noVideo ? null : page.video();
  await context.close();
  const rawVideoPath = video ? await video.path() : null;
  const finalVideoPath = noVideo ? null : path.join(outDir, videoFileName);
  if (rawVideoPath && finalVideoPath && existsSync(rawVideoPath)) {
    await fs.rm(finalVideoPath, { force: true });
    await fs.rename(rawVideoPath, finalVideoPath);
  }

  const samples = benchSnapshot.samples;
  const activeLongTasks = benchSnapshot.longTasks.filter((t) => t.active);
  const loadLongTasks = benchSnapshot.longTasks.filter((t) => !t.active);
  const topRequests = [...network.urls].sort((a, b) => b.bytes - a.bytes).slice(0, 20);
  delete network.urls;

  const byCheckpoint = {};
  for (const cpName of ['CP1: Scene Entry Settle', 'CP2: Look Around (Drag)', 'CP3: Open Notebook & Flip']) {
    const cpSamples = samples.filter((s) => s.checkpoint === cpName);
    const cpTasks = activeLongTasks.filter((t) => t.checkpoint === cpName);
    byCheckpoint[cpName] = summarizeSamples(cpSamples, cpTasks);
  }

  return {
    name,
    label,
    baseUrl,
    renderer: benchSnapshot.renderer,
    videoPath: finalVideoPath,
    notebookCheck: nbResult,
    load: {
      preloadReadyMs,
      entryToFirstDrawMs,
      firstWebglDrawAfterClickMs: benchSnapshot.firstWebglDrawAfterClickMs,
      loadLongTaskCount: loadLongTasks.length,
      loadLongTaskMs: Number(loadLongTasks.reduce((s, t) => s + t.duration, 0).toFixed(1)),
      network: { ...network, topRequests },
    },
    exploreDurationMs: actualExploreMs,
    longTasks: benchSnapshot.longTasks,
    overall: {
      ...summarizeSamples(samples, activeLongTasks),
      texUploads: benchSnapshot.totals.texUploads,
      texUploadMb: Number((benchSnapshot.totals.texBytes / (1024 * 1024)).toFixed(2)),
      heapMb: benchSnapshot.heapMb,
    },
    byCheckpoint,
  };
}

function fmtMb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function pctDiff(before, after, lowerIsBetter = true) {
  if (!before) return '—';
  const pct = ((after - before) / before) * 100;
  const sign = pct > 0 ? '+' : '';
  const good = lowerIsBetter ? pct < 0 : pct > 0;
  return `${sign}${pct.toFixed(1)}%${good ? ' (better)' : pct === 0 ? '' : ''}`;
}

function buildMarkdownReport(mainRes, optRes) {
  const mLoad = mainRes.load;
  const oLoad = optRes.load;
  const mAll = mainRes.overall;
  const oAll = optRes.overall;

  const lines = [
    '# After Hours Visual Benchmark Comparison (`main` vs `perf/after-hours-optimization`)',
    '',
    `Generated: ${new Date().toISOString()}`,
    'Environment: Local Next.js production builds (`next start`), headed Chromium (`1440×900`, `deviceScaleFactor=1`), fresh clean cache per run.',
    `GPU Renderer: \`${optRes.renderer || mainRes.renderer || 'unknown'}\``,
    `Path (~${Math.round(optRes.exploreDurationMs / 1000)}s active exploration): \`/\` Preload -> Enter \`/after-hours\` (\`CP1\` 4s Settle) -> Look Around by Drag (\`CP2\` 8s) -> Open Notebook & Flip Spreads (\`CP3\` 8s).`,
    '',
    '## Recorded Comparison Videos (With Live FPS / Draw HUD)',
    ...(mainRes.videoPath && optRes.videoPath ? [
      `- **Side-by-Side Combined Video**: [side-by-side-comparison.webm](file:///${path.join(path.dirname(mainRes.videoPath), 'side-by-side-comparison.webm').replace(/\\/g, '/')})`,
      `- **Side-by-Side Interactive Viewer**: [comparison.html](file:///${path.join(path.dirname(mainRes.videoPath), 'comparison.html').replace(/\\/g, '/')})`,
      `- **Baseline (\`main\`)**: [${path.basename(mainRes.videoPath)}](file:///${mainRes.videoPath.replace(/\\/g, '/')})`,
      `- **Optimized (\`perf\`)**: [${path.basename(optRes.videoPath)}](file:///${optRes.videoPath.replace(/\\/g, '/')})`,
      '',
    ] : []),
    '## 1. Cold Load, Preload & Network Transfer (`/` -> `/after-hours`)',
    '',
    '| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |',
    '| --- | --- | --- | --- |',
    `| **\`/\` Preload Ready Time (\`aria-busy=false\`)** | ${mLoad.preloadReadyMs} ms | ${oLoad.preloadReadyMs} ms | ${pctDiff(mLoad.preloadReadyMs, oLoad.preloadReadyMs)} |`,
    `| **Click -> First WebGL Draw + Interactive Room** | ${mLoad.entryToFirstDrawMs} ms | ${oLoad.entryToFirstDrawMs} ms | ${pctDiff(mLoad.entryToFirstDrawMs, oLoad.entryToFirstDrawMs)} |`,
    `| **Total Network Transferred** | ${fmtMb(mLoad.network.totalBytes)} (${mLoad.network.totalRequests} reqs) | ${fmtMb(oLoad.network.totalBytes)} (${oLoad.network.totalRequests} reqs) | ${pctDiff(mLoad.network.totalBytes, oLoad.network.totalBytes)} |`,
    `| **3D Models Transferred** | ${fmtMb(mLoad.network.byType.models)} | ${fmtMb(oLoad.network.byType.models)} | ${pctDiff(mLoad.network.byType.models, oLoad.network.byType.models)} |`,
    `| **Images Transferred** | ${fmtMb(mLoad.network.byType.images)} | ${fmtMb(oLoad.network.byType.images)} | ${pctDiff(mLoad.network.byType.images, oLoad.network.byType.images)} |`,
    `| **JavaScript Transferred** | ${fmtMb(mLoad.network.byType.js)} | ${fmtMb(oLoad.network.byType.js)} | ${pctDiff(mLoad.network.byType.js, oLoad.network.byType.js)} |`,
    `| **Audio Transferred on Entry** | ${fmtMb(mLoad.network.byType.audio)} | ${fmtMb(oLoad.network.byType.audio)} | ${pctDiff(mLoad.network.byType.audio, oLoad.network.byType.audio)} |`,
    `| **Load-Phase Long Tasks (>50 ms)** | ${mLoad.loadLongTaskCount} (${mLoad.loadLongTaskMs} ms) | ${oLoad.loadLongTaskCount} (${oLoad.loadLongTaskMs} ms) | ${pctDiff(mLoad.loadLongTaskMs, oLoad.loadLongTaskMs)} |`,
    '',
    '## 2. Overall 20s Exploration Runtime Summary',
    '',
    '| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |',
    '| --- | --- | --- | --- |',
    `| **Average FPS (Display rAF)** | ${mAll.avgFps} | ${oAll.avgFps} | ${pctDiff(mAll.avgFps, oAll.avgFps, false)} |`,
    `| **1% Low FPS (P99 frame time)** | ${mAll.low1Fps} | ${oAll.low1Fps} | ${pctDiff(mAll.low1Fps, oAll.low1Fps, false)} |`,
    `| **Max Frame Spike** | ${mAll.maxDtMs} ms | ${oAll.maxDtMs} ms | ${pctDiff(mAll.maxDtMs, oAll.maxDtMs)} |`,
    `| **Dropped Frames (>33.4 ms / >50 ms)** | ${mAll.jank33} / ${mAll.jank50} | ${oAll.jank33} / ${oAll.jank50} | ${pctDiff(mAll.jank33, oAll.jank33)} |`,
    `| **Active WebGL Rendered Frames** | ${mAll.renderedFrames} | ${oAll.renderedFrames} | — |`,
    `| **Avg Draw Calls / WebGL Frame** | ${mAll.avgDrawsPerRender} | ${oAll.avgDrawsPerRender} | ${pctDiff(mAll.avgDrawsPerRender, oAll.avgDrawsPerRender)} |`,
    `| **Total WebGL Draw Calls (20s)** | ${mAll.totalDrawCalls.toLocaleString('en-US')} | ${oAll.totalDrawCalls.toLocaleString('en-US')} | ${pctDiff(mAll.totalDrawCalls, oAll.totalDrawCalls)} |`,
    `| **Avg Triangles / WebGL Frame** | ${mAll.avgTrisPerRender.toLocaleString('en-US')} | ${oAll.avgTrisPerRender.toLocaleString('en-US')} | ${pctDiff(mAll.avgTrisPerRender, oAll.avgTrisPerRender)} |`,
    `| **FBO Switches / WebGL Frame** | ${mAll.avgFboSwitchesPerRender} | ${oAll.avgFboSwitchesPerRender} | ${pctDiff(mAll.avgFboSwitchesPerRender, oAll.avgFboSwitchesPerRender)} |`,
    `| **Texture Uploads (\`texImage2D\`)** | ${mAll.texUploads} (${mAll.texUploadMb} MB) | ${oAll.texUploads} (${oAll.texUploadMb} MB) | ${pctDiff(mAll.texUploadMb, oAll.texUploadMb)} |`,
    `| **Runtime Long Tasks (>50 ms)** | ${mAll.longTaskCount} (${mAll.longTaskMs} ms) | ${oAll.longTaskCount} (${oAll.longTaskMs} ms) | ${pctDiff(mAll.longTaskMs, oAll.longTaskMs)} |`,
    `| **JS Heap at End** | ${mAll.heapMb ?? 'N/A'} MB | ${oAll.heapMb ?? 'N/A'} MB | ${mAll.heapMb && oAll.heapMb ? pctDiff(mAll.heapMb, oAll.heapMb) : '—'} |`,
    '',
    '## 3. Per-Checkpoint Breakdown',
    '',
  ];

  for (const cp of ['CP1: Scene Entry Settle', 'CP2: Look Around (Drag)', 'CP3: Open Notebook & Flip']) {
    const mc = mainRes.byCheckpoint[cp];
    const oc = optRes.byCheckpoint[cp];
    lines.push(
      `### ${cp}`,
      '| Metric | Baseline (`main`) | Optimized (`perf`) |',
      '| --- | --- | --- |',
      `| Avg FPS / 1% Low FPS | ${mc.avgFps} / ${mc.low1Fps} | ${oc.avgFps} / ${oc.low1Fps} |`,
      `| Max Frame Spike | ${mc.maxDtMs} ms | ${oc.maxDtMs} ms |`,
      `| WebGL Rendered Frames | ${mc.renderedFrames} | ${oc.renderedFrames} |`,
      `| Draws / Frame · Total Draws | ${mc.avgDrawsPerRender} · ${mc.totalDrawCalls.toLocaleString('en-US')} | ${oc.avgDrawsPerRender} · ${oc.totalDrawCalls.toLocaleString('en-US')} |`,
      `| Avg Triangles / Frame | ${mc.avgTrisPerRender.toLocaleString('en-US')} | ${oc.avgTrisPerRender.toLocaleString('en-US')} |`,
      `| Long Tasks (>50 ms) | ${mc.longTaskCount} (${mc.longTaskMs} ms) | ${oc.longTaskCount} (${oc.longTaskMs} ms) |`,
      ''
    );
  }

  return lines.join('\n');
}

function buildSideBySideHtml(mainRes, optRes, isFileMode = false) {
  const mSrc = isFileMode ? './main-exploration.webm' : '/main-exploration.webm';
  const oSrc = isFileMode ? './optimized-exploration.webm' : '/optimized-exploration.webm';
  const mLoad = mainRes.load;
  const oLoad = optRes.load;
  const mAll = mainRes.overall;
  const oAll = optRes.overall;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>After Hours Benchmark — main vs perf</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #090d0c; color: #ebf3ee; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
  header { display: flex; justify-content: space-between; align-items: center; padding: 10px 18px; background: #101715; border-bottom: 1px solid #22302b; font-size: 12px; }
  .pill { padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 11px; }
  .main-pill { background: #f59e0b; color: #0c0e0d; }
  .opt-pill { background: #34d399; color: #07120d; }
  main { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 8px; align-items: center; background: #070a09; }
  .panel { display: flex; flex-direction: column; gap: 6px; height: 100%; justify-content: center; }
  .panel-head { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #c7d6ce; padding: 0 4px; }
  video { width: 100%; max-height: calc(100vh - 118px); background: #000; border-radius: 8px; border: 1px solid #23302b; object-fit: contain; }
  footer { display: flex; justify-content: space-around; align-items: center; padding: 8px 16px; background: #101715; border-top: 1px solid #22302b; font-size: 11px; color: #cbe0d5; }
  footer b { color: #34d399; }
</style>
</head>
<body>
  <header>
    <div><strong>AFTER HOURS SIDE-BY-SIDE BENCHMARK</strong> · 1440×900 · ${optRes.renderer || 'Hardware GPU'}</div>
    <div id="clock">t = 0.0s</div>
  </header>
  <main>
    <div class="panel">
      <div class="panel-head"><span class="pill main-pill">BASELINE (main)</span><span>Transfer ${fmtMb(mLoad.network.totalBytes)} · Entry ${mLoad.entryToFirstDrawMs} ms · Avg ${mAll.avgFps} / 1% Low ${mAll.low1Fps} FPS</span></div>
      <video id="vMain" src="${mSrc}" muted playsinline ${isFileMode ? 'controls loop' : ''}></video>
    </div>
    <div class="panel">
      <div class="panel-head"><span class="pill opt-pill">OPTIMIZED (perf)</span><span>Transfer ${fmtMb(oLoad.network.totalBytes)} · Entry ${oLoad.entryToFirstDrawMs} ms · Avg ${oAll.avgFps} / 1% Low ${oAll.low1Fps} FPS</span></div>
      <video id="vOpt" src="${oSrc}" muted playsinline ${isFileMode ? 'controls loop' : ''}></video>
    </div>
  </main>
  <footer>
    <span>Transfer: ${fmtMb(mLoad.network.totalBytes)} → <b>${fmtMb(oLoad.network.totalBytes)} (${pctDiff(mLoad.network.totalBytes, oLoad.network.totalBytes)})</b></span>
    <span>Draws/Frame: ${mAll.avgDrawsPerRender} → <b>${oAll.avgDrawsPerRender} (${pctDiff(mAll.avgDrawsPerRender, oAll.avgDrawsPerRender)})</b></span>
    <span>Tris/Frame: ${mAll.avgTrisPerRender.toLocaleString('en-US')} → <b>${oAll.avgTrisPerRender.toLocaleString('en-US')} (${pctDiff(mAll.avgTrisPerRender, oAll.avgTrisPerRender)})</b></span>
    <span>1% Low FPS: ${mAll.low1Fps} → <b>${oAll.low1Fps} (${pctDiff(mAll.low1Fps, oAll.low1Fps, false)})</b></span>
    <span>Long Tasks: ${mAll.longTaskMs}ms → <b>${oAll.longTaskMs}ms (${pctDiff(mAll.longTaskMs, oAll.longTaskMs)})</b></span>
  </footer>
  <script>
    const v1 = document.getElementById('vMain');
    const v2 = document.getElementById('vOpt');
    const clock = document.getElementById('clock');
    window.__START_BOTH__ = async () => {
      v1.currentTime = 0; v2.currentTime = 0;
      await Promise.all([v1.play(), v2.play()]);
      const tick = () => {
        const t = Math.max(v1.currentTime, v2.currentTime);
        clock.textContent = 't = ' + t.toFixed(1) + 's';
        if (!v1.ended || !v2.ended) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
  </script>
</body>
</html>`;
}

async function generateSideBySideVideo(browser, outDir, mainRes, optRes) {
  await fs.writeFile(path.join(outDir, 'comparison.html'), buildSideBySideHtml(mainRes, optRes, true), 'utf8');
  if (!mainRes.videoPath || !optRes.videoPath) return null;
  console.log('\n[video] Rendering side-by-side comparison video...');

  const serverHtml = buildSideBySideHtml(mainRes, optRes, false);
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/' || reqPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(serverHtml);
      return;
    }
    const file = reqPath === '/main-exploration.webm' ? mainRes.videoPath : reqPath === '/optimized-exploration.webm' ? optRes.videoPath : null;
    if (!file || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    const size = statSync(file).size;
    const range = req.headers.range;
    if (range) {
      const [s, e] = range.replace(/bytes=/, '').split('-');
      const start = parseInt(s, 10) || 0;
      const end = e ? Math.min(size - 1, parseInt(e, 10)) : size - 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Content-Type': 'video/webm',
      });
      createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { 'Content-Length': size, 'Content-Type': 'video/webm' });
      createReadStream(file).pipe(res);
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const ctx = await browser.newContext({
    viewport: { width: 1600, height: 680 },
    deviceScaleFactor: 1,
    recordVideo: { dir: outDir, size: { width: 1600, height: 680 } },
  });
  try {
    const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
    await page.waitForFunction(() => {
      const v1 = document.getElementById('vMain');
      const v2 = document.getElementById('vOpt');
      return v1 && v2 && v1.readyState >= 3 && v2.readyState >= 3;
    }, null, { timeout: 20000 });
    await page.evaluate(() => window.__START_BOTH__());
    await page.waitForFunction(() => {
      const v1 = document.getElementById('vMain');
      const v2 = document.getElementById('vOpt');
      return v1 && v2 && v1.ended && v2.ended;
    }, null, { timeout: 90000 });
    await page.waitForTimeout(800);
    const vid = page.video();
    await ctx.close();
    const raw = vid ? await vid.path() : null;
    const target = path.join(outDir, 'side-by-side-comparison.webm');
    if (raw && existsSync(raw)) {
      await fs.rm(target, { force: true });
      await fs.rename(raw, target);
    }
    console.log('[video] Saved side-by-side video:', target);
    return target;
  } finally {
    await ctx.close().catch(() => {});
    server.close();
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  await fs.mkdir(opts.outDir, { recursive: true });
  const hudCode = await fs.readFile(HUD_SCRIPT_PATH, 'utf8');
  const browserPath = findBrowserExecutable();
  console.log(`[setup] Using browser: ${browserPath}`);

  let worktreeDir = null;
  let mainServer = null;
  let optServer = null;
  let browser = null;

  try {
    let mainUrl = opts.mainUrl;
    let optUrl = opts.optUrl;

    if (!mainUrl) {
      worktreeDir = await prepareMainWorktree(opts.mainRef, opts.skipBuild);
    }
    if (!optUrl && !opts.skipBuild) {
      console.log(`\n[build] Building optimized branch in ${REPO_ROOT}...`);
      spawnNextBuild(REPO_ROOT);
    }

    browser = await chromium.launch({
      executablePath: browserPath,
      headless: false,
      args: [
        '--window-size=1460,960',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--enable-precise-memory-info',
        '--autoplay-policy=no-user-gesture-required',
      ],
    });

    // Run baseline first on its own dedicated server so CPU/GPU are never shared.
    if (!mainUrl) {
      mainServer = startLocalServer(worktreeDir, opts.portMain);
      mainUrl = mainServer.url;
      await waitForServer(mainUrl);
    }
    const mainResult = await benchmarkDeployment({
      name: 'main',
      label: `MAIN (${opts.mainRef})`,
      accent: '#f59e0b',
      baseUrl: mainUrl,
      browser,
      hudCode,
      outDir: opts.outDir,
      videoFileName: 'main-exploration.webm',
      noVideo: opts.noVideo,
    });
    if (mainServer) {
      await mainServer.stop();
      mainServer = null;
    }

    // Run optimized build next cleanly.
    if (!optUrl) {
      optServer = startLocalServer(REPO_ROOT, opts.portOpt);
      optUrl = optServer.url;
      await waitForServer(optUrl);
    }
    const optResult = await benchmarkDeployment({
      name: 'optimized',
      label: 'OPTIMIZED (perf)',
      accent: '#34d399',
      baseUrl: optUrl,
      browser,
      hudCode,
      outDir: opts.outDir,
      videoFileName: 'optimized-exploration.webm',
      noVideo: opts.noVideo,
    });
    if (optServer) {
      await optServer.stop();
      optServer = null;
    }

    if (!opts.noVideo) {
      await generateSideBySideVideo(browser, opts.outDir, mainResult, optResult);
    }

    const reportMd = buildMarkdownReport(mainResult, optResult);
    await fs.writeFile(opts.reportPath, reportMd, 'utf8');
    await fs.writeFile(
      path.join(opts.outDir, 'benchmark-results.json'),
      JSON.stringify({ main: mainResult, optimized: optResult }, null, 2),
      'utf8'
    );

    console.log('\n[done] Wrote comparison report:', opts.reportPath);
    console.log('[done] Videos saved in:', opts.outDir);
    console.log('\n' + reportMd);
  } finally {
    if (mainServer) await mainServer.stop();
    if (optServer) await optServer.stop();
    if (browser) await browser.close().catch(() => {});
    if (worktreeDir && !opts.keepWorktree) {
      await removeWorktree(worktreeDir);
    }
  }
}

main().catch((err) => {
  console.error('[error]', err);
  process.exit(1);
});
