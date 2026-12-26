import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WORKING_STATES,
  initialWorkingIndex,
  nextWorkingIndex,
} from '../components/workbench/mascotBehavior.mjs';

test('initialWorkingIndex selects starting pose per monitor window category', () => {
  assert.equal(WORKING_STATES[initialWorkingIndex('Terminal')], 'running-commands-fluid');
  assert.equal(WORKING_STATES[initialWorkingIndex('Projects')], 'using-tool');
  assert.equal(WORKING_STATES[initialWorkingIndex('AI Assistant')], 'using-tool-fluid');
});

test('nextWorkingIndex advances once when completed animation matches current state and wraps', () => {
  let idx = initialWorkingIndex('Terminal'); // 0: running-commands-fluid
  idx = nextWorkingIndex(idx, 'running-commands-fluid');
  assert.equal(WORKING_STATES[idx], 'using-tool');

  // Duplicate animationend from another frame in the same SVG must not double-advance.
  assert.equal(nextWorkingIndex(idx, 'running-commands-fluid'), idx);

  idx = nextWorkingIndex(idx, 'using-tool');
  assert.equal(WORKING_STATES[idx], 'using-tool-fluid');

  idx = nextWorkingIndex(idx, 'using-tool-fluid');
  assert.equal(WORKING_STATES[idx], 'running-commands-fluid');
});
