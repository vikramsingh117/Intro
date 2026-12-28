'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { trackInteraction } from '../../lib/visitor-analytics';

const MOTION_FPS = 7.5 * 0.85;
const IDLE_FPS = 1.8 * 0.85;
const SLEEP_FPS = 2.2 * 0.85;
const LICK_FPS = 2.0;

const LAND_FRAMES = [3, 4, 5, 6];
const QUICK_WAKE_FRAMES = [4, 6, 7];
const DESKTOP_LAYOUT = {
  left: 1010,
  bottom: 48,
  width: 148,
  height: 138,
  startLeft: 1220,
  startBottom: 260,
};

function getCatLayout(workspaceEl) {
  const w = workspaceEl?.offsetWidth || 1280;
  if (w >= 900) return DESKTOP_LAYOUT;
  const width = Math.round(Math.min(132, Math.max(96, w * 0.22)));
  const height = Math.round(width * (138 / 148));
  const mascotReserve = Math.max(115, Math.round(w * 0.24));
  const left = Math.max(12, Math.round(w - width - mascotReserve));
  return {
    left,
    bottom: 66,
    width,
    height,
    startLeft: w + 24,
    startBottom: 260,
  };
}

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

// Slow reverse wake-up stretch before curling back to sleep
const REVERSE_SLEEP_SEQUENCE = [
  { anim: 'wake', frame: 7, dur: 1 / MOTION_FPS },
  { anim: 'wake', frame: 6, dur: 0.48 },
  { anim: 'wake', frame: 5, dur: 0.48 },
  { anim: 'wake', frame: 4, dur: 0.2 },
  { anim: 'wake', frame: 2, dur: 0.2 },
  { anim: 'wake', frame: 1, dur: 0.2 },
  { anim: 'wake', frame: 0, dur: 0.2 },
  { anim: 'sleep', frame: 7, dur: 0.2 },
  { anim: 'sleep', frame: 6, dur: 0.2 },
  { anim: 'sleep', frame: 4, dur: 0.2 },
];

const RANDOM_IDLES = [
  { anim: 'idle', count: 8, fps: IDLE_FPS },
  { anim: 'idleLookBack', count: 8, fps: IDLE_FPS },
  { anim: 'lick', count: 8, fps: LICK_FPS },
  { anim: 'facingBack', count: 7, fps: IDLE_FPS },
];

