// Verifies the shadow cursor triggers target hover only while visible over the control,
// with edge hysteresis so CSS hover transforms do not flicker at the boundary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isShadowCursorOnTarget } from '../components/workbench/shadowCursorHover.mjs';

test('shadow cursor hovers target only when visible and inside target bounds', () => {
  const buttonRect = { left: 100, top: 200, right: 138, bottom: 240, width: 38, height: 40 };

  assert.equal(isShadowCursorOnTarget({ left: 80, top: 220, width: 0, height: 0 }, buttonRect, 0.8), false);
  assert.equal(isShadowCursorOnTarget({ left: 119, top: 220, width: 0, height: 0 }, buttonRect, 0.05), false);
  assert.equal(isShadowCursorOnTarget({ left: 119, top: 220, width: 0, height: 0 }, buttonRect, 0.8), true);
  assert.equal(isShadowCursorOnTarget({ left: 138, top: 220, width: 0, height: 0 }, buttonRect, 0.82), true);

  // When already hovered, shifting the button 2px left during its CSS hover transform stays hovered.
  const shiftedRect = { left: 98, top: 200, right: 136, bottom: 240, width: 38, height: 40 };
  assert.equal(isShadowCursorOnTarget({ left: 138, top: 220, width: 0, height: 0 }, shiftedRect, 0.85, false), false);
  assert.equal(isShadowCursorOnTarget({ left: 138, top: 220, width: 0, height: 0 }, shiftedRect, 0.85, true), true);

  // Fade-out clears hover even while the cursor remains centered on the button.
  assert.equal(isShadowCursorOnTarget({ left: 119, top: 220, width: 0, height: 0 }, shiftedRect, 0.08, true), false);
});
