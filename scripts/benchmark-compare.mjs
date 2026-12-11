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
    rawHud: false,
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
    else if (arg === '--raw-hud') opts.rawHud = true;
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

const CHECKPOINT_NAMES = [
  'CP1: Camera Drag Look',
  'CP2: Hover Upliance',
  'CP3: Window · Look & Zoom',
  'CP4: Open Notebook & Flip',
];

const UPLIANCE_SEEDS = [
  [0.81, 0.62], [0.84, 0.60], [0.78, 0.63], [0.81, 0.56], [0.86, 0.64],
  [0.75, 0.60], [0.82, 0.67], [0.88, 0.57], [0.73, 0.64], [0.79, 0.52],
];

const WINDOW_SEEDS = [
  [0.41, 0.37], [0.41, 0.31], [0.41, 0.43], [0.37, 0.37], [0.45, 0.37],
  [0.37, 0.31], [0.45, 0.43], [0.33, 0.36], [0.48, 0.33], [0.41, 0.25],
];

const NOTEBOOK_SEEDS = [
  [0.40, 0.63], [0.38, 0.63], [0.42, 0.63], [0.40, 0.59], [0.40, 0.67],
  [0.35, 0.63], [0.45, 0.61], [0.37, 0.58], [0.43, 0.66],
];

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
      totalTriangles: 0,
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
    totalTriangles: totalTris,
    avgFboSwitchesPerRender: rendered.length ? Number((totalFbo / rendered.length).toFixed(1)) : 0,
    longTaskCount: longTasks.length,
    longTaskMs: Number(longTasks.reduce((s, t) => s + t.duration, 0).toFixed(1)),
  };
}

async function readRoomHoverLabel(page) {
  return page.evaluate(() => {
    const hover = document.querySelector('[class*="enterRow"]');
    return hover ? hover.textContent || '' : '';
  });
}