export default function MonitorCat({ tourActive = false, workspaceRef = null }) {
  const [phase, setPhase] = useState('hidden'); // hidden | landing | licking | sleeping | waking | idleLoop | punching
  const [anim, setAnim] = useState('longJumpRight');
  const [frame, setFrame] = useState(3);
  const [layout, setLayout] = useState(DESKTOP_LAYOUT);
  const [pos, setPos] = useState({ left: DESKTOP_LAYOUT.startLeft, bottom: DESKTOP_LAYOUT.startBottom });
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const resumePhaseRef = useRef('sleeping');
  const idleChoiceRef = useRef(0);
  const punchCooldownRef = useRef(0);
  const tourActiveRef = useRef(tourActive);
  tourActiveRef.current = tourActive;

  useEffect(() => {
    const syncLayout = () => {
      const next = getCatLayout(workspaceRef?.current);
      setLayout(next);
      layoutRef.current = next;
      if (phaseRef.current !== 'hidden' && phaseRef.current !== 'landing') {
        setPos({ left: next.left, bottom: next.bottom });
      }
    };
    syncLayout();
    const el = workspaceRef?.current;
    const observer = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(syncLayout) : null;
    if (observer && el) observer.observe(el);
    window.addEventListener('resize', syncLayout);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncLayout);
    };
  }, [workspaceRef]);

  useEffect(() => {
    if (!tourActive) return;
    setPhase((curr) => {
      if (curr === 'sleeping' || curr === 'reverseSleep') {
        idleChoiceRef.current = 0;
        setAnim(RANDOM_IDLES[0].anim);
        setFrame(0);
        return 'idleLoop';
      }
      return curr;
    });
  }, [tourActive]);

  useEffect(() => {
    const active = phase !== 'hidden' && phase !== 'landing';
    window.__monitorCatBounds = active
      ? { active: true, left: layout.left, right: layout.left + layout.width }
      : { active: false };
    return () => {
      window.__monitorCatBounds = { active: false };
    };
  }, [phase, layout]);

  useEffect(() => {
    const onEnter = () => {
      const next = getCatLayout(workspaceRef?.current);
      setLayout(next);
      layoutRef.current = next;
      setPhase('landing');
      setAnim('longJumpRight');
      setFrame(LAND_FRAMES[0]);
      setPos({ left: next.startLeft, bottom: next.startBottom });
    };
    const onMascotNear = () => {
      const now = performance.now();
      if (now < punchCooldownRef.current) return;
      punchCooldownRef.current = now + 1800;
      setPhase((curr) => {
        if (curr === 'hidden' || curr === 'landing' || curr === 'punching' || curr === 'quickWakePunch') {
          return curr;
        }
        if (curr === 'sleeping') {
          resumePhaseRef.current = 'sleeping';
          setAnim('sleep');
          setFrame(QUICK_WAKE_FRAMES[0]);
          return 'quickWakePunch';
        }
        resumePhaseRef.current = curr === 'waking' ? 'idleLoop' : curr;
        setAnim('punchLeft');
        setFrame(0);
        return 'punching';
      });
    };
    window.addEventListener('deskcat:enter-monitor', onEnter);
    window.addEventListener('monitorcat:mascot-near', onMascotNear);
    return () => {
      window.removeEventListener('deskcat:enter-monitor', onEnter);
      window.removeEventListener('monitorcat:mascot-near', onMascotNear);
    };
  }, [workspaceRef]);

  const handleCatClick = useCallback(
    (e) => {
      e.stopPropagation();
      if (phase === 'sleeping') {
        trackInteraction('cat_click', 'monitor_wake');
        setPhase('waking');
        setAnim('sleep');
        setFrame(4);
      } else if (phase === 'idleLoop') {
        trackInteraction('cat_click', 'monitor_pet');
        idleChoiceRef.current = (idleChoiceRef.current + 1) % RANDOM_IDLES.length;
      }
    },
    [phase],
  );

  useEffect(() => {
    if (phase === 'landing') {
      const start = performance.now();
      const durationMs = (LAND_FRAMES.length / MOTION_FPS) * 1000;
      let raf = 0;
      const tick = (now) => {
        const t = Math.min(1, (now - start) / durationMs);
        const idx = Math.min(LAND_FRAMES.length - 1, Math.floor(t * LAND_FRAMES.length));
        setFrame(LAND_FRAMES[idx]);
        const target = layoutRef.current;
        setPos({
          left: Math.round(target.startLeft + (target.left - target.startLeft) * t),
          bottom: Math.round(target.startBottom + (target.bottom - target.startBottom) * (t * t)),
        });
        if (t >= 1) {
          setPhase('licking');
          setAnim('lick');
          setFrame(0);
          setPos({ left: target.left, bottom: target.bottom });
          return;
        }
        raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(raf);
    }

    if (phase === 'licking') {
      const start = performance.now();
      const id = window.setInterval(() => {
        const step = Math.floor(((performance.now() - start) / 1000) * LICK_FPS);
        if (step >= 8) {
          if (tourActiveRef.current) {
            idleChoiceRef.current = 0;
            setPhase('idleLoop');
            setAnim(RANDOM_IDLES[0].anim);
            setFrame(0);
          } else {
            setPhase('sleeping');
            setAnim('sleep');
            setFrame(0);
          }
        } else {
          setAnim('lick');
          setFrame(step);
        }
      }, 120);
      return () => window.clearInterval(id);
    }

    if (phase === 'sleeping') {
      const start = performance.now();
      const id = window.setInterval(() => {
        const step = Math.floor(((performance.now() - start) / 1000) * SLEEP_FPS) % 4;
        setAnim('sleep');
        setFrame(step);
      }, 240);
      return () => window.clearInterval(id);
    }

    if (phase === 'waking') {
      const start = performance.now();
      const id = window.setInterval(() => {
        const elapsed = (performance.now() - start) / 1000;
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
          setAnim(hit.anim);
          setFrame(hit.frame);
        } else {
          idleChoiceRef.current = 0;
          setPhase('idleLoop');
          setAnim('idle');
          setFrame(0);
        }
      }, 85);
      return () => window.clearInterval(id);
    }

    if (phase === 'quickWakePunch') {
      const start = performance.now();
      const id = window.setInterval(() => {
        const step = Math.floor(((performance.now() - start) / 1000) * 11);
        if (step >= QUICK_WAKE_FRAMES.length) {
          setPhase('punching');
          setAnim('punchLeft');
          setFrame(0);
        } else {
          setAnim('sleep');
          setFrame(QUICK_WAKE_FRAMES[step]);
        }
      }, 65);
      return () => window.clearInterval(id);
    }

    if (phase === 'punching') {
      const start = performance.now();
      let hitSent = false;
      const id = window.setInterval(() => {
        const step = Math.floor(((performance.now() - start) / 1000) * MOTION_FPS);
        if (!hitSent && step >= 3) {
          hitSent = true;
          window.dispatchEvent(new CustomEvent('monitorcat:punch-hit'));
        }
        if (step >= 8) {
          const next = tourActiveRef.current ? 'idleLoop' : (resumePhaseRef.current || 'sleeping');
          if (next === 'sleeping') {
            setPhase('reverseSleep');
            setAnim('wake');
            setFrame(7);
          } else {
            setPhase(next);
            setAnim('idle');
            setFrame(0);
          }
        } else {
          setAnim('punchLeft');
          setFrame(step);
        }
      }, 60);
      return () => window.clearInterval(id);
    }

    if (phase === 'reverseSleep') {
      const start = performance.now();
      const id = window.setInterval(() => {
        const elapsed = (performance.now() - start) / 1000;
        let acc = 0;
        let hit = null;
        for (let i = 0; i < REVERSE_SLEEP_SEQUENCE.length; i += 1) {
          acc += REVERSE_SLEEP_SEQUENCE[i].dur;
          if (elapsed < acc) {
            hit = REVERSE_SLEEP_SEQUENCE[i];
            break;
          }
        }
        if (hit) {
          setAnim(hit.anim);
          setFrame(hit.frame);
        } else {
          setPhase('sleeping');
          setAnim('sleep');
          setFrame(0);
        }
      }, 85);
      return () => window.clearInterval(id);
    }

    if (phase === 'idleLoop') {
      let cycleStart = performance.now();
      let currentChoice = idleChoiceRef.current;
      const id = window.setInterval(() => {
        const now = performance.now();
        if (currentChoice !== idleChoiceRef.current) {
          currentChoice = idleChoiceRef.current;
          cycleStart = now;
        }
        const spec = RANDOM_IDLES[currentChoice] || RANDOM_IDLES[0];
        const step = Math.floor(((now - cycleStart) / 1000) * spec.fps);
        if (step >= spec.count) {
          idleChoiceRef.current = Math.floor(Math.random() * RANDOM_IDLES.length);
          currentChoice = idleChoiceRef.current;
          cycleStart = now;
          const nextSpec = RANDOM_IDLES[currentChoice];
          setAnim(nextSpec.anim);
          setFrame(0);
        } else {
          setAnim(spec.anim);
          setFrame(step);
        }
      }, 160);
      return () => window.clearInterval(id);
    }

    return undefined;
  }, [phase]);

  if (phase === 'hidden') return null;

  const clickable = phase === 'sleeping' || phase === 'idleLoop';

  return (
    <div
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={phase === 'sleeping' ? 'Wake cat' : phase === 'idleLoop' ? 'Pet cat' : undefined}
      onClick={clickable ? handleCatClick : undefined}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') handleCatClick(e);
            }
          : undefined
      }
      style={{
        position: 'absolute',
        left: pos.left,
        bottom: pos.bottom,
        width: layout.width,
        height: layout.height,
        pointerEvents: clickable ? 'auto' : 'none',
        cursor: clickable ? 'pointer' : 'default',
        zIndex: 1,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/images/cat/${anim}/${frame}.png`}
        alt=""
        width={layout.width}
        height={layout.height}
        style={{
          imageRendering: 'pixelated',
          transform: phase === 'landing' ? 'scaleX(-1)' : 'none',
          display: 'block',
        }}
      />
    </div>
  );
}
