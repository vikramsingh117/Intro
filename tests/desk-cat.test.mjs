import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DESK_Y,
  SPOTS,
  stepDeskCatSimulation,
} from '../components/workbench/deskCatStates.mjs';

test('reduced mode keeps the desk cat sleeping cleanly', () => {
  const sim = {
    state: 'walkToNotebook',
    x: SPOTS.sleepStart.x,
    y: DESK_Y,
    z: SPOTS.sleepStart.z,
    stateStartMs: 1000,
    lastTickMs: 1000,
  };
  const step = stepDeskCatSimulation(sim, { now: 1200, reduced: true });
  assert.deepEqual(step, {
    anim: 'sleep',
    frame: 0,
    flipX: false,
    nextState: null,
    enteredMonitor: false,
  });
});

test('hold flags pause transitions until released before monitoring jump', () => {
  const onUpliance = {
    state: 'uplianceLick',
    x: SPOTS.uplianceTop.x,
    y: SPOTS.uplianceTop.y,
    z: SPOTS.uplianceTop.z,
    stateStartMs: 1,
    lastTickMs: 1,
  };
  const heldUpliance = stepDeskCatSimulation(onUpliance, { now: 10000, holdOnUpliance: true });
  assert.equal(onUpliance.state, 'uplianceLick');
  assert.equal(heldUpliance.nextState, null);

  const releasedUpliance = stepDeskCatSimulation(onUpliance, { now: 10050, holdOnUpliance: false });
  assert.equal(onUpliance.state, 'jumpBackLeft');
  assert.equal(releasedUpliance.nextState, 'jumpBackLeft');
  assert.equal(releasedUpliance.flipX, true);

  const beforeMonitor = {
    state: 'deskRightIdle',
    x: SPOTS.deskRightEdge.x,
    y: DESK_Y,
    z: SPOTS.deskRightEdge.z,
    stateStartMs: 1,
    lastTickMs: 1,
  };
  const heldMonitor = stepDeskCatSimulation(beforeMonitor, { now: 10000, holdBeforeMonitor: true });
  assert.equal(beforeMonitor.state, 'deskRightIdle');
  assert.equal(heldMonitor.nextState, null);

  const jumpMonitor = stepDeskCatSimulation(beforeMonitor, { now: 10050, holdBeforeMonitor: false });
  assert.equal(beforeMonitor.state, 'longJumpToMonitor');
  assert.equal(jumpMonitor.nextState, 'longJumpToMonitor');

  beforeMonitor.stateStartMs = 1;
  const arrived = stepDeskCatSimulation(beforeMonitor, { now: 5000 });
  assert.equal(beforeMonitor.state, 'inMonitor');
  assert.equal(arrived.enteredMonitor, true);
});
