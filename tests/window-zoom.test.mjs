// Verifies window-view wheel zoom progress stepping and FOV magnification math.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  stepWindowZoom,
  WINDOW_MAX_ZOOM_SCALE,
  windowZoomFov,
} from '../components/workbench/cameraZoom.mjs';

test('windowZoomFov leaves base FOV untouched at 0 and magnifies by WINDOW_MAX_ZOOM_SCALE at 1', () => {
  const baseFov = 45;
  assert.equal(windowZoomFov(baseFov, 0), baseFov);

  const zoomedFov = windowZoomFov(baseFov, 1);
  const magnification = Math.tan((baseFov * Math.PI) / 360) / Math.tan((zoomedFov * Math.PI) / 360);
  assert.ok(Math.abs(magnification - WINDOW_MAX_ZOOM_SCALE) < 1e-9);
  assert.ok(Math.abs(magnification - 2.85) < 1e-9);
});

test('stepWindowZoom eases smoothly toward any wheel target, settles cleanly, and respects reduced motion', () => {
  let progress = 0;
  for (let i = 0; i < 3; i += 1) {
    progress = stepWindowZoom(progress, 0.75, 0.05, false);
  }
  assert.ok(progress > 0 && progress < 0.75, `Expected partial zoom progress, got ${progress}`);

  for (let i = 0; i < 40; i += 1) {
    progress = stepWindowZoom(progress, 0.75, 0.05, false);
  }
  assert.equal(progress, 0.75);

  const zoomedOut = stepWindowZoom(progress, 0, 0.05, false);
  assert.ok(zoomedOut > 0 && zoomedOut < 0.75, `Expected partial zoom-out progress, got ${zoomedOut}`);

  let back = zoomedOut;
  for (let i = 0; i < 40; i += 1) {
    back = stepWindowZoom(back, 0, 0.05, false);
  }
  assert.equal(back, 0);

  assert.equal(stepWindowZoom(0, 1, 0.016, true), 1);
  assert.equal(stepWindowZoom(1, 0, 0.016, true), 0);
});
