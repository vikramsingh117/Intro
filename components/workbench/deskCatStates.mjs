// Pure sprite sheet layout, desk waypoints, and state-machine transitions for the 3D desk cat.

export const SHEET_COLS = 8;
export const SHEET_ROWS = 14;
export const ROW_FROM_BOTTOM = {
  longJumpRight: 0,
  runRight: 1,
  jumpDownFront: 2,
  facingBack: 3,
  jumpUpBack: 4,
  walkUp: 5,
  walkDownRight: 6,
  walk: 7,
  meowPaw: 8,
  lick: 9,
  idleLookBack: 10,
  idle: 11,
  wake: 12,
  sleep: 13,
};

export const FRAMES_BY_ANIM = {
  sleep: 8,
  wake: 8,
  idle: 8,
  idleLookBack: 8,
  lick: 8,
  meowPaw: 8,
  walk: 8,
  walkDownRight: 8,
  walkUp: 7,
  jumpUpBack: 8,
  facingBack: 7,
  jumpDownFront: 8,
  runRight: 8,
  longJumpRight: 7,
};

export const DESK_Y = -1.48;
export const NOTEBOOK_TOP_Y = -1.36;
export const SILL_Y = -0.67;
export const UPLIANCE_TOP_Y = -0.35;

export const PLANE_W = 1.05;
export const PLANE_H = 1.05;
export const WALK_SPEED = 0.78;
export const RUN_SPEED_START = 1.45;
export const RUN_SPEED_END = 3.65;

export const SPOTS = {
  sleepStart: { x: 3.15, y: DESK_Y, z: 1.18 },
  notebookTop: { x: -1.42, y: NOTEBOOK_TOP_Y, z: 0.65 },
  deskBack: { x: -2.35, y: DESK_Y, z: -2.05 },
  windowSill: { x: -2.55, y: SILL_Y, z: -2.82 },
  deskReturn: { x: -2.35, y: DESK_Y, z: -1.85 },
  walkRightEnd: { x: -0.15, y: DESK_Y, z: 0.45 },
  deskRightEdge: { x: 4.05, y: DESK_Y, z: 0.35 },
  monitorEdge: { x: 3.38, y: -0.25, z: -0.46 },
  uplianceTop: { x: 6.55, y: UPLIANCE_TOP_Y, z: -0.15 },
};

export const RUN_TOTAL_DIST = Math.hypot(
  SPOTS.deskRightEdge.x - SPOTS.walkRightEnd.x,
  SPOTS.deskRightEdge.z - SPOTS.walkRightEnd.z,
);

export const MOTION_FPS = 7.5 * 0.85;
export const IDLE_FPS = 1.8 * 0.85;
export const SLEEP_FPS = 2.2 * 0.85;
export const LICK_FPS = 2.0;
export const MEOW_PAW_FPS = 3.2;

export const WAKE_SEQUENCE = [
  { anim: 'sleep', frame: 4, dur: 1 / MOTION_FPS },
  { anim: 'sleep', frame: 6, dur: 1 / MOTION_FPS },
  { anim: 'sleep', frame: 7, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 0, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 1, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 2, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 3, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 4, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 5, dur: 0.46 },
  { anim: 'wake', frame: 6, dur: 0.46 },
  { anim: 'wake', frame: 7, dur: 1 / MOTION_FPS },
];

export function keyboardArcY(x) {
  if (x < 0.25 || x > 2.75) return DESK_Y;
  const t = (x - 0.25) / 2.5;
  return DESK_Y + 0.16 * Math.sin(t * Math.PI);
}

