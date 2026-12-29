// Orchestrates the /after-hours guided tour, readiness checks, simulated cursor, floating narrative, and HUD controls.
// Every transition waits on real component/scene checks rather than blind fixed timers, and emits debug events.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGuidedTour } from '../GuidedTourContext';
import {
  TOUR_COUNTDOWN_MS,
  TOUR_STEPS,
  computeTourProgress,
  evaluateCheckGate,
} from './tourEngine.mjs';
import { WORLD_POINTS, buildTourStepSpecs } from './tourSteps';
import styles from '../../styles/GuidedTour.module.css';

export default function GuidedTourOverlay({
  active,
  closing = false,
  paused,
  onTogglePause,
  onStop,
  roomState,
  actions,
  tourCameraRef,
  desktopTourRef,
  desktopRef,
}) {
  const { debugLog, emitTourEvent, clearDebugLog, setTourSnapshot } = useGuidedTour();
  const [stepIndex, setStepIndex] = useState(0);
  const [stepElapsedMs, setStepElapsedMs] = useState(0);
  const [countdownMs, setCountdownMs] = useState(TOUR_COUNTDOWN_MS);
  const [isCountingDown, setIsCountingDown] = useState(true);
  const [sceneBooted, setSceneBooted] = useState(false);
  const [checkStatus, setCheckStatus] = useState({ state: 'waiting', label: 'Initializing 3D workspace…' });
  const [debugOpen, setDebugOpen] = useState(false);
  const [cursor, setCursor] = useState({ visible: false, x: 0, y: 0, clicking: false });

  const stateRef = useRef(roomState);
  stateRef.current = roomState;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const firedCuesRef = useRef(new Set());
  const stepElapsedRef = useRef(0);
  const stepIndexRef = useRef(0);
  const countdownRemainingRef = useRef(TOUR_COUNTDOWN_MS);
  const countdownActiveRef = useRef(true);
  const sceneBootedRef = useRef(false);
  const musicStartedRef = useRef(false);
  const lastLoggedWaitKeyRef = useRef('');
  const clickTimerRef = useRef(null);
  const cursorIdleTimerRef = useRef(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tourDebug') === '1') setDebugOpen(true);
  }, []);

  useEffect(() => {
    if (!active || closing) return undefined;
    const onKeyDown = (event) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], button, a, summary, [role="button"]')) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onTogglePause();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [active, closing, onTogglePause]);

  const scheduleCursorIdleHide = useCallback((delayMs = 950) => {
    window.clearTimeout(cursorIdleTimerRef.current);
    cursorIdleTimerRef.current = window.setTimeout(() => {
      setCursor(prev => (prev.visible ? { ...prev, visible: false, clicking: false } : prev));
    }, delayMs);
  }, []);

  const triggerCursorClick = useCallback(() => {
    window.clearTimeout(clickTimerRef.current);
    setCursor(prev => ({ ...prev, clicking: true }));
    clickTimerRef.current = window.setTimeout(() => {
      setCursor(prev => ({ ...prev, clicking: false }));
    }, 420);
    scheduleCursorIdleHide(580);
  }, [scheduleCursorIdleHide]);

  const moveCursorToWorld = useCallback((worldCoords) => {
    const projected = tourCameraRef.current?.projectPoint(worldCoords);
    if (projected && projected.visible) {
      setCursor(prev => ({ ...prev, visible: true, x: projected.x, y: projected.y }));
      scheduleCursorIdleHide(950);
      return true;
    }
    return false;
  }, [scheduleCursorIdleHide, tourCameraRef]);

  const moveCursorToMonitor = useCallback(() => {
    const canvas = document.querySelector('canvas');
    const rect = canvas?.getBoundingClientRect();
    const sx = Number(desktopRef.current?.dataset.screenX);
    const sy = Number(desktopRef.current?.dataset.screenY);
    if (rect && Number.isFinite(sx) && Number.isFinite(sy)) {
      setCursor(prev => ({ ...prev, visible: true, x: rect.left + sx, y: rect.top + sy }));
      scheduleCursorIdleHide(950);
      return true;
    }
    return moveCursorToWorld(WORLD_POINTS.monitor);
  }, [desktopRef, moveCursorToWorld, scheduleCursorIdleHide]);

  const moveCursorToApp = useCallback((appTitle) => {
    const point = desktopTourRef.current?.getShortcutCenter(appTitle);
    if (point) {
      setCursor(prev => ({ ...prev, visible: true, x: point.x, y: point.y }));
      scheduleCursorIdleHide(950);
      return true;
    }
    return false;
  }, [desktopTourRef, scheduleCursorIdleHide]);

  const hideCursor = useCallback(() => {
    window.clearTimeout(cursorIdleTimerRef.current);
    setCursor(prev => (prev.visible ? { ...prev, visible: false, clicking: false } : prev));
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const isRunning = Boolean(active && sceneBooted && !closing && !paused);
    if (isRunning) document.documentElement.dataset.tourActive = 'true';
    else {
      delete document.documentElement.dataset.tourActive;
      delete document.documentElement.dataset.tourCursorHidden;
    }
    window.dispatchEvent(new CustomEvent('afterhours:tour:state', { detail: { active: isRunning } }));
    return () => {
      delete document.documentElement.dataset.tourActive;
      delete document.documentElement.dataset.tourCursorHidden;
      window.dispatchEvent(new CustomEvent('afterhours:tour:state', { detail: { active: false } }));
    };
  }, [active, sceneBooted, closing, paused]);

  useEffect(() => {
    if (paused) hideCursor();
  }, [paused, hideCursor]);

  useEffect(() => () => {
    window.clearTimeout(clickTimerRef.current);
    window.clearTimeout(cursorIdleTimerRef.current);
  }, []);

  // Build cue actions and readiness check predicates for each step.
  const stepSpecs = useMemo(() => buildTourStepSpecs({
    actionsRef,
    firedCuesRef,
    stateRef,
    tourCameraRef,
    desktopTourRef,
    moveCursorToWorld,
    moveCursorToMonitor,
    moveCursorToApp,
    triggerCursorClick,
    hideCursor,
  }), [desktopTourRef, hideCursor, moveCursorToApp, moveCursorToMonitor, moveCursorToWorld, tourCameraRef, triggerCursorClick]);

  // Reset internal tour timeline when tour activates/deactivates.
  useEffect(() => {
    if (!active) {
      sceneBootedRef.current = false;
      setSceneBooted(false);
      musicStartedRef.current = false;
      countdownRemainingRef.current = TOUR_COUNTDOWN_MS;
      countdownActiveRef.current = true;
      stepIndexRef.current = 0;
      stepElapsedRef.current = 0;
      firedCuesRef.current = new Set();
      lastLoggedWaitKeyRef.current = '';
      setCountdownMs(TOUR_COUNTDOWN_MS);
      setIsCountingDown(true);
      hideCursor();
      return;
    }
    sceneBootedRef.current = false;
    setSceneBooted(false);
    musicStartedRef.current = false;
    countdownRemainingRef.current = TOUR_COUNTDOWN_MS;
    countdownActiveRef.current = true;
    stepIndexRef.current = 0;
    stepElapsedRef.current = 0;
    firedCuesRef.current = new Set();
    lastLoggedWaitKeyRef.current = '';
    setCountdownMs(TOUR_COUNTDOWN_MS);
    setIsCountingDown(true);
    setStepIndex(0);
    setStepElapsedMs(0);
    clearDebugLog();
    emitTourEvent('start', { totalSteps: TOUR_STEPS.length, countdownMs: TOUR_COUNTDOWN_MS, firstStep: TOUR_STEPS[0].id });
  }, [active, clearDebugLog, emitTourEvent, hideCursor]);

  // Keep global debug snapshot up to date.
  useEffect(() => {
    if (!active) {
      setTourSnapshot({ active: false, paused: false, stepId: null, checkStatus: null });
      return;
    }
    const step = TOUR_STEPS[stepIndex];
    setTourSnapshot({
      active,
      paused,
      stepIndex,
      stepId: step?.id,
      stepElapsedMs: Math.round(stepElapsedMs),
      checkStatus,
      roomState,
    });
  }, [active, paused, stepIndex, stepElapsedMs, checkStatus, roomState, setTourSnapshot]);

  // Main pause-aware RAF tour loop with explicit check gating.
  useEffect(() => {
    if (!active || closing) return undefined;

    let rafId = 0;
    let lastFrameMs = performance.now();

    const tick = (now) => {
      const dt = Math.min(80, Math.max(0, now - lastFrameMs));
      lastFrameMs = now;

      if (!pausedRef.current) {
        if (!sceneBootedRef.current) {
          if (stateRef.current.screensReady) {
            sceneBootedRef.current = true;
            setSceneBooted(true);
            emitTourEvent('check', {
              stepId: TOUR_STEPS[0].id,
              checkName: 'screensReady',
              passed: true,
              reason: 'room_meshes_ready',
            });
          } else {
            setCheckStatus({ state: 'waiting', label: 'Waiting for 3D workspace meshes…' });
            rafId = window.requestAnimationFrame(tick);
            return;
          }
        }

        if (countdownActiveRef.current) {
          countdownRemainingRef.current = Math.max(0, countdownRemainingRef.current - dt);
          const remaining = countdownRemainingRef.current;
          setCountdownMs(remaining);
          const countDigit = Math.max(1, Math.ceil(remaining / 1000));
          setCheckStatus({ state: 'running', label: `Starting tour in ${countDigit}…` });
          if (remaining <= 0) {
            countdownActiveRef.current = false;
            setIsCountingDown(false);
            if (actionsRef.current.startRadioMusic?.()) musicStartedRef.current = true;
            const firstStep = TOUR_STEPS[0];
            emitTourEvent('step-enter', {
              stepId: firstStep.id,
              index: 0,
              total: TOUR_STEPS.length,
              chapter: firstStep.chapter,
            });
          } else {
            rafId = window.requestAnimationFrame(tick);
            return;
          }
        }

        if (!musicStartedRef.current && actionsRef.current.startRadioMusic?.()) {
          musicStartedRef.current = true;
        }

        const idx = stepIndexRef.current;
        const step = TOUR_STEPS[idx];
        const spec = step ? stepSpecs[step.id] : null;
        if (step && spec) {
          stepElapsedRef.current += dt;
          const elapsed = stepElapsedRef.current;
          setStepElapsedMs(elapsed);

          // Fire cues whose scheduled timestamp and optional readiness predicate are met.
          for (const cue of spec.cues) {
            if (elapsed >= cue.atMs && !firedCuesRef.current.has(cue.key) && (!cue.when || cue.when(stateRef.current))) {
              firedCuesRef.current.add(cue.key);
              emitTourEvent('cue', { stepId: step.id, cue: cue.key, elapsedMs: Math.round(elapsed) });
              try {
                cue.run();
              } catch (err) {
                emitTourEvent('error', { stepId: step.id, cue: cue.key, error: String(err) });
              }
            }
          }

          const checkResult = spec.check(stateRef.current);
          const gate = evaluateCheckGate({
            checkPassed: checkResult.passed,
            elapsedInStepMs: elapsed,
            minDurationMs: step.minDurationMs,
            maxWaitMs: step.maxWaitMs,
          });

          if (gate.reason === 'waiting_for_check') {
            setCheckStatus({ state: 'waiting', label: checkResult.waitingLabel || step.waitingLabel });
            const waitKey = `${step.id}:${checkResult.waitingLabel}`;
            if (lastLoggedWaitKeyRef.current !== waitKey) {
              lastLoggedWaitKeyRef.current = waitKey;
              emitTourEvent('check', {
                stepId: step.id,
                checkName: step.checkName,
                passed: false,
                elapsedMs: Math.round(elapsed),
                detail: checkResult.detail,
              });
            }
          } else if (checkResult.passed) {
            setCheckStatus({ state: 'passed', label: `Check passed · ${step.checkName}` });
          } else {
            setCheckStatus({ state: 'running', label: `Check active · ${step.checkName}` });
          }

          if (gate.ready) {
            emitTourEvent('check', {
              stepId: step.id,
              checkName: step.checkName,
              passed: checkResult.passed,
              reason: gate.reason,
              elapsedMs: Math.round(elapsed),
              detail: checkResult.detail,
            });
            emitTourEvent('step-complete', {
              stepId: step.id,
              index: idx,
              durationMs: Math.round(elapsed),
            });

            if (idx + 1 >= TOUR_STEPS.length) {
              emitTourEvent('complete', { totalSteps: TOUR_STEPS.length });
              onStop('completed');
              return;
            }

            const nextIdx = idx + 1;
            const nextStep = TOUR_STEPS[nextIdx];
            stepIndexRef.current = nextIdx;
            stepElapsedRef.current = 0;
            firedCuesRef.current = new Set();
            lastLoggedWaitKeyRef.current = '';
            setStepIndex(nextIdx);
            setStepElapsedMs(0);
            emitTourEvent('step-enter', {
              stepId: nextStep.id,
              index: nextIdx,
              total: TOUR_STEPS.length,
              chapter: nextStep.chapter,
            });
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [active, closing, emitTourEvent, onStop, stepSpecs]);

  if (!active || !sceneBooted) return null;

  const currentStep = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];
  const progress = computeTourProgress(TOUR_STEPS, stepIndex, stepElapsedMs);
  const countdownDigit = Math.max(1, Math.ceil(countdownMs / 1000));
  const narrativeSide = isCountingDown ? 'left' : (currentStep.side || 'left');
  const compactNarrative = !isCountingDown && currentStep.id.startsWith('monitor-'); // Keep monitor apps spaciously readable once inside desktop.

  return (
    <div className={styles.tourLayer} data-closing={closing ? 'true' : 'false'} aria-live="polite">
      {/* Combined glassy narrative & icon controls card */}
      <aside className={styles.narrativeWrap} data-side={narrativeSide} data-compact={compactNarrative ? 'true' : 'false'} data-outside={roomState.outside ? 'true' : 'false'} aria-hidden={roomState.outside ? 'true' : undefined} aria-label="Guided tour info and controls">
        {isCountingDown ? (
          <div key="countdown" className={styles.narrativeInner}>
            <p className={styles.narrativeEyebrow}>00 / STARTING TOUR</p>
            <h2 className={styles.narrativeTitle}>
              Starting in{' '}
              <em key={countdownDigit} className={styles.countdownDigit}>{countdownDigit}</em>
            </h2>
            <p className={styles.narrativeBody}>
              Press Space anytime to pause or resume, or Stop to explore on your own.
            </p>
          </div>
        ) : (
          <div key={currentStep.id} className={styles.narrativeInner}>
            <p className={styles.narrativeEyebrow}>{currentStep.eyebrow}</p>
            <h2 className={styles.narrativeTitle}>
              {currentStep.title}{' '}
              <em>{currentStep.accent}</em>
            </h2>
            <p className={styles.narrativeBody}>{currentStep.body}</p>
          </div>
        )}

        <div className={styles.cardFooter}>
          <div className={styles.progressTrack} aria-hidden="true">
            <div className={styles.progressFill} style={{ width: `${(isCountingDown ? 0 : progress.percent).toFixed(1)}%` }} />
          </div>
          <div className={styles.cardControls}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={(event) => {
                if (event.detail > 0) event.currentTarget.blur();
                onTogglePause();
              }}
              aria-label={paused ? 'Resume guided tour (Space)' : 'Pause guided tour (Space)'}
              aria-keyshortcuts="Space"
              title={paused ? 'Play (Space)' : 'Pause (Space)'}
            >
              {paused ? (
                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <path d="M4.5 3.2a.7.7 0 0 1 1.07-.59l7.7 4.8a.7.7 0 0 1 0 1.18l-7.7 4.8a.7.7 0 0 1-1.07-.6V3.2Z" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                  <rect x="3.5" y="3" width="3" height="10" rx="1" />
                  <rect x="9.5" y="3" width="3" height="10" rx="1" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.stopIconBtn}`}
              onClick={(event) => {
                if (event.detail > 0) event.currentTarget.blur();
                onStop('user_stop');
              }}
              aria-label="Stop guided tour and explore on your own"
              title="Stop tour"
            >
              <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <rect x="3.5" y="3.5" width="9" height="9" rx="1.6" />
              </svg>
            </button>
            <button
              type="button"
              className={`${styles.iconBtn} ${styles.debugIconBtn}`}
              aria-expanded={debugOpen}
              onClick={(event) => {
                if (event.detail > 0) event.currentTarget.blur();
                setDebugOpen(v => !v);
              }}
              aria-label="Toggle tour events and checks debugger"
              title="Debug events"
            >
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3.5 7 12.5" />
              </svg>
            </button>
          </div>
        </div>
      </aside>

      {/* Simulated shadow cursor for room & app interactions (fades out when idle) */}
      <div
        className={styles.tourCursor}
        data-visible={cursor.visible ? 'true' : 'false'}
        data-clicking={cursor.clicking ? 'true' : 'false'}
        style={{ transform: `translate3d(${Math.round(cursor.x)}px, ${Math.round(cursor.y)}px, 0)` }}
        aria-hidden="true"
      >
        <span className={styles.tourCursorVisual}>
          <span className={styles.tourCursorRipple} />
          <span className={styles.tourCursorDiamond} />
        </span>
      </div>

      {/* Optional Debug Inspector Drawer */}
      {debugOpen && (
        <section className={styles.debugDrawer} data-side={narrativeSide} aria-label="Tour debug inspector">
          <header className={styles.debugHeader}>
            <strong>TOUR DEBUGGER · {currentStep.id}</strong>
            <span>{currentStep.checkName}</span>
          </header>
          <div className={styles.debugStateGrid}>
            <div><span>screens:</span> <strong>{String(roomState.screensReady)}</strong></div>
            <div><span>city:</span> <strong>{String(roomState.cityReady)}</strong></div>
            <div><span>cat:</span> <strong>{roomState.catState}</strong></div>
            <div><span>outside:</span> <strong>{String(roomState.outside)}/{String(roomState.outsideArrived)}</strong></div>
            <div><span>upliance:</span> <strong>{String(!!roomState.upliance)}/{String(roomState.uplianceArrived)}</strong></div>
            <div><span>desktop:</span> <strong>{String(roomState.desktop)}</strong></div>
          </div>
          <div className={styles.debugLog} data-tour-scrollable="true">
            {debugLog.slice(-14).reverse().map((item) => (
              <div key={item.id} className={styles.debugLogRow}>
                <em>{item.type}</em>{' '}
                {item.stepId ? `[${item.stepId}] ` : ''}
                {item.cue ? `cue=${item.cue} ` : ''}
                {item.checkName ? `check=${item.checkName}(${item.passed}) ` : ''}
                {item.detail || item.reason || ''}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