async function findHoverTarget(page, pattern, seedCoords, box, sweepBounds = [0.22, 0.92, 0.2, 0.78]) {
  const toAbs = (u, v) => ({ x: box.x + box.width * u, y: box.y + box.height * v });
  for (const [u, v] of seedCoords) {
    const pt = toAbs(u, v);
    await page.mouse.move(pt.x, pt.y, { steps: 3 });
    await page.waitForTimeout(55);
    const label = await readRoomHoverLabel(page);
    if (pattern.test(label)) return { ...pt, label };
  }
  const [uMin, uMax, vMin, vMax] = sweepBounds;
  for (let v = vMin; v <= vMax; v += 0.065) {
    for (let u = uMin; u <= uMax; u += 0.065) {
      const pt = toAbs(u, v);
      await page.mouse.move(pt.x, pt.y, { steps: 2 });
      await page.waitForTimeout(45);
      const label = await readRoomHoverLabel(page);
      if (pattern.test(label)) return { ...pt, label };
    }
  }
  return null;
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

async function benchmarkDeployment({ name, label, accent, baseUrl, browser, hudCode, outDir, videoFileName, noVideo, rawHud }) {
  console.log(`\n[bench] Running 20s benchmark for ${label} at ${baseUrl}...`);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    ...(noVideo ? {} : { recordVideo: { dir: outDir, size: { width: 1440, height: 900 } } }),
  });

  await context.addInitScript(`window.__BENCH_CONFIG__ = ${JSON.stringify({ label, accent, showHud: rawHud })};\n${hudCode}`);
  const videoStartEpochMs = Date.now();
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

  // Click into After Hours & wait for entrance pan to unlock OrbitControls so dragging moves the camera.
  const enterClickMs = performance.now();
  const clickSec = Number(((Date.now() - videoStartEpochMs) / 1000).toFixed(3));
  await page.evaluate(() => {
    window.__BENCH_MARK_AFTER_HOURS__?.();
    window.__BENCH_SET_CP__?.('Entering Room', false);
  });
  await afterHoursLink.click();
  await page.waitForURL(/\/after-hours/, { timeout: 20000 });
  await page.locator('[role="group"][aria-label*="Interactive room"]').waitFor({ state: 'visible', timeout: 20000 });
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => window.__BENCH__?.firstWebglDrawPerf !== null, null, { timeout: 20000 });

  const entryToFirstDrawMs = Number((performance.now() - enterClickMs).toFixed(0));
  console.log(`  [${name}] Scene mounted & first WebGL draw in ${entryToFirstDrawMs} ms (waiting for camera pan unlock)`);

  // Wait for Camera's 2.75s (~55-frame) entrance transition to finish so OrbitControls is enabled before dragging.
  try {
    await page.waitForFunction(() => (window.__BENCH__?.totals?.renderedFrames || 0) >= 60, null, { timeout: 30000 });
  } catch {
    // Proceed cleanly if entrance timed out.
  }
  await page.waitForTimeout(250);

  // --- Active Exploration Path (~22s) ---
  // 1) Room mouse drag -> 2) Hover Upliance -> 3) Click Window, drag, zoom in, go back -> 4) Open Notebook & flip
  const exploreStart = performance.now();
  const dragStartSec = Number(((Date.now() - videoStartEpochMs) / 1000).toFixed(3));
  const rawBox = await page.locator('canvas').first().boundingBox();
  const box = rawBox || { x: 0, y: 0, width: 1440, height: 900 };
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.5;

  // CP1: Balanced non-clamping OrbitControls sweeps across the room, returning cleanly to desk front view.
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP1: Camera Drag Look', true));
  console.log(`  [${name}] CP1: Camera Drag Look at video t=${dragStartSec}s`);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await smoothDrag(page, cx, cy, cx + 175, cy - 35, 1850);
  await page.mouse.up();
  await page.waitForTimeout(120);

  await page.mouse.move(cx + 120, cy - 25);
  await page.mouse.down();
  await smoothDrag(page, cx + 120, cy - 25, cx - 240, cy + 95, 2250);
  await page.mouse.up();
  await page.waitForTimeout(120);

  await page.mouse.move(cx - 140, cy + 45);
  await page.mouse.down();
  await smoothDrag(page, cx - 140, cy + 45, cx + 45, cy - 40, 1650);
  await page.mouse.up();
  await page.waitForTimeout(320);

  // CP2: Hover over Upliance so lid opens, LEDs illuminate, and display activates.
  const uplianceStartSec = Number(((Date.now() - videoStartEpochMs) / 1000).toFixed(3));
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP2: Hover Upliance', true));
  const uplianceHit = await findHoverTarget(page, /upliance/i, UPLIANCE_SEEDS, box, [0.55, 0.94, 0.42, 0.78]);
  console.log(`  [${name}] CP2: Hover Upliance (found=${Boolean(uplianceHit)}) at video t=${uplianceStartSec}s`);
  if (uplianceHit) {
    await page.waitForTimeout(1850);
  } else {
    // Keyboard hover highlight fallback if camera angle drifted.
    const roomGroup = page.locator('[role="group"][aria-label*="Interactive room"]');
    await roomGroup.focus();
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(70);
      if (/upliance/i.test(await readRoomHoverLabel(page))) break;
    }
    await page.waitForTimeout(1500);
  }

  // CP3: Locate Window -> wait if city still loading -> click interior glass (avoiding Box3 sill overhang) -> drag -> zoom in -> return to desk.
  const windowStartSec = Number(((Date.now() - videoStartEpochMs) / 1000).toFixed(3));
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP3: Window · Look & Zoom', true));
  let windowEntered = false;
  const backBtn = page.locator('div[class*="subwayToolbar"] button');
  const waitWindowReady = () => page.waitForFunction(
    () => {
      const el = document.querySelector('[class*="enterRow"]');
      const txt = el ? el.textContent || '' : '';
      return /window/i.test(txt) && !/loading/i.test(txt);
    },
    null,
    { timeout: 20000 }
  ).catch(() => {});

  const winHit = await findHoverTarget(page, /window/i, WINDOW_SEEDS, box, [0.18, 0.65, 0.16, 0.54]);
  if (winHit) {
    if (/loading/i.test(winHit.label)) await waitWindowReady();
    // Box3 hover can protrude past the window sill/frame over adjacent wall; probe inward offsets so click hits the glass.
    const clickOffsets = [[0, 0], [-65, 0], [-65, -45], [65, 0], [0, -55]];
    for (const [dx, dy] of clickOffsets) {
      const tx = Math.max(box.x + 12, Math.min(box.x + box.width - 12, winHit.x + dx));
      const ty = Math.max(box.y + 12, Math.min(box.y + box.height - 12, winHit.y + dy));
      await page.mouse.move(tx, ty, { steps: 3 });
      await page.waitForTimeout(45);
      await page.mouse.click(tx, ty);
      try {
        await backBtn.waitFor({ state: 'visible', timeout: 750 });
        windowEntered = true;
        break;
      } catch {
        // Try next interior point.
      }
    }
  }
  if (!windowEntered) {
    const roomGroup = page.locator('[role="group"][aria-label*="Interactive room"]');
    await roomGroup.focus();
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(70);
      if (/window/i.test(await readRoomHoverLabel(page))) break;
    }
    await waitWindowReady();
    await page.keyboard.press('Enter');
    try {
      await backBtn.waitFor({ state: 'visible', timeout: 6000 });
      windowEntered = true;
    } catch {
      windowEntered = false;
    }
  }
  console.log(`  [${name}] CP3: Window · Look & Zoom (entered=${windowEntered}) at video t=${windowStartSec}s`);

  if (windowEntered) {
    // Allow camera fly-in transition (1.45s + slow-frame DT headroom) to complete.
    await page.waitForTimeout(1850);
    // Drag around looking outside at the city skyline.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await smoothDrag(page, cx, cy, cx - 105, cy - 32, 950);
    await smoothDrag(page, cx - 105, cy - 32, cx + 105, cy + 28, 1100);
    await page.mouse.up();
    await page.waitForTimeout(150);

    // Zoom in smoothly via mouse wheel.
    await page.mouse.move(cx, cy);
    for (let step = 0; step < 6; step++) {
      await page.mouse.wheel(0, -145);
      await page.waitForTimeout(130);
    }
    await page.waitForTimeout(700);

    // Click "← Back to desk" button cleanly.
    const backBox = await backBtn.boundingBox();
    if (backBox) {
      await page.mouse.move(backBox.x + backBox.width * 0.5, backBox.y + backBox.height * 0.5, { steps: 8 });
      await page.waitForTimeout(120);
      await backBtn.click();
    } else {
      await page.keyboard.press('Escape');
    }
    await backBtn.waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
    // Wait for return-to-room transition to settle at desk home.
    await page.waitForTimeout(1850);
  }

  // CP4: Open Notebook directly (mouse hit with keyboard fallback) and flip pages.
  const notebookStartSec = Number(((Date.now() - videoStartEpochMs) / 1000).toFixed(3));
  await page.evaluate(() => window.__BENCH_SET_CP__?.('CP4: Open Notebook & Flip', true));
  let nbResult = { opened: false, selectedByKeyboard: false };
  const nbHit = await findHoverTarget(page, /notebook/i, NOTEBOOK_SEEDS, box, [0.25, 0.55, 0.5, 0.78]);
  if (nbHit) {
    await page.mouse.click(nbHit.x, nbHit.y);
    try {
      await page.locator('[aria-label*="Notebook page text"]').waitFor({ state: 'attached', timeout: 2200 });
      nbResult = { opened: true, selectedByKeyboard: false };
    } catch {
      nbResult = await openNotebookViaKeyboard(page);
    }
  } else {
    nbResult = await openNotebookViaKeyboard(page);
  }
  console.log(`  [${name}] CP4: Open Notebook & Flip (opened=${nbResult.opened}) at video t=${notebookStartSec}s`);
  await page.waitForTimeout(1600);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1150);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(950);

  const actualExploreMs = Number((performance.now() - exploreStart).toFixed(0));
  const endSec = Number(((Date.now() - videoStartEpochMs) / 1000).toFixed(3));

  await page.evaluate(() => window.__BENCH_SET_CP__?.('Complete', false));
  console.log(`  [${name}] Finished capture (${actualExploreMs} ms active, video ${endSec}s), flushing video...`);

  const benchSnapshot = await page.evaluate(() => ({
    renderer: window.__BENCH__.renderer,
    totals: window.__BENCH__.totals,
    samples: window.__BENCH__.samples,
    timeline: window.__BENCH__.timeline,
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
  const timeline = benchSnapshot.timeline.map((entry) => ({
    tSec: Number(Math.max(0, (entry.epochMs - videoStartEpochMs) / 1000).toFixed(3)),
    dt: entry.dt,
    fps: entry.fps,
    low1Fps: entry.low1Fps,
    draws: entry.draws,
    tris: entry.tris,
    totalTris: entry.totalTris ?? 0,
    texMb: entry.texMb,
    heapMb: entry.heapMb,
    cp: entry.cp,
  }));
  const activeLongTasks = benchSnapshot.longTasks.filter((t) => t.active);
  const loadLongTasks = benchSnapshot.longTasks.filter((t) => !t.active);
  const topRequests = [...network.urls].sort((a, b) => b.bytes - a.bytes).slice(0, 20);
  delete network.urls;

  const byCheckpoint = {};
  for (const cpName of CHECKPOINT_NAMES) {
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
    videoMarkers: { clickSec, dragStartSec, uplianceStartSec, windowStartSec, notebookStartSec, endSec },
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
    timeline,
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
    `Path (~${Math.round(optRes.exploreDurationMs / 1000)}s active exploration): \`/\` Preload -> Enter \`/after-hours\` -> Camera Drag (\`CP1\`) -> Hover Upliance (\`CP2\`) -> Window Look, Drag & Zoom (\`CP3\`) -> Open Notebook & Flip (\`CP4\`).`,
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
    `## 2. Overall Exploration Runtime Summary (~${Math.round(optRes.exploreDurationMs / 1000)}s Active)`,
    '',
    '| Metric | Baseline (`main`) | Optimized (`perf`) | Delta |',
    '| --- | --- | --- | --- |',
    `| **Average FPS (Display rAF)** | ${mAll.avgFps} | ${oAll.avgFps} | ${pctDiff(mAll.avgFps, oAll.avgFps, false)} |`,
    `| **1% Low FPS (P99 frame time)** | ${mAll.low1Fps} | ${oAll.low1Fps} | ${pctDiff(mAll.low1Fps, oAll.low1Fps, false)} |`,
    `| **Max Frame Spike** | ${mAll.maxDtMs} ms | ${oAll.maxDtMs} ms | ${pctDiff(mAll.maxDtMs, oAll.maxDtMs)} |`,
    `| **Dropped Frames (>33.4 ms / >50 ms)** | ${mAll.jank33} / ${mAll.jank50} | ${oAll.jank33} / ${oAll.jank50} | ${pctDiff(mAll.jank33, oAll.jank33)} |`,
    `| **Active WebGL Rendered Frames** | ${mAll.renderedFrames} | ${oAll.renderedFrames} | — |`,
    `| **Avg Draw Calls / WebGL Frame** | ${mAll.avgDrawsPerRender} | ${oAll.avgDrawsPerRender} | ${pctDiff(mAll.avgDrawsPerRender, oAll.avgDrawsPerRender)} |`,
    `| **Total WebGL Draw Calls (Active)** | ${mAll.totalDrawCalls.toLocaleString('en-US')} | ${oAll.totalDrawCalls.toLocaleString('en-US')} | ${pctDiff(mAll.totalDrawCalls, oAll.totalDrawCalls)} |`,
    `| **Avg Triangles / WebGL Frame** | ${mAll.avgTrisPerRender.toLocaleString('en-US')} | ${oAll.avgTrisPerRender.toLocaleString('en-US')} | ${pctDiff(mAll.avgTrisPerRender, oAll.avgTrisPerRender)} |`,
    `| **Total Triangles Rendered (Active)** | ${mAll.totalTriangles.toLocaleString('en-US')} | ${oAll.totalTriangles.toLocaleString('en-US')} | ${pctDiff(mAll.totalTriangles, oAll.totalTriangles)} |`,
    `| **FBO Switches / WebGL Frame** | ${mAll.avgFboSwitchesPerRender} | ${oAll.avgFboSwitchesPerRender} | ${pctDiff(mAll.avgFboSwitchesPerRender, oAll.avgFboSwitchesPerRender)} |`,
    `| **Texture Uploads (\`texImage2D\`)** | ${mAll.texUploads} (${mAll.texUploadMb} MB) | ${oAll.texUploads} (${oAll.texUploadMb} MB) | ${pctDiff(mAll.texUploadMb, oAll.texUploadMb)} |`,
    `| **Runtime Long Tasks (>50 ms)** | ${mAll.longTaskCount} (${mAll.longTaskMs} ms) | ${oAll.longTaskCount} (${oAll.longTaskMs} ms) | ${pctDiff(mAll.longTaskMs, oAll.longTaskMs)} |`,
    `| **JS Heap at End** | ${mAll.heapMb ?? 'N/A'} MB | ${oAll.heapMb ?? 'N/A'} MB | ${mAll.heapMb && oAll.heapMb ? pctDiff(mAll.heapMb, oAll.heapMb) : '—'} |`,
    '',
    '## 3. Per-Checkpoint Breakdown',
    '',
  ];

  for (const cp of CHECKPOINT_NAMES) {
    const mc = mainRes.byCheckpoint[cp];
    const oc = optRes.byCheckpoint[cp];
    if (!mc || !oc) continue;
    lines.push(
      `### ${cp}`,
      '| Metric | Baseline (`main`) | Optimized (`perf`) |',
      '| --- | --- | --- |',
      `| Avg FPS / 1% Low FPS | ${mc.avgFps} / ${mc.low1Fps} | ${oc.avgFps} / ${oc.low1Fps} |`,
      `| Max Frame Spike | ${mc.maxDtMs} ms | ${oc.maxDtMs} ms |`,
      `| WebGL Rendered Frames | ${mc.renderedFrames} | ${oc.renderedFrames} |`,
      `| Draws / Frame · Total Draws | ${mc.avgDrawsPerRender} · ${mc.totalDrawCalls.toLocaleString('en-US')} | ${oc.avgDrawsPerRender} · ${oc.totalDrawCalls.toLocaleString('en-US')} |`,
      `| Avg Triangles / Frame · Total | ${mc.avgTrisPerRender.toLocaleString('en-US')} · ${mc.totalTriangles.toLocaleString('en-US')} | ${oc.avgTrisPerRender.toLocaleString('en-US')} · ${oc.totalTriangles.toLocaleString('en-US')} |`,
      `| Long Tasks (>50 ms) | ${mc.longTaskCount} (${mc.longTaskMs} ms) | ${oc.longTaskCount} (${oc.longTaskMs} ms) |`,
      ''
    );
  }

  return lines.join('\n');
}

function buildSideBySideHtml(mainRes, optRes, isFileMode = false) {
  const mSrc = isFileMode ? './main-exploration.webm' : '/main-exploration.webm';
  const oSrc = isFileMode ? './optimized-exploration.webm' : '/optimized-exploration.webm';
  const mData = {
    label: 'MAIN',
    dragStartSec: mainRes.videoMarkers?.dragStartSec ?? 0,
    timeline: mainRes.timeline || [],
  };
  const oData = {
    label: 'OPTIMIZED',
    dragStartSec: optRes.videoMarkers?.dragStartSec ?? 0,
    timeline: optRes.timeline || [],
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>After Hours Benchmark — main vs perf</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: #070b0d;
    color: #eee8dc;
    font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
  }
  .grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 4px;
    width: 100%;
    height: 100%;
    background: #06090b;
  }
  .panel {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: #090e10;
  }
  video {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: filter 0.35s ease;
  }
  .panel.fastforward video {
    filter: brightness(0.88) saturate(0.84) contrast(1.04);
  }
  .scrim {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 92px;
    background: linear-gradient(to bottom, rgba(7, 11, 13, 0.72), transparent);
    pointer-events: none;
    z-index: 4;
  }

  /* Precision top telemetry bar inspired by After Hours editorial palette */
  .hud {
    position: absolute;
    top: 10px;
    left: 10px;
    right: 10px;
    z-index: 10;
    pointer-events: none;
    background: rgba(11, 16, 19, 0.72);
    backdrop-filter: blur(12px) saturate(110%);
    -webkit-backdrop-filter: blur(12px) saturate(110%);
    border: 1px solid rgba(236, 224, 200, 0.14);
    border-top: 2px solid rgba(223, 186, 130, 0.75);
    border-radius: 4px;
    padding: 8px 13px;
    display: grid;
    grid-template-columns: minmax(118px, 1.05fr) auto auto auto auto auto;
    align-items: center;
    gap: 12px;
    font-variant-numeric: tabular-nums;
  }
  .hud-opt {
    border-top-color: rgba(143, 208, 181, 0.80);
  }

  .cell-meta {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    padding-right: 10px;
    border-right: 1px solid rgba(255, 255, 255, 0.08);
  }
  .branch-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 10px;
    font-weight: 600;
    letter-spacing: 0.14em;
    color: #dfba82;
  }
  .hud-opt .branch-row { color: #8fd0b5; }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #dfba82;
    flex-shrink: 0;
  }
  .hud-opt .dot { background: #8fd0b5; }
  .phase {
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-size: 13px;
    color: #eae3d5;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cell {
    display: flex;
    flex-direction: column;
    justify-content: center;
    padding-right: 12px;
    border-right: 1px solid rgba(255, 255, 255, 0.08);
    line-height: 1.08;
  }
  .val {
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: #f4efe6;
    white-space: nowrap;
  }
  .val-fps { font-size: 25px; }
  .val-md { font-size: 19px; }
  .val-sm { font-size: 17px; color: #e2dcd0; }
  .sub {
    margin-top: 3px;
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 9.5px;
    font-weight: 500;
    letter-spacing: 0.08em;
    color: #93a39f;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .tone-good { color: #9ad8bd; }
  .tone-mid { color: #e5c488; }
  .tone-bad { color: #e28479; }
  .tone-total-main { color: #eed8b5; }
  .tone-total-opt { color: #c4ebd9; }

  .cell-scope {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 3px;
    min-width: 112px;
  }
  .spark {
    display: block;
    background: rgba(5, 9, 11, 0.55);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 3px;
  }
  .dt-label {
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 9.5px;
    letter-spacing: 0.04em;
    color: #b4c0bd;
    white-space: nowrap;
  }

  /* Refined bottom-left transport strip for speedup & sync hold */
  .ff-sheen {
    position: absolute;
    inset: 0;
    z-index: 6;
    pointer-events: none;
    display: none;
    background: linear-gradient(
      90deg,
      transparent 0%,
      rgba(223, 186, 130, 0.05) 50%,
      transparent 100%
    );
    background-size: 200% 100%;
    animation: sheenSweep 1.35s linear infinite;
  }
  .panel.fastforward .ff-sheen { display: block; }
  @keyframes sheenSweep {
    from { background-position: 180% 0; }
    to { background-position: -20% 0; }
  }

  .transport {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 10;
    pointer-events: none;
    display: none;
    flex-direction: column;
    min-width: 340px;
    background: rgba(11, 16, 19, 0.80);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(223, 186, 130, 0.30);
    border-radius: 4px;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
  }
  .panel.fastforward .transport { display: flex; }

  .transport-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 8px 12px 7px;
  }
  .ff-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .ff-svg {
    width: 24px;
    height: 12px;
    display: block;
    flex-shrink: 0;
  }
  .ff-svg polygon {
    fill: #dfba82;
    opacity: 0.25;
    animation: chevronWave 0.9s ease-in-out infinite;
  }
  .ff-svg polygon:nth-child(2) { animation-delay: 0.15s; }
  .ff-svg polygon:nth-child(3) { animation-delay: 0.30s; }
  @keyframes chevronWave {
    0%, 100% { opacity: 0.22; }
    45% { opacity: 1; }
  }
  .ff-rate {
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.1em;
    color: #f0d7ac;
  }
  .ff-desc {
    font-family: Georgia, "Times New Roman", serif;
    font-style: italic;
    font-size: 12px;
    color: #d6d0c4;
  }
  .ff-clock {
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 11px;
    color: #dfba82;
    white-space: nowrap;
  }
  .ff-track {
    width: 100%;
    height: 2px;
    background: rgba(255, 255, 255, 0.08);
  }
  .ff-fill {
    height: 100%;
    width: 0%;
    background: #dfba82;
    transition: width 0.08s linear;
  }

  .sync-strip {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 10;
    pointer-events: none;
    display: none;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: rgba(11, 16, 19, 0.78);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border: 1px solid rgba(143, 208, 181, 0.28);
    border-radius: 4px;
    font-family: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
    font-size: 11px;
    letter-spacing: 0.08em;
    color: #c7e7d8;
    font-variant-numeric: tabular-nums;
  }
  .panel.waiting .sync-strip { display: flex; }
  .sync-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #8fd0b5;
    animation: quietPulse 1.4s ease-in-out infinite;
  }
  @keyframes quietPulse {
    0%, 100% { opacity: 0.35; }
    50% { opacity: 1; }
  }
</style>
</head>
<body>
  <div class="grid">
    <div id="pMain" class="panel">
      <video id="vMain" src="${mSrc}" muted playsinline ${isFileMode ? 'controls' : ''}></video>
      <div class="scrim"></div>
      <div class="hud hud-main" id="hudMain"></div>
      <div class="ff-sheen"></div>
      <div class="transport">
        <div class="transport-top">
          <div class="ff-left">
            <svg class="ff-svg" viewBox="0 0 24 12" aria-hidden="true">
              <polygon points="1,1 7,6 1,11"/>
              <polygon points="8,1 14,6 8,11"/>
              <polygon points="15,1 21,6 15,11"/>
            </svg>
            <span class="ff-rate" id="speedRate">6×</span>
            <span class="ff-desc">Compiling &amp; loading shaders</span>
          </div>
          <span class="ff-clock" id="speedClock">0.0s / 0.0s</span>
        </div>
        <div class="ff-track"><div class="ff-fill" id="speedFill"></div></div>
      </div>
    </div>
    <div id="pOpt" class="panel">
      <video id="vOpt" src="${oSrc}" muted playsinline ${isFileMode ? 'controls' : ''}></video>
      <div class="scrim"></div>
      <div class="hud hud-opt" id="hudOpt"></div>
      <div class="sync-strip"><span class="sync-dot"></span><span id="syncText">READY · SYNCING CAMERA DRAG</span></div>
    </div>
  </div>
  <script>
    const DATA = ${JSON.stringify({ main: mData, opt: oData })};
    const v1 = document.getElementById('vMain');
    const v2 = document.getElementById('vOpt');
    const pMain = document.getElementById('pMain');
    const pOpt = document.getElementById('pOpt');
    const speedRate = document.getElementById('speedRate');
    const speedClock = document.getElementById('speedClock');
    const speedFill = document.getElementById('speedFill');
    const syncText = document.getElementById('syncText');

    function mountHud(el, isOpt) {
      el.innerHTML = \`
        <div class="cell-meta">
          <div class="branch-row"><span class="dot"></span><span>\${isOpt ? 'OPTIMIZED · PERF' : 'BASELINE · MAIN'}</span></div>
          <span class="phase" data-role="phase">Loading room</span>
        </div>
        <div class="cell">
          <span class="val val-fps" data-role="fps">--</span>
          <span class="sub" data-role="low">FPS · 1% --</span>
        </div>
        <div class="cell">
          <span class="val val-md \${isOpt ? 'tone-total-opt' : 'tone-total-main'}" data-role="totalTris">0</span>
          <span class="sub">TOTAL TRIS</span>
        </div>
        <div class="cell">
          <span class="val val-sm" data-role="tris">--</span>
          <span class="sub" data-role="draws">DRAWS --</span>
        </div>
        <div class="cell">
          <span class="val val-sm" data-role="heap">-- MB</span>
          <span class="sub" data-role="vram">VRAM -- MB</span>
        </div>
        <div class="cell-scope">
          <canvas class="spark" width="114" height="30"></canvas>
          <span class="dt-label" data-role="dt">-- ms · 0.0s</span>
        </div>
      \`;
      return {
        phase: el.querySelector('[data-role="phase"]'),
        fps: el.querySelector('[data-role="fps"]'),
        low: el.querySelector('[data-role="low"]'),
        totalTris: el.querySelector('[data-role="totalTris"]'),
        tris: el.querySelector('[data-role="tris"]'),
        draws: el.querySelector('[data-role="draws"]'),
        heap: el.querySelector('[data-role="heap"]'),
        vram: el.querySelector('[data-role="vram"]'),
        dt: el.querySelector('[data-role="dt"]'),
        ctx: el.querySelector('canvas').getContext('2d'),
        isOpt,
      };
    }

    const h1 = mountHud(document.getElementById('hudMain'), false);
    const h2 = mountHud(document.getElementById('hudOpt'), true);

    function findSampleIdx(timeline, tSec) {
      if (!timeline.length) return -1;
      let lo = 0, hi = timeline.length - 1, ans = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (timeline[mid].tSec <= tSec) { ans = mid; lo = mid + 1; }
        else hi = mid - 1;
      }
      return ans;
    }

    function fmtTris(n) {
      if (!n) return '--';
      if (n >= 1000000) return (n / 1000000).toFixed(2) + 'M';
      if (n >= 1000) return Math.round(n / 1000) + 'K';
      return String(n);
    }

    function fmtTotalTris(n) {
      if (!n) return '0';
      if (n >= 1000000000) return (n / 1000000000).toFixed(2) + 'B';
      if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
      if (n >= 1000) return Math.round(n / 1000) + 'K';
      return String(n);
    }

    function updatePanelHud(hud, data, tSec) {
      const idx = findSampleIdx(data.timeline, tSec);
      if (idx < 0) return;
      const s = data.timeline[idx];
      hud.phase.textContent = (s.cp || '').replace(/^CP\\d+:\\s*/, '') || 'Boot';
      hud.fps.textContent = String(s.fps);
      hud.fps.className = 'val val-fps ' + (s.fps >= 22 ? 'tone-good' : s.fps >= 12 ? 'tone-mid' : 'tone-bad');
      hud.low.textContent = 'FPS · 1% ' + s.low1Fps;
      hud.totalTris.textContent = fmtTotalTris(s.totalTris);
      hud.tris.textContent = fmtTris(s.tris);
      hud.draws.textContent = 'DRAWS ' + (s.draws || 0);
      hud.heap.textContent = s.heapMb != null ? Math.round(s.heapMb) + ' MB' : '--';
      hud.vram.textContent = 'VRAM ' + (s.texMb != null ? s.texMb.toFixed(0) + ' MB' : '--');
      hud.dt.textContent = s.dt.toFixed(1) + ' ms · ' + tSec.toFixed(1) + 's';

      const ctx = hud.ctx;
      const W = 114, H = 30;
      ctx.clearRect(0, 0, W, H);

      // Subtle 16.7ms (60Hz) and 33.3ms (30Hz) horizontal guides
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 2]);
      const y16 = H - (16.7 / 66.7) * H;
      const y33 = H - (33.3 / 66.7) * H;
      ctx.beginPath();
      ctx.moveTo(0, y16); ctx.lineTo(W, y16);
      ctx.moveTo(0, y33); ctx.lineTo(W, y33);
      ctx.stroke();
      ctx.setLineDash([]);

      const count = 46;
      const start = Math.max(0, idx - count + 1);
      const len = idx - start + 1;
      if (len < 2) return;

      const strokeCol = hud.isOpt ? '#8fd0b5' : '#dfba82';
      const fillGrad = ctx.createLinearGradient(0, 0, 0, H);
      fillGrad.addColorStop(0, hud.isOpt ? 'rgba(143, 208, 181, 0.28)' : 'rgba(223, 186, 130, 0.28)');
      fillGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');

      ctx.beginPath();
      for (let i = 0; i < len; i++) {
        const ms = data.timeline[start + i].dt;
        const x = (i / (count - 1)) * W;
        const y = Math.max(2, Math.min(H - 1, H - (ms / 66.7) * (H - 2)));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      ctx.stroke();

      const lastX = ((len - 1) / (count - 1)) * W;
      ctx.lineTo(lastX, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fillStyle = fillGrad;
      ctx.fill();
    }

    window.__START_BOTH__ = async () => {
      v1.currentTime = 0; v2.currentTime = 0;
      v1.playbackRate = 1.0; v2.playbackRate = 1.0;
      let syncPhase = 'initial';
      const catchupNeeded = DATA.main.dragStartSec > DATA.opt.dragStartSec + 0.35;
      const rate = catchupNeeded ? Math.min(8, Math.max(3, Math.ceil((DATA.main.dragStartSec - DATA.opt.dragStartSec) / 3.2))) : 1;
      speedRate.textContent = rate + '×';
      syncText.textContent = 'READY AT ' + DATA.opt.dragStartSec.toFixed(1) + 's · HOLDING FOR MAIN';

      await Promise.all([v1.play(), v2.play()]);

      const frame = () => {
        if (catchupNeeded && syncPhase === 'initial' && v2.currentTime >= DATA.opt.dragStartSec && v1.currentTime < DATA.main.dragStartSec - 0.15) {
          syncPhase = 'catchup';
          v2.pause();
          v1.playbackRate = rate;
          pMain.classList.add('fastforward');
          pOpt.classList.add('waiting');
        }
        if (syncPhase === 'catchup') {
          const span = Math.max(0.1, DATA.main.dragStartSec - DATA.opt.dragStartSec);
          const pct = Math.max(0, Math.min(100, ((v1.currentTime - DATA.opt.dragStartSec) / span) * 100));
          speedFill.style.width = pct.toFixed(1) + '%';
          speedClock.textContent = v1.currentTime.toFixed(1) + 's / ' + DATA.main.dragStartSec.toFixed(1) + 's';
          if (v1.currentTime >= DATA.main.dragStartSec || v1.ended) {
            syncPhase = 'synced';
            v1.playbackRate = 1.0;
            pMain.classList.remove('fastforward');
            pOpt.classList.remove('waiting');
            v2.play();
          }
        }
        updatePanelHud(h1, DATA.main, v1.currentTime);
        updatePanelHud(h2, DATA.opt, v2.currentTime);
        if (!v1.ended || !v2.ended) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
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
    viewport: { width: 1600, height: 504 },
    deviceScaleFactor: 1,
    recordVideo: { dir: outDir, size: { width: 1600, height: 504 } },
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
    }, null, { timeout: 120000 });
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
      rawHud: opts.rawHud,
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
      rawHud: opts.rawHud,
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
