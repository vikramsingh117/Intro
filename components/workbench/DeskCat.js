'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BoxGeometry, DoubleSide, EdgesGeometry, Mesh, NearestFilter, SRGBColorSpace, TextureLoader } from 'three';
import { trackInteraction } from '../../lib/visitor-analytics';
import { ModelBoundaryBox } from './ModelLoadingBoundary';

const noopRaycast = () => {};

// Unified 8x14 sprite sheet (/images/cat/cat-sheet.png, 1024x1792, 128x128 per cell with 8px top headroom).
// Three.js flipY=true counts UV offset.y from bottom row (0) to top row (13).
const SHEET_COLS = 8;
const SHEET_ROWS = 14;
const ROW_FROM_BOTTOM = {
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

const FRAMES_BY_ANIM = {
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

const DESK_Y = -1.48;
const NOTEBOOK_TOP_Y = -1.36;
const SILL_Y = -0.67;
const UPLIANCE_TOP_Y = -0.35;

const PLANE_W = 1.05;
const PLANE_H = 1.05;
const WALK_SPEED = 0.78;
const RUN_SPEED_START = 1.45;
const RUN_SPEED_END = 3.65;

const SPOTS = {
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

const RUN_TOTAL_DIST = Math.hypot(
  SPOTS.deskRightEdge.x - SPOTS.walkRightEnd.x,
  SPOTS.deskRightEdge.z - SPOTS.walkRightEnd.z,
);

const MOTION_FPS = 7.5 * 0.85;
const IDLE_FPS = 1.8 * 0.85;
const SLEEP_FPS = 2.2 * 0.85;
const LICK_FPS = 2.0;
const MEOW_PAW_FPS = 3.2;

const WAKE_SEQUENCE = [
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

function keyboardArcY(x) {
  if (x < 0.25 || x > 2.75) return DESK_Y;
  const t = (x - 0.25) / 2.5;
  return DESK_Y + 0.16 * Math.sin(t * Math.PI);
}

function playCatSound(kind = 'meow') {
  if (typeof window === 'undefined') return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = playCatSound._ctx || (playCatSound._ctx = new AudioCtx());
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    filter.type = 'bandpass';
    filter.Q.value = 3.2;

    if (kind === 'meow') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(440, now + 0.34);
      filter.frequency.setValueAtTime(1100, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.045, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  } catch {
    // Ignore Web Audio errors if blocked by autoplay policy.
  }
}

export default function DeskCat({
  interactive = true,
  outside = false,
  optimised = false,
  reduced = false,
  onHover,
  tourPaused = false,
  tourWakeToken = 0,
  holdOnUpliance = false,
  holdBeforeMonitor = false,
  onStateChange,
  onReady,
}) {
  const { camera, invalidate } = useThree();
  const groupRef = useRef(null);
  const billboardRef = useRef(null);
  const [catState, setCatState] = useState('sleeping');
  const [ready, setReady] = useState(false);
  const [hovered, setHovered] = useState(false);
  const tourPausedRef = useRef(tourPaused);
  tourPausedRef.current = tourPaused;
  const pausedAtRef = useRef(null);
  const holdOnUplianceRef = useRef(holdOnUpliance);
  holdOnUplianceRef.current = holdOnUpliance;
  const holdBeforeMonitorRef = useRef(holdBeforeMonitor);
  holdBeforeMonitorRef.current = holdBeforeMonitor;
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const publishCatState = useCallback((nextState) => {
    setCatState(nextState);
    onStateChangeRef.current?.(nextState);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('deskcat:state-change', { detail: { state: nextState } }));
    }
  }, []);

  const sleepBoxGeometry = useMemo(() => {
    const box = new BoxGeometry(PLANE_W, PLANE_H * 0.62, 0.25);
    const edges = new EdgesGeometry(box);
    box.dispose();
    return edges;
  }, []);
  useEffect(() => () => sleepBoxGeometry.dispose(), [sleepBoxGeometry]);

  const simRef = useRef({
    state: 'sleeping',
    x: SPOTS.sleepStart.x,
    y: SPOTS.sleepStart.y,
    z: SPOTS.sleepStart.z,
    stateStartMs: 0,
    lastTickMs: 0,
    outsideWasOpen: false,
    lastAnim: '',
    lastFrame: -1,
    lastFlip: false,
    lastCamX: NaN,
    lastCamZ: NaN,
    lastPosX: NaN,
    lastPosY: NaN,
    lastPosZ: NaN,
  });

  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const texture = useMemo(() => {
    const loader = new TextureLoader();
    const tex = loader.load('/images/cat/cat-sheet.png', () => {
      setReady(true);
      onReadyRef.current?.();
      invalidate();
    });
    tex.magFilter = NearestFilter;
    tex.minFilter = NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = SRGBColorSpace;
    tex.repeat.set(1 / SHEET_COLS, 1 / SHEET_ROWS);
    tex.offset.set(0, ROW_FROM_BOTTOM.sleep / SHEET_ROWS);
    return tex;
  }, [invalidate]);

  useEffect(() => () => texture.dispose(), [texture]);

  const applyFrame = useCallback(
    (animKey, frameIdx, flipX) => {
      const sim = simRef.current;
      const count = FRAMES_BY_ANIM[animKey] ?? 8;
      const col = ((frameIdx % count) + count) % count;
      if (sim.lastAnim === animKey && sim.lastFrame === col && sim.lastFlip === flipX) return;
      sim.lastAnim = animKey;
      sim.lastFrame = col;
      sim.lastFlip = flipX;

      const row = ROW_FROM_BOTTOM[animKey] ?? ROW_FROM_BOTTOM.idle;
      if (flipX) {
        texture.repeat.set(-1 / SHEET_COLS, 1 / SHEET_ROWS);
        texture.offset.set((col + 1) / SHEET_COLS, row / SHEET_ROWS);
      } else {
        texture.repeat.set(1 / SHEET_COLS, 1 / SHEET_ROWS);
        texture.offset.set(col / SHEET_COLS, row / SHEET_ROWS);
      }
    },
    [texture],
  );

  // Spawn a new sleeping cat on the desk if Optimise is toggled while the cat is inside the monitor.
  const prevOptimisedRef = useRef(optimised);
  useEffect(() => {
    if (prevOptimisedRef.current === optimised) return;
    prevOptimisedRef.current = optimised;
    const sim = simRef.current;
    if (sim.state === 'inMonitor') {
      sim.state = 'sleeping';
      sim.x = SPOTS.sleepStart.x;
      sim.y = SPOTS.sleepStart.y;
      sim.z = SPOTS.sleepStart.z;
      sim.stateStartMs = performance.now();
      sim.lastTickMs = sim.stateStartMs;
      sim.outsideWasOpen = false;
      sim.lastAnim = '';
      sim.lastFrame = -1;
      setHovered(false);
      publishCatState('sleeping');
      invalidate();
    }
  }, [invalidate, optimised, publishCatState]);

  useEffect(() => {
    onStateChangeRef.current?.(simRef.current.state);
  }, []);

  useEffect(() => {
    if (tourPaused) {
      if (pausedAtRef.current === null) pausedAtRef.current = performance.now();
      return;
    }
    if (pausedAtRef.current !== null) {
      const pausedDuration = performance.now() - pausedAtRef.current;
      pausedAtRef.current = null;
      if (simRef.current.stateStartMs) simRef.current.stateStartMs += pausedDuration;
      simRef.current.lastTickMs = performance.now();
      invalidate();
    }
  }, [invalidate, tourPaused]);

  useEffect(() => {
    if (!holdOnUpliance && simRef.current.state === 'uplianceLick') {
      invalidate();
    }
  }, [holdOnUpliance, invalidate]);

  useEffect(() => {
    if (!holdBeforeMonitor && simRef.current.state === 'deskRightIdle') {
      invalidate();
    }
  }, [holdBeforeMonitor, invalidate]);

  // Trigger return journey when user exits the window view.
  useEffect(() => {
    const sim = simRef.current;
    if (outside) {
      sim.outsideWasOpen = true;
    } else if (sim.outsideWasOpen) {
      sim.outsideWasOpen = false;
      if (sim.state === 'onWindow') {
        sim.state = 'jumpFromWindow';
        sim.stateStartMs = performance.now();
        sim.lastTickMs = sim.stateStartMs;
        publishCatState('jumpFromWindow');
        invalidate();
      }
    }
  }, [invalidate, outside, publishCatState]);

  const wakeSleepingCat = useCallback((source = 'desk_wake') => {
    const sim = simRef.current;
    if (sim.state !== 'sleeping') return false;
    const now = performance.now();
    sim.state = 'waking';
    sim.stateStartMs = now;
    sim.lastTickMs = now;
    publishCatState('waking');
    setHovered(false);
    onHover?.(null);
    trackInteraction('cat_click', source);
    playCatSound('meow');
    invalidate();
    return true;
  }, [invalidate, onHover, publishCatState]);

  const lastWakeTokenRef = useRef(tourWakeToken);
  useEffect(() => {
    if (tourWakeToken > lastWakeTokenRef.current) {
      lastWakeTokenRef.current = tourWakeToken;
      wakeSleepingCat('tour_wake');
    }
  }, [tourWakeToken, wakeSleepingCat]);

  const handleSleepClick = useCallback(
    (e) => {
      if (!interactive || simRef.current.state !== 'sleeping' || e.delta > 5) return;
      e.stopPropagation();
      wakeSleepingCat('desk_wake');
    },
    [interactive, wakeSleepingCat],
  );

  // Gentle demand-frameloop ticks; pauses when looking outside, inside monitor, or tour paused.
  useEffect(() => {
    if (outside || reduced || !ready || catState === 'inMonitor' || tourPaused) return undefined;
    const isIdle =
      catState === 'sleeping' ||
      catState === 'wakeIdle' ||
      catState === 'onWindow' ||
      catState === 'deskRightIdle';
    const ms = catState === 'sleeping' ? 620 : isIdle ? 650 : 125;
    const id = window.setInterval(() => {
      if (!document.hidden) invalidate();
    }, ms);
    return () => window.clearInterval(id);
  }, [catState, invalidate, outside, ready, reduced, tourPaused]);

  useFrame(() => {
    const sim = simRef.current;
    if (sim.state === 'inMonitor' || tourPausedRef.current) return;

    const now = performance.now();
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

    if (reduced) {
      anim = 'sleep';
      frame = 0;
    } else if (sim.state === 'sleeping') {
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
        sim.state = 'wakeIdle';
        sim.stateStartMs = now;
        publishCatState('wakeIdle');
        anim = 'idle';
        frame = 0;
      }
    } else if (sim.state === 'wakeIdle') {
      const step = Math.floor(elapsed * IDLE_FPS);
      if (step >= FRAMES_BY_ANIM.idle) {
        sim.state = 'walkToNotebook';
        sim.stateStartMs = now;
        publishCatState('walkToNotebook');
        anim = 'walk';
        frame = 0;
        flipX = true;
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
        sim.state = 'atNotebook';
        sim.stateStartMs = now;
        publishCatState('atNotebook');
        anim = 'meowPaw';
        frame = 0;
      } else {
        const step = Math.min(dist, WALK_SPEED * dt);
        sim.x += (dx / dist) * step;
        sim.z += (dz / dist) * step;
        sim.y =
          sim.x < -0.4
            ? DESK_Y + (NOTEBOOK_TOP_Y - DESK_Y) * Math.min(1, (-0.4 - sim.x) / 0.6)
            : keyboardArcY(sim.x);
        anim = 'walk';
        frame = Math.floor(elapsed * MOTION_FPS) % FRAMES_BY_ANIM.walk;
        flipX = true;
      }
    } else if (sim.state === 'atNotebook') {
      const step = Math.floor(elapsed * MEOW_PAW_FPS);
      if (step >= FRAMES_BY_ANIM.meowPaw) {
        sim.state = 'walkToWindow';
        sim.stateStartMs = now;
        publishCatState('walkToWindow');
        anim = 'walkUp';
        frame = 0;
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
        sim.state = 'jumpToWindow';
        sim.stateStartMs = now;
        publishCatState('jumpToWindow');
        anim = 'jumpUpBack';
        frame = 0;
      } else {
        const step = Math.min(dist, WALK_SPEED * dt);
        sim.x += (dx / dist) * step;
        sim.z += (dz / dist) * step;
        sim.y =
          sim.z > 0.05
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
        sim.state = 'onWindow';
        sim.stateStartMs = now;
        publishCatState('onWindow');
        anim = 'facingBack';
        frame = 0;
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
        sim.state = 'walkRight';
        sim.stateStartMs = now;
        publishCatState('walkRight');
        anim = 'walkDownRight';
        frame = 0;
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
        sim.state = 'runRight';
        sim.stateStartMs = now;
        publishCatState('runRight');
        anim = 'runRight';
        frame = 0;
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
        sim.state = 'longJumpToUpliance';
        sim.stateStartMs = now;
        publishCatState('longJumpToUpliance');
        anim = 'longJumpRight';
        frame = 0;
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
        sim.state = 'uplianceLick';
        sim.stateStartMs = now;
        publishCatState('uplianceLick');
        anim = 'lick';
        frame = 0;
      } else {
        sim.x = from.x + (to.x - from.x) * t;
        sim.z = from.z + (to.z - from.z) * t;
        sim.y = from.y + (to.y - from.y) * t + 0.72 * Math.sin(t * Math.PI);
        anim = 'longJumpRight';
        frame = Math.min(FRAMES_BY_ANIM.longJumpRight - 1, Math.floor(t * FRAMES_BY_ANIM.longJumpRight));
      }
    } else if (sim.state === 'uplianceLick') {
      const step = Math.floor(elapsed * LICK_FPS);
      if (step >= FRAMES_BY_ANIM.lick && !holdOnUplianceRef.current) {
        sim.state = 'jumpBackLeft';
        sim.stateStartMs = now;
        publishCatState('jumpBackLeft');
        anim = 'longJumpRight';
        frame = 0;
        flipX = true;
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
        sim.state = 'deskRightIdle';
        sim.stateStartMs = now;
        publishCatState('deskRightIdle');
        anim = 'idle';
        frame = 0;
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
      if (step >= FRAMES_BY_ANIM.idle && !holdBeforeMonitorRef.current) {
        sim.state = 'longJumpToMonitor';
        sim.stateStartMs = now;
        publishCatState('longJumpToMonitor');
        anim = 'longJumpRight';
        frame = 0;
        flipX = true;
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
        sim.state = 'inMonitor';
        sim.stateStartMs = now;
        publishCatState('inMonitor');
        trackInteraction('cat_in_monitor', 'entered');
        window.dispatchEvent(new CustomEvent('deskcat:enter-monitor'));
      } else {
        sim.x = from.x + (to.x - from.x) * t;
        sim.z = from.z + (to.z - from.z) * t;
        sim.y = from.y + (to.y - from.y) * t + 0.45 * Math.sin(t * Math.PI * 0.65);
        anim = 'longJumpRight';
        frame = Math.min(3, Math.floor(t * 4));
        flipX = true;
      }
    }

    if (groupRef.current && (sim.lastPosX !== sim.x || sim.lastPosY !== sim.y || sim.lastPosZ !== sim.z)) {
      sim.lastPosX = sim.x;
      sim.lastPosY = sim.y;
      sim.lastPosZ = sim.z;
      groupRef.current.position.set(sim.x, sim.y, sim.z);
    }
    const camX = camera.position.x;
    const camZ = camera.position.z;
    if (billboardRef.current && (sim.lastCamX !== camX || sim.lastCamZ !== camZ || sim.lastPosX !== sim.x || sim.lastPosZ !== sim.z)) {
      sim.lastCamX = camX;
      sim.lastCamZ = camZ;
      billboardRef.current.rotation.y = Math.atan2(camX - sim.x, camZ - sim.z);
    }

    applyFrame(anim, frame, flipX);
  });

  const canClickSleep = interactive && catState === 'sleeping';

  return (
    <group
      ref={groupRef}
      visible={catState !== 'inMonitor'}
      position={[SPOTS.sleepStart.x, SPOTS.sleepStart.y, SPOTS.sleepStart.z]}
    >
      {!ready && (
        <ModelBoundaryBox
          position={[0, PLANE_H / 2, 0]}
          size={[PLANE_W, PLANE_H, 0.25]}
          reduced={reduced}
        />
      )}
      <group ref={billboardRef} visible={ready}>
        <mesh
          position={[0, PLANE_H / 2, 0]}
          onClick={canClickSleep ? handleSleepClick : undefined}
          onPointerOver={
            canClickSleep
              ? (e) => {
                  e.stopPropagation();
                  setHovered(true);
                  onHover?.('Cat · wake up');
                  invalidate();
                }
              : undefined
          }
          onPointerOut={
            canClickSleep
              ? () => {
                  setHovered(false);
                  onHover?.(null);
                  invalidate();
                }
              : undefined
          }
          raycast={canClickSleep ? Mesh.prototype.raycast : noopRaycast}
        >
          <planeGeometry args={[PLANE_W, PLANE_H]} />
          <meshBasicMaterial
            map={texture}
            alphaTest={0.5}
            side={DoubleSide}
            toneMapped={false}
          />
        </mesh>
        {canClickSleep && hovered && (
          <lineSegments position={[0, PLANE_H * 0.31, 0]} geometry={sleepBoxGeometry} raycast={noopRaycast}>
            <lineBasicMaterial color="#e8c595" transparent opacity={0.35} />
          </lineSegments>
        )}
      </group>
    </group>
  );
}
