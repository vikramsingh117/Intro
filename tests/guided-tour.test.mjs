import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOUR_COUNTDOWN_MS,
  TOUR_STEPS,
  TOTAL_TOUR_MS,
  TOUR_EVENT_PREFIX,
  appendDebugLog,
  computeTourProgress,
  createDebugEvent,
  evaluateCheckGate,
  formatTourDuration,
} from '../components/workbench/tourEngine.mjs';

test('tour steps cover room, notebook, paper toss, outside window, upliance, and monitor apps with check names', () => {
  const ids = TOUR_STEPS.map(step => step.id);
  assert.ok(ids.includes('room-arrival'));
  assert.ok(ids.includes('room-interactions'));
  assert.ok(!ids.includes('notebook-showcase'));
  assert.ok(ids.includes('paper-toss'));
  assert.ok(ids.includes('window-outside'));
  assert.ok(ids.includes('cat-to-upliance'));
  assert.ok(ids.includes('upliance-focus'));
  assert.ok(ids.includes('cat-to-monitor'));
  assert.ok(!ids.includes('monitor-about'));
  assert.ok(ids.includes('monitor-projects'));
  assert.ok(ids.includes('monitor-credits'));
  assert.equal(ids[ids.indexOf('room-interactions') + 1], 'paper-toss');
  assert.equal(ids[ids.indexOf('paper-toss') + 1], 'window-outside');
  assert.equal(ids[ids.indexOf('cat-to-monitor') + 1], 'monitor-projects');
  assert.equal(ids[ids.indexOf('monitor-projects') + 1], 'monitor-credits');

  for (const step of TOUR_STEPS) {
    assert.ok(step.minDurationMs > 0);
    assert.ok(step.maxWaitMs >= step.minDurationMs);
    assert.ok(typeof step.checkName === 'string' && step.checkName.length > 0);
    assert.ok(typeof step.waitingLabel === 'string' && step.waitingLabel.length > 0);
  }
  assert.ok(TOTAL_TOUR_MS > 60000);
  assert.equal(TOUR_COUNTDOWN_MS, 3000);

  // Floating narrative stays left until zooming into Upliance, then stays right until the end.
  const uplianceIdx = ids.indexOf('upliance-focus');
  TOUR_STEPS.forEach((step, idx) => {
    assert.equal(step.side, idx >= uplianceIdx ? 'right' : 'left');
  });
});

test('formatTourDuration formats remaining seconds cleanly as m:ss', () => {
  assert.equal(formatTourDuration(0), '0:00');
  assert.equal(formatTourDuration(5200), '0:06');
  assert.equal(formatTourDuration(60000), '1:00');
  assert.equal(formatTourDuration(79100), '1:20');
});

test('computeTourProgress tracks remaining time, percentage, and components left', () => {
  const start = computeTourProgress(TOUR_STEPS, 0, 0);
  assert.equal(start.remainingComponents, TOUR_STEPS.length - 1);
  assert.equal(start.remainingMs, TOTAL_TOUR_MS);
  assert.equal(start.percent, 0);

  const mid = computeTourProgress(TOUR_STEPS, 2, 4000);
  const expectedDone = TOUR_STEPS[0].minDurationMs + TOUR_STEPS[1].minDurationMs + 4000;
  assert.equal(mid.completedComponents, 2);
  assert.equal(mid.remainingComponents, TOUR_STEPS.length - 3);
  assert.equal(mid.elapsedMs, expectedDone);
  assert.equal(mid.remainingMs, TOTAL_TOUR_MS - expectedDone);
  assert.ok(mid.percent > 0 && mid.percent < 100);
});

test('evaluateCheckGate waits for readiness check even after minDurationMs elapses', () => {
  const stillRunning = evaluateCheckGate({
    checkPassed: true,
    elapsedInStepMs: 2000,
    minDurationMs: 5000,
    maxWaitMs: 15000,
  });
  assert.equal(stillRunning.ready, false);
  assert.equal(stillRunning.reason, 'running');

  const waitingForCheck = evaluateCheckGate({
    checkPassed: false,
    elapsedInStepMs: 6000,
    minDurationMs: 5000,
    maxWaitMs: 15000,
  });
  assert.equal(waitingForCheck.ready, false);
  assert.equal(waitingForCheck.minDurationMet, true);
  assert.equal(waitingForCheck.reason, 'waiting_for_check');

  const passed = evaluateCheckGate({
    checkPassed: true,
    elapsedInStepMs: 6200,
    minDurationMs: 5000,
    maxWaitMs: 15000,
  });
  assert.equal(passed.ready, true);
  assert.equal(passed.reason, 'passed');

  const fallback = evaluateCheckGate({
    checkPassed: false,
    elapsedInStepMs: 15000,
    minDurationMs: 5000,
    maxWaitMs: 15000,
  });
  assert.equal(fallback.ready, true);
  assert.equal(fallback.timedOut, true);
  assert.equal(fallback.reason, 'timeout_fallback');
});

test('debug event helpers prefix event names and bound debug log size', () => {
  const event = createDebugEvent('check', { stepId: 'window-outside', passed: true });
  assert.equal(event.event, `${TOUR_EVENT_PREFIX}:check`);
  assert.equal(event.stepId, 'window-outside');
  assert.ok(event.timestamp);

  let log = [];
  for (let i = 0; i < 10; i += 1) {
    log = appendDebugLog(log, { i }, 5);
  }
  assert.equal(log.length, 5);
  assert.deepEqual(log.map(entry => entry.i), [5, 6, 7, 8, 9]);
});
