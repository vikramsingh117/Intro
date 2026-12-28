'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BoxGeometry, DoubleSide, EdgesGeometry, Mesh, NearestFilter, SRGBColorSpace, TextureLoader } from 'three';
import { trackInteraction } from '../../lib/visitor-analytics';
import { ModelBoundaryBox } from './ModelLoadingBoundary';
import {
  DESK_Y,
  FRAMES_BY_ANIM,
  PLANE_H,
  PLANE_W,
  ROW_FROM_BOTTOM,
  SHEET_COLS,
  SHEET_ROWS,
  SPOTS,
  stepDeskCatSimulation,
} from './deskCatStates.mjs';

const noopRaycast = () => {};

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

    const { anim, frame, flipX, nextState, enteredMonitor } = stepDeskCatSimulation(sim, {
      now: performance.now(),
      reduced,
      holdOnUpliance: holdOnUplianceRef.current,
      holdBeforeMonitor: holdBeforeMonitorRef.current,
    });
    if (nextState) publishCatState(nextState);
    if (enteredMonitor) {
      trackInteraction('cat_in_monitor', 'entered');
      window.dispatchEvent(new CustomEvent('deskcat:enter-monitor'));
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
