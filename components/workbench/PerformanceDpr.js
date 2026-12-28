// Houses frame-rate telemetry, adaptive/motion DPR scalers, and the 4-frame initial room reveal gate.
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Quaternion, Vector3 } from 'three';

const MOTION_UPSCALE_DPR = .75;
const MOTION_SETTLE_MS = 140;
const MOTION_FPS_THRESHOLD = 25;
const MOTION_FPS_WINDOW_SEC = .5;
const MOTION_FPS_REQUIRED_WINDOWS = 2;

// Reports a rolling render rate twice per second without adding another render loop.
export function FpsMeter() {
  const sample = useRef({ frames: 0, startedAt: 0 });
  const slowStartDetected = useRef(false);
  useFrame(state => {
    const now = state.clock.elapsedTime;
    if (!sample.current.startedAt) sample.current.startedAt = now;
    sample.current.frames += 1;
    const elapsed = now - sample.current.startedAt;
    if (elapsed < .5) return;
    const fps = Math.round(sample.current.frames / elapsed);
    if (now <= 4 && fps < 20 && !slowStartDetected.current) {
      slowStartDetected.current = true;
      window.dispatchEvent(new CustomEvent('workbench:slow-start'));
    }
    const label = document.getElementById('fps-meter');
    const performanceWarning = slowStartDetected.current || label?.dataset.performanceWarning === 'true';
    if (label) {
      label.textContent = `${fps} FPS`;
      label.setAttribute('aria-label', `Frame rate ${fps} frames per second`);
      label.dataset.performanceWarning = String(performanceWarning);
    }
    sample.current = { frames: 0, startedAt: now };
  }, -2);
  return null;
}

// Performance mode stays uncapped: it trades visual quality for available frame time,
// then adjusts render resolution only while consecutive active frames show sustained load.
export function AdaptivePerformanceDpr({ enabled }) {
  const { setDpr, invalidate } = useThree();
  const sample = useRef({ dpr: 1, elapsed: 0, frames: 0 });
  useEffect(() => {
    sample.current = { dpr: 1, elapsed: 0, frames: 0 };
    if (!enabled) return;
    setDpr(1);
    invalidate();
  }, [enabled, setDpr, invalidate]);
  useFrame((_, delta) => {
    if (!enabled) return;
    // Demand rendering leaves long gaps between idle frames; those are not slow frames.
    if (delta > .1) { sample.current.elapsed = 0; sample.current.frames = 0; return; }
    const current = sample.current;
    current.elapsed += delta;
    current.frames += 1;
    if (current.elapsed < 1) return;
    const fps = current.frames / current.elapsed;
    const next = fps < 42 ? Math.max(.6, current.dpr - .1) : fps > 57 ? Math.min(1, current.dpr + .1) : current.dpr;
    if (next !== current.dpr) { current.dpr = next; setDpr(next); invalidate(); }
    current.elapsed = 0;
    current.frames = 0;
  }, -3);
  return null;
}

// Spatial upscaling: lowers DPR briefly while the camera actively moves, then restores native DPR on rest,
// unless active rendering is already consistently above 25 FPS.
export function DynamicMotionDpr({ enabled, optimised, highDetail }) {
  const { setDpr, invalidate } = useThree();
  const prevPos = useRef(new Vector3());
  const prevQuat = useRef(new Quaternion());
  const initialized = useRef(false);
  const activeDpr = useRef(null);
  const settleTimer = useRef(null);
  const fpsState = useRef({ elapsed: 0, frames: 0, goodWindows: 0, consistentAboveThreshold: false });
  const targetDpr = highDetail ? Math.min(1.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1) : 1;

  useEffect(() => {
    window.clearTimeout(settleTimer.current);
    initialized.current = false;
    activeDpr.current = targetDpr;
    fpsState.current = { elapsed: 0, frames: 0, goodWindows: 0, consistentAboveThreshold: false };
    if (!optimised) {
      setDpr(targetDpr);
      invalidate();
    }
    return () => window.clearTimeout(settleTimer.current);
  }, [enabled, optimised, targetDpr, setDpr, invalidate]);

  useFrame(({ camera }, delta) => {
    if (!enabled) return;
    if (delta > 0 && delta <= .1) {
      const stats = fpsState.current;
      stats.elapsed += delta;
      stats.frames += 1;
      if (stats.elapsed >= MOTION_FPS_WINDOW_SEC && stats.frames >= 4) {
        const fps = stats.frames / stats.elapsed;
        if (fps > MOTION_FPS_THRESHOLD) {
          stats.goodWindows = Math.min(MOTION_FPS_REQUIRED_WINDOWS, stats.goodWindows + 1);
          if (stats.goodWindows >= MOTION_FPS_REQUIRED_WINDOWS) {
            stats.consistentAboveThreshold = true;
          }
        } else {
          stats.goodWindows = 0;
          stats.consistentAboveThreshold = false;
        }
        stats.elapsed = 0;
        stats.frames = 0;
      }
    }
    if (!initialized.current) {
      prevPos.current.copy(camera.position);
      prevQuat.current.copy(camera.quaternion);
      initialized.current = true;
      return;
    }
    const moved =
      prevPos.current.distanceToSquared(camera.position) > 1e-6 ||
      Math.abs(prevQuat.current.dot(camera.quaternion)) < .9999995;
    prevPos.current.copy(camera.position);
    prevQuat.current.copy(camera.quaternion);
    if (fpsState.current.consistentAboveThreshold) {
      window.clearTimeout(settleTimer.current);
      if (activeDpr.current !== targetDpr) {
        activeDpr.current = targetDpr;
        setDpr(targetDpr);
        invalidate();
      }
      return;
    }
    if (!moved) return;

    window.clearTimeout(settleTimer.current);
    if (activeDpr.current !== MOTION_UPSCALE_DPR) {
      activeDpr.current = MOTION_UPSCALE_DPR;
      setDpr(MOTION_UPSCALE_DPR);
      invalidate();
    }
    settleTimer.current = window.setTimeout(() => {
      if (activeDpr.current !== targetDpr) {
        activeDpr.current = targetDpr;
        setDpr(targetDpr);
        invalidate();
      }
    }, MOTION_SETTLE_MS);
  }, -.5);

  return null;
}

export function FirstRoomFrame({ onReady, onFirstPaint }) {
  const frames = useRef(0);
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    if (typeof gl.compileAsync === 'function') {
      gl.compileAsync(scene, camera).then(() => invalidate()).catch(() => {});
    }
  }, [gl, scene, camera, invalidate]);
  useFrame(() => {
    if (frames.current >= 4) return;
    frames.current += 1;
    if (frames.current === 1) onFirstPaint?.();
    if (frames.current === 4) onReady?.();
    else invalidate();
  });
  return null;
}