/** Advances the desk cat simulation by one frame and returns the sprite animation plus any transition event. */
export function stepDeskCatSimulation(sim, { now, reduced = false, holdOnUpliance = false, holdBeforeMonitor = false }) {
  if (!sim.stateStartMs) {
    sim.stateStartMs = now;
    sim.lastTickMs = now;
  }
  const elapsed = (now - sim.stateStartMs) / 1000;
  const dt = Math.min(0.14, Math.max(0.001, (now - sim.lastTickMs) / 1000));
  sim.lastTickMs = now;

  let anim = 'idle';
  let frame = 0;
  let flipX = false;
  let nextState = null;
  let enteredMonitor = false;

  const transition = (state, initialAnim, initialFlipX = false) => {
    sim.state = state;
    sim.stateStartMs = now;
    nextState = state;
    anim = initialAnim;
    frame = 0;
    flipX = initialFlipX;
  };

  if (reduced) {
    return { anim: 'sleep', frame: 0, flipX: false, nextState, enteredMonitor };
  }

  if (sim.state === 'sleeping') {
    anim = 'sleep';
    frame = Math.floor(elapsed * SLEEP_FPS) % 4;
  } else if (sim.state === 'waking') {
    let acc = 0;
    let hit = null;
    for (let i = 0; i < WAKE_SEQUENCE.length; i += 1) {
      acc += WAKE_SEQUENCE[i].dur;
      if (elapsed < acc) {
        hit = WAKE_SEQUENCE[i];
        break;
      }
    }
    if (hit) {
      anim = hit.anim;
      frame = hit.frame;
    } else {
      transition('wakeIdle', 'idle');
    }
  } else if (sim.state === 'wakeIdle') {
    const step = Math.floor(elapsed * IDLE_FPS);
    if (step >= FRAMES_BY_ANIM.idle) {
      transition('walkToNotebook', 'walk', true);
    } else {
      anim = 'idle';
      frame = step;
    }
  } else if (sim.state === 'walkToNotebook') {
    const target = SPOTS.notebookTop;
    const dx = target.x - sim.x;
    const dz = target.z - sim.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.05) {
      sim.x = target.x;
      sim.y = target.y;
      sim.z = target.z;
      transition('atNotebook', 'meowPaw');
    } else {
      const step = Math.min(dist, WALK_SPEED * dt);
      sim.x += (dx / dist) * step;
      sim.z += (dz / dist) * step;
      sim.y = sim.x < -0.4
        ? DESK_Y + (NOTEBOOK_TOP_Y - DESK_Y) * Math.min(1, (-0.4 - sim.x) / 0.6)
        : keyboardArcY(sim.x);
      anim = 'walk';
      frame = Math.floor(elapsed * MOTION_FPS) % FRAMES_BY_ANIM.walk;
      flipX = true;
    }
  } else if (sim.state === 'atNotebook') {
    const step = Math.floor(elapsed * MEOW_PAW_FPS);
    if (step >= FRAMES_BY_ANIM.meowPaw) {
      transition('walkToWindow', 'walkUp');
    } else {
      anim = 'meowPaw';
      frame = step;
    }
  } else if (sim.state === 'walkToWindow') {
    const target = SPOTS.deskBack;
    const dx = target.x - sim.x;
    const dz = target.z - sim.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.05) {
      sim.x = target.x;
      sim.y = DESK_Y;
      sim.z = target.z;
      transition('jumpToWindow', 'jumpUpBack');
    } else {
      const step = Math.min(dist, WALK_SPEED * dt);
      sim.x += (dx / dist) * step;
      sim.z += (dz / dist) * step;
      sim.y = sim.z > 0.05
        ? NOTEBOOK_TOP_Y + (DESK_Y - NOTEBOOK_TOP_Y) * Math.min(1, (0.65 - sim.z) / 0.6)
        : DESK_Y;
      anim = 'walkUp';
      frame = Math.floor(elapsed * MOTION_FPS) % FRAMES_BY_ANIM.walkUp;
    }
  } else if (sim.state === 'jumpToWindow') {
    const duration = FRAMES_BY_ANIM.jumpUpBack / MOTION_FPS;
    const t = Math.min(1, elapsed / duration);
    const from = SPOTS.deskBack;
    const to = SPOTS.windowSill;
    if (t >= 1) {
      sim.x = to.x;
      sim.y = to.y;
      sim.z = to.z;
      transition('onWindow', 'facingBack');
    } else {
      sim.x = from.x + (to.x - from.x) * t;
      sim.z = from.z + (to.z - from.z) * t;
      sim.y = from.y + (to.y - from.y) * t + 0.52 * Math.sin(t * Math.PI);
      anim = 'jumpUpBack';
      frame = Math.min(FRAMES_BY_ANIM.jumpUpBack - 1, Math.floor(t * FRAMES_BY_ANIM.jumpUpBack));
    }
  } else if (sim.state === 'onWindow') {
    anim = 'facingBack';
    frame = Math.floor(elapsed * IDLE_FPS) % FRAMES_BY_ANIM.facingBack;
  } else if (sim.state === 'jumpFromWindow') {
    const duration = FRAMES_BY_ANIM.jumpDownFront / MOTION_FPS;
    const t = Math.min(1, elapsed / duration);
    const from = SPOTS.windowSill;
    const to = SPOTS.deskReturn;
    if (t >= 1) {
      sim.x = to.x;
      sim.y = to.y;
      sim.z = to.z;
      transition('walkRight', 'walkDownRight');
    } else {
      sim.x = from.x + (to.x - from.x) * t;
      sim.z = from.z + (to.z - from.z) * t;
      sim.y = from.y + (to.y - from.y) * t + 0.35 * Math.sin(t * Math.PI);
      anim = 'jumpDownFront';
      frame = Math.min(FRAMES_BY_ANIM.jumpDownFront - 1, Math.floor(t * FRAMES_BY_ANIM.jumpDownFront));
    }
  } else if (sim.state === 'walkRight') {
    const cycleDuration = FRAMES_BY_ANIM.walkDownRight / MOTION_FPS;
    const t = Math.min(1, elapsed / cycleDuration);
    const from = SPOTS.deskReturn;
    const to = SPOTS.walkRightEnd;
    if (t >= 1) {
      sim.x = to.x;
      sim.y = to.y;
      sim.z = to.z;
      transition('runRight', 'runRight');
    } else {
      sim.x = from.x + (to.x - from.x) * t;
      sim.z = from.z + (to.z - from.z) * t;
      sim.y = DESK_Y;
      anim = 'walkDownRight';
      frame = Math.min(FRAMES_BY_ANIM.walkDownRight - 1, Math.floor(t * FRAMES_BY_ANIM.walkDownRight));
    }
  } else if (sim.state === 'runRight') {
    const target = SPOTS.deskRightEdge;
    const dx = target.x - sim.x;
    const dz = target.z - sim.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= 0.05) {
      sim.x = target.x;
      sim.y = target.y;
      sim.z = target.z;
      transition('longJumpToUpliance', 'longJumpRight');
    } else {
      const progress = 1 - Math.min(1, dist / Math.max(0.01, RUN_TOTAL_DIST));
      const speed = RUN_SPEED_START + (RUN_SPEED_END - RUN_SPEED_START) * progress;
      const step = Math.min(dist, speed * dt);
      sim.x += (dx / dist) * step;
      sim.z += (dz / dist) * step;
      sim.y = DESK_Y;
      anim = 'runRight';
      frame = Math.floor(elapsed * MOTION_FPS) % FRAMES_BY_ANIM.runRight;
    }
  } else if (sim.state === 'longJumpToUpliance') {
    const duration = FRAMES_BY_ANIM.longJumpRight / MOTION_FPS;
    const t = Math.min(1, elapsed / duration);
    const from = SPOTS.deskRightEdge;
    const to = SPOTS.uplianceTop;
    if (t >= 1) {
      sim.x = to.x;
      sim.y = to.y;
      sim.z = to.z;
      transition('uplianceLick', 'lick');
    } else {
      sim.x = from.x + (to.x - from.x) * t;
      sim.z = from.z + (to.z - from.z) * t;
      sim.y = from.y + (to.y - from.y) * t + 0.72 * Math.sin(t * Math.PI);
      anim = 'longJumpRight';
      frame = Math.min(FRAMES_BY_ANIM.longJumpRight - 1, Math.floor(t * FRAMES_BY_ANIM.longJumpRight));
    }
  } else if (sim.state === 'uplianceLick') {
    const step = Math.floor(elapsed * LICK_FPS);
    if (step >= FRAMES_BY_ANIM.lick && !holdOnUpliance) {
      transition('jumpBackLeft', 'longJumpRight', true);
    } else {
      anim = 'lick';
      frame = step % FRAMES_BY_ANIM.lick;
    }
  } else if (sim.state === 'jumpBackLeft') {
    const duration = FRAMES_BY_ANIM.longJumpRight / MOTION_FPS;
    const t = Math.min(1, elapsed / duration);
    const from = SPOTS.uplianceTop;
    const to = SPOTS.deskRightEdge;
    if (t >= 1) {
      sim.x = to.x;
      sim.y = to.y;
      sim.z = to.z;
      transition('deskRightIdle', 'idle');
    } else {
      sim.x = from.x + (to.x - from.x) * t;
      sim.z = from.z + (to.z - from.z) * t;
      sim.y = from.y + (to.y - from.y) * t + 0.72 * Math.sin(t * Math.PI);
      anim = 'longJumpRight';
      frame = Math.min(FRAMES_BY_ANIM.longJumpRight - 1, Math.floor(t * FRAMES_BY_ANIM.longJumpRight));
      flipX = true;
    }
  } else if (sim.state === 'deskRightIdle') {
    const step = Math.floor(elapsed * IDLE_FPS);
    if (step >= FRAMES_BY_ANIM.idle && !holdBeforeMonitor) {
      transition('longJumpToMonitor', 'longJumpRight', true);
    } else {
      anim = 'idle';
      frame = step % FRAMES_BY_ANIM.idle;
    }
  } else if (sim.state === 'longJumpToMonitor') {
    const halfDuration = (FRAMES_BY_ANIM.longJumpRight * 0.5) / MOTION_FPS;
    const t = Math.min(1, elapsed / halfDuration);
    const from = SPOTS.deskRightEdge;
    const to = SPOTS.monitorEdge;
    if (t >= 1) {
      sim.x = to.x;
      sim.y = to.y;
      sim.z = to.z;
      transition('inMonitor', 'idle');
      enteredMonitor = true;
    } else {
      sim.x = from.x + (to.x - from.x) * t;
      sim.z = from.z + (to.z - from.z) * t;
      sim.y = from.y + (to.y - from.y) * t + 0.45 * Math.sin(t * Math.PI * 0.65);
      anim = 'longJumpRight';
      frame = Math.min(3, Math.floor(t * 4));
      flipX = true;
    }
  }

  return { anim, frame, flipX, nextState, enteredMonitor };
}
