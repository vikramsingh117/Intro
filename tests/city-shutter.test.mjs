// Verifies byte-weighted city/train sideload tracking, GLTF dependency extraction, and window shutter motion.
// Confirms manifest sizes match the repository assets and shutter slats never overshoot the upper cassette.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  CITY_DOWNLOAD_WEIGHT,
  CITY_MODEL_URL,
  KNOWN_CITY_ASSET_BYTES,
  SHUTTER_DIMENSIONS,
  TRAIN_MODEL_URL,
  computeShutterBottomRail,
  computeShutterSlatLayout,
  createCityLoadTracker,
  extractGltfAssetUrls,
  stepShutterOpen,
} from '../components/workbench/cityLoadProgress.mjs';

test('known city and train asset manifest matches files on disk', async () => {
  const publicDir = path.resolve('public');
  const discovered = new Set([CITY_MODEL_URL, TRAIN_MODEL_URL]);

  for (const modelUrl of [CITY_MODEL_URL, TRAIN_MODEL_URL]) {
    const raw = await fs.readFile(path.join(publicDir, modelUrl.slice(1)), 'utf8');
    const gltf = JSON.parse(raw);
    for (const dep of extractGltfAssetUrls(modelUrl, gltf)) discovered.add(dep);
  }

  assert.deepEqual([...discovered].sort(), Object.keys(KNOWN_CITY_ASSET_BYTES).sort());
  for (const [url, expectedBytes] of Object.entries(KNOWN_CITY_ASSET_BYTES)) {
    const stat = await fs.stat(path.join(publicDir, url.slice(1)));
    assert.equal(stat.size, expectedBytes, `Expected exact byte size for ${url}`);
  }
});

test('extractGltfAssetUrls resolves relative URIs and ignores embedded data URIs', () => {
  const urls = extractGltfAssetUrls('/models/city/optimized.gltf', {
    buffers: [{ uri: 'scene.bin' }, { uri: 'data:application/octet-stream;base64,AA==' }],
    images: [{ uri: 'optimized/base.webp' }, { uri: 'scene.bin' }],
  });
  assert.deepEqual(urls, ['/models/city/scene.bin', '/models/city/optimized/base.webp']);
});

test('city load tracker tracks monotonic byte progress up to download weight before ready', () => {
  const tracker = createCityLoadTracker({
    '/models/city/optimized.gltf': 100,
    '/models/train/scene.gltf': 300,
  });
  let notifications = 0;
  const unsubscribe = tracker.subscribe(() => { notifications += 1; });

  assert.equal(tracker.getSnapshot().progress, 0);
  assert.equal(tracker.getSnapshot().ready, false);

  tracker.setBytesLoaded('/models/city/optimized.gltf', 100);
  assert.equal(tracker.getSnapshot().downloadProgress, 0.25);
  assert.ok(Math.abs(tracker.getSnapshot().progress - 0.25 * CITY_DOWNLOAD_WEIGHT) < 1e-9);

  // Increasing an expected size never causes progress to move backward.
  tracker.setFileSize('/models/train/scene.gltf', 500);
  assert.ok(tracker.getSnapshot().downloadProgress >= 0.25);

  tracker.setBytesLoaded('/models/train/scene.gltf', 500);
  assert.equal(tracker.getSnapshot().downloadProgress, 1);
  assert.equal(tracker.getSnapshot().progress, CITY_DOWNLOAD_WEIGHT);
  assert.equal(tracker.getSnapshot().ready, false);

  tracker.markReady();
  assert.equal(tracker.getSnapshot().progress, 1);
  assert.equal(tracker.getSnapshot().ready, true);
  assert.ok(notifications >= 3);
  unsubscribe();
});

test('shutter motion eases gradually toward target and respects reduced motion', () => {
  const stepped = stepShutterOpen(0, 1, 0.05, false);
  assert.ok(stepped > 0 && stepped < 0.1, `Expected gradual step, got ${stepped}`);
  assert.equal(stepShutterOpen(0.2, 0.85, 0.016, true), 0.85);
});

test('shutter slats fill window when closed and roll cleanly inside top cassette when open', () => {
  const bottomClosed = computeShutterSlatLayout(0, 0);
  const topClosed = computeShutterSlatLayout(0, SHUTTER_DIMENSIONS.slatCount - 1);
  assert.equal(bottomClosed.visible, true);
  assert.equal(topClosed.visible, true);
  assert.ok(bottomClosed.y > SHUTTER_DIMENSIONS.bottomY);
  assert.ok(topClosed.y < SHUTTER_DIMENSIONS.cassetteBottomY);

  for (let i = 0; i < SHUTTER_DIMENSIONS.slatCount; i += 1) {
    const mid = computeShutterSlatLayout(0.5, i);
    if (mid.visible) {
      const topEdge = mid.y + (SHUTTER_DIMENSIONS.slatHeight * mid.scaleY) / 2;
      assert.ok(topEdge <= SHUTTER_DIMENSIONS.cassetteBottomY + 1e-6);
    }
    const open = computeShutterSlatLayout(1, i);
    assert.equal(open.visible, false);
  }

  assert.equal(computeShutterBottomRail(0).visible, true);
  assert.equal(computeShutterBottomRail(1).visible, false);
});
