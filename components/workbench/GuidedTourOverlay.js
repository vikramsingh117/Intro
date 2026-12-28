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
import styles from '../../styles/GuidedTour.module.css';

const WORLD_POINTS = {
  catSleep: [3.15, -1.12, 1.18],
  deskLamp: [-3.35, -0.35, -0.45],
  ceilingLight: [6.8, 3.8, -0.45],
  notebook: [-1.7, -1.35, 0.65],
  paperPile: [-1.15, -1.26, -0.62],
  upliance: [6.61, -0.5, -0.17],
  monitor: [1.5, 0.21, -0.51],
};

const isPortraitViewport = () =>
  typeof window !== 'undefined' && (window.innerWidth <= 760 || window.innerWidth < window.innerHeight);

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
  const stepSpecs = useMemo(() => ({
    'room-arrival': {
      cues: [
        {
          atMs: 450,
          key: 'cursor-cat',
          run: () => {
            moveCursorToWorld(WORLD_POINTS.catSleep, 'Cat · wake up');
          },
        },
        {
          atMs: 1700,
          key: 'wake-cat',
          run: () => {
            triggerCursorClick();
            actionsRef.current.wakeCat();
          },
        },
        {
          atMs: 2300,
          key: 'orbit-zoom-in',
          run: () => {
            hideCursor();
            tourCameraRef.current?.orbitBy({ deltaAzimuth: 0.14, deltaPolar: -0.05, distance: 11.0, duration: 3.4 });
          },
        },
        {
          atMs: 6100,
          key: 'orbit-zoom-out',
          run: () => {
            tourCameraRef.current?.orbitBy(
              isPortraitViewport()
                ? { deltaAzimuth: -0.32, deltaPolar: 0.04, zoomMultiplier: 0.9, duration: 1.6, target: [-2.4, 0.0, -0.5] }
                : { deltaAzimuth: -0.24, deltaPolar: 0.04, distance: 16.2, duration: 3.4 }
            );
          },
        },
        {
          atMs: 7900,
          key: 'cursor-lamp',
          run: () => {
            moveCursorToWorld(WORLD_POINTS.deskLamp, 'Desk lamp · flick');
          },
        },
        {
          atMs: 9200,
          key: 'desk-lamp-flick-off',
          run: () => {
            triggerCursorClick();
            actionsRef.current.toggleDeskLamp();
          },
        },
        {
          atMs: 9850,
          key: 'desk-lamp-flick-on',
          run: () => {
            triggerCursorClick();
            actionsRef.current.toggleDeskLamp();
          },
        },
      ],
      check: (s) => {
        const passed = s.screensReady && s.catState !== 'sleeping';
        return {
          passed,
          detail: `screensReady=${s.screensReady}, catState=${s.catState}`,
          waitingLabel: !s.screensReady ? 'Waiting for 3D room meshes…' : 'Waking desk cat…',
        };
      },
    },
    'room-interactions': {
      cues: [
        {
          atMs: 300,
          key: 'orbit-desk-sweep',
          run: () => {
            hideCursor();
            tourCameraRef.current?.orbitBy(
              isPortraitViewport()
                ? { deltaAzimuth: 0.34, deltaPolar: -0.02, zoomMultiplier: 0.88, duration: 4.0, target: [4.4, 0.8, -0.35] }
                : { deltaAzimuth: 0.24, deltaPolar: 0.02, distance: 13.8, duration: 4.2 }
            );
          },
        },
        {
          atMs: 4400,
          key: 'cursor-upliance',
          run: () => {
            moveCursorToWorld(WORLD_POINTS.upliance);
          },
        },
        {
          atMs: 5600,
          key: 'hover-upliance',
          run: () => {
            actionsRef.current.setUplianceHovered(true);
          },
        },
        {
          atMs: 5900,
          key: 'mobile-swing-ceiling-light',
          when: () => isPortraitViewport(),
          run: () => {
            moveCursorToWorld(WORLD_POINTS.ceilingLight);
            triggerCursorClick();
            actionsRef.current.toggleCeilingLight();
          },
        },
        {
          atMs: 6600,
          key: 'mobile-ceiling-light-on',
          when: () => isPortraitViewport() && firedCuesRef.current.has('mobile-swing-ceiling-light'),
          run: () => {
            triggerCursorClick();
            actionsRef.current.toggleCeilingLight();
            hideCursor();
          },
        },
        {
          atMs: 8200,
          key: 'unhover-upliance',
          run: () => {
            hideCursor();
            actionsRef.current.setUplianceHovered(false);
          },
        },
      ],
      check: (s) => {
        const catHeadingToWindow = ['walkToWindow', 'jumpToWindow', 'onWindow'].includes(s.catState);
        return {
          passed: catHeadingToWindow,
          detail: `catState=${s.catState}`,
          waitingLabel: `Cat walking toward window (${s.catState})…`,
        };
      },
    },
    'paper-toss': {
      cues: [
        {
          atMs: 0,
          key: 'zoom-desk-14x',
          run: () => {
            hideCursor();
            actionsRef.current.setUplianceHovered(false);
            tourCameraRef.current?.orbitBy({ zoomMultiplier: 1.4, deltaAzimuth: -0.06, deltaPolar: -0.02, duration: 1.6 });
          },
        },
        {
          atMs: 400,
          key: 'open-notebook-3d',
          run: () => {
            actionsRef.current.setNotebookPage(0);
            actionsRef.current.setNotebookOpen(true);
          },
        },
        {
          atMs: 1850,
          key: 'flip-page-1',
          when: () => firedCuesRef.current.has('open-notebook-3d'),
          run: () => {
            actionsRef.current.setNotebookPage(1);
          },
        },
        {
          atMs: 3350,
          key: 'flip-page-2',
          when: () => firedCuesRef.current.has('flip-page-1'),
          run: () => {
            actionsRef.current.setNotebookPage(2);
          },
        },
        {
          atMs: 4100,
          key: 'center-12x-before-throw',
          run: () => {
            tourCameraRef.current?.resetToHome({ zoomMultiplier: 1.2, azimuth: 0, duration: 1.5 });
          },
        },
        {
          atMs: 4950,
          key: 'flip-page-3',
          when: () => firedCuesRef.current.has('flip-page-2'),
          run: () => {
            actionsRef.current.setNotebookPage(3);
          },
        },
        {
          atMs: 5850,
          key: 'cursor-paper-pile',
          when: () => firedCuesRef.current.has('center-12x-before-throw') && !!tourCameraRef.current?.isSettled(),
          run: () => {
            moveCursorToWorld(WORLD_POINTS.paperPile);
          },
        },
        {
          atMs: 6550,
          key: 'pickup-paper',
          when: (s) => !s.notebook && s.paperCount > 0 && firedCuesRef.current.has('center-12x-before-throw') && !!tourCameraRef.current?.isSettled(),
          run: () => {
            triggerCursorClick();
            actionsRef.current.pickUpPaper();
          },
        },
        {
          atMs: 7550,
          key: 'toss-paper-1',
          when: (s) => s.aimingPaper && actionsRef.current.isPaperReady(),
          run: () => {
            triggerCursorClick();
            actionsRef.current.flickPaper(-0.58, -0.92);
          },
        },
        {
          atMs: 9050,
          key: 'toss-paper-2',
          when: (s) => firedCuesRef.current.has('toss-paper-1') && (!s.aimingPaper || actionsRef.current.isPaperReady()),
          run: () => {
            hideCursor();
            if (stateRef.current.aimingPaper) {
              actionsRef.current.flickPaper(0.02, -2.05);
              actionsRef.current.finishPaperAim();
            }
          },
        },
        {
          atMs: 9550,
          key: 'close-notebook-3d',
          when: () => firedCuesRef.current.has('flip-page-3') && firedCuesRef.current.has('toss-paper-2'),
          run: () => {
            actionsRef.current.setNotebookOpen(false);
            if (!isPortraitViewport()) {
              tourCameraRef.current?.orbitBy({ zoomMultiplier: 1.05, deltaAzimuth: 0.24, deltaPolar: -0.04, duration: 1.1 });
            }
          },
        },
        {
          atMs: 10750,
          key: 'cursor-ceiling-light',
          when: () => !isPortraitViewport() && firedCuesRef.current.has('toss-paper-2') && !!tourCameraRef.current?.isSettled(),
          run: () => {
            moveCursorToWorld(WORLD_POINTS.ceilingLight);
          },
        },
        {
          atMs: 11700,
          key: 'swing-ceiling-light',
          when: () => !isPortraitViewport() && firedCuesRef.current.has('cursor-ceiling-light'),
          run: () => {
            triggerCursorClick();
            actionsRef.current.toggleCeilingLight();
          },
        },
        {
          atMs: 12300,
          key: 'ceiling-light-on',
          when: () => !isPortraitViewport() && firedCuesRef.current.has('swing-ceiling-light'),
          run: () => {
            triggerCursorClick();
            actionsRef.current.toggleCeilingLight();
            hideCursor();
          },
        },
      ],
      check: (s) => {
        const tossed = firedCuesRef.current.has('toss-paper-2') && firedCuesRef.current.has('close-notebook-3d') && !s.aimingPaper;
        const ceilingSwung = isPortraitViewport() || firedCuesRef.current.has('ceiling-light-on');
        const readyForWindow = s.catState === 'onWindow' && s.cityReady;
        let waitingLabel = 'Flipping notebook and tossing paper balls…';
        if (tossed && !ceilingSwung) waitingLabel = 'Interacting with ceiling light…';
        else if (tossed && s.catState !== 'onWindow') waitingLabel = `Waiting for cat at window (${s.catState})…`;
        else if (tossed && !s.cityReady) waitingLabel = 'Waiting for night city skyline to finish loading…';
        return {
          passed: tossed && ceilingSwung && readyForWindow,
          detail: `tossed=${tossed}, ceilingSwung=${ceilingSwung}, catState=${s.catState}, cityReady=${s.cityReady}`,
          waitingLabel,
        };
      },
    },
    'window-outside': {
      cues: [
        {
          atMs: 0,
          key: 'enter-window',
          run: () => {
            hideCursor();
            actionsRef.current.setUplianceHovered(false);
            actionsRef.current.openWindow();
          },
        },
        {
          atMs: 2000,
          key: 'drag-right-zoom-bridge',
          when: (s) => s.outside && s.outsideArrived,
          run: () => {
            // Smoothly pan right toward the elevated metros and distant bridge, zoom in, and hold for 6+ seconds.
            tourCameraRef.current?.lookOutside(
              isPortraitViewport()
                ? { yaw: -0.44, pitch: -0.06, zoom: 0.48, rate: 1.25 }
                : { yaw: -0.22, pitch: -0.06, zoom: 0.72, rate: 1.15 }
            );
          },
        },
        {
          atMs: 9800,
          key: 'look-bottom-left',
          when: (s) => s.outside && s.outsideArrived && firedCuesRef.current.has('drag-right-zoom-bridge'),
          run: () => {
            // Two seconds before returning to 3D, focus smoothly toward the bottom-left exterior view.
            tourCameraRef.current?.lookOutside(
              isPortraitViewport()
                ? { yaw: 0.34, pitch: -0.1, zoom: 0.42, rate: 1.45 }
                : { yaw: 0.22, pitch: -0.1, zoom: 0.56, rate: 1.45 }
            );
          },
        },
      ],
      check: (s) => {
        const lookedRight = firedCuesRef.current.has('drag-right-zoom-bridge');
        const lookedBottomLeft = firedCuesRef.current.has('look-bottom-left');
        return {
          passed: s.outside && s.outsideArrived && lookedRight && lookedBottomLeft,
          detail: `outside=${s.outside}, outsideArrived=${s.outsideArrived}, lookedRight=${lookedRight}, lookedBottomLeft=${lookedBottomLeft}`,
          waitingLabel: !s.outsideArrived ? 'Moving camera to city window…' : 'Viewing metros & bridge…',
        };
      },
    },
    'cat-to-upliance': {
      cues: [
        {
          atMs: 0,
          key: 'leave-window-hold-cat-upliance',
          run: () => {
            actionsRef.current.setHoldCatOnUpliance(true);
            actionsRef.current.leaveWindow();
          },
        },
        {
          atMs: 1450,
          key: 'drag-to-upliance-on-land',
          when: (s) => s.catState === 'uplianceLick',
          run: () => {
            tourCameraRef.current?.glideCamera({ position: [7.8, 1.5, 9.2], target: [6.75, -0.5, -0.17], duration: 2.4 });
            moveCursorToWorld(WORLD_POINTS.upliance, 'Upliance');
            actionsRef.current.setUplianceHovered(true);
          },
        },
      ],
      check: (s) => {
        const landed = s.catState === 'uplianceLick';
        const framed = firedCuesRef.current.has('drag-to-upliance-on-land');
        const settled = !!tourCameraRef.current?.isSettled();
        return {
          passed: landed && framed && settled,
          detail: `catState=${s.catState}, framed=${framed}, settled=${settled}`,
          waitingLabel: !landed ? `Cat running toward Upliance (${s.catState})…` : 'Framing Upliance…',
        };
      },
    },
    'upliance-focus': {
      cues: [
        {
          atMs: 0,
          key: 'focus-upliance',
          run: () => {
            hideCursor();
            actionsRef.current.setUplianceHovered(false);
            actionsRef.current.setUpliancePage(0);
            actionsRef.current.openUpliance();
          },
        },
        {
          atMs: 5200,
          key: 'upliance-page-1',
          when: (s) => !!s.upliance && s.uplianceArrived,
          run: () => {
            actionsRef.current.setUpliancePage(1);
          },
        },
      ],
      check: (s) => {
        const page2Shown = firedCuesRef.current.has('upliance-page-1');
        return {
          passed: !!s.upliance && s.uplianceArrived && page2Shown,
          detail: `upliance=${!!s.upliance}, uplianceArrived=${s.uplianceArrived}, page2Shown=${page2Shown}`,
          waitingLabel: !s.uplianceArrived ? 'Zooming into Upliance…' : 'Showing Upliance pages…',
        };
      },
    },
    'cat-to-monitor': {
      cues: [
        {
          atMs: 0,
          key: 'zoom-out-upliance',
          run: () => {
            actionsRef.current.closeUpliance();
          },
        },
        {
          atMs: 1650,
          key: 'release-cat-after-zoom-out',
          when: (s) => !s.upliance && !!tourCameraRef.current?.isSettled(),
          run: () => {
            actionsRef.current.setHoldCatOnUpliance(false);
          },
        },
        {
          atMs: 5800,
          key: 'cursor-to-monitor',
          when: (s) => s.catState === 'longJumpToMonitor' || s.catState === 'inMonitor',
          run: () => {
            moveCursorToMonitor('Monitor · explore my work');
          },
        },
      ],
      check: (s) => ({
        passed: s.catState === 'inMonitor',
        detail: `catState=${s.catState}`,
        waitingLabel: s.upliance ? 'Zooming out from Upliance…' : `Cat jumping into monitor (${s.catState})…`,
      }),
    },
    'monitor-projects': {
      cues: [
        {
          atMs: 0,
          key: 'enter-monitor',
          run: () => {
            triggerCursorClick();
            actionsRef.current.openMonitor();
          },
        },
        {
          atMs: 2100,
          key: 'cursor-projects',
          when: (s) => s.desktop,
          run: () => {
            moveCursorToApp('Projects', 'Projects');
          },
        },
        {
          atMs: 3400,
          key: 'open-projects',
          when: (s) => s.desktop && firedCuesRef.current.has('cursor-projects'),
          run: () => {
            triggerCursorClick();
            desktopTourRef.current?.openApp('Projects');
          },
        },
        {
          atMs: 6400,
          key: 'scroll-projects-1',
          when: () => !!desktopTourRef.current?.isWindowMounted('Projects'),
          run: () => {
            hideCursor();
            desktopTourRef.current?.scrollActiveWindow(340, 2200);
          },
        },
        {
          atMs: 10200,
          key: 'scroll-projects-2',
          when: () => !!desktopTourRef.current?.isWindowMounted('Projects'),
          run: () => {
            desktopTourRef.current?.scrollActiveWindow(720, 2200);
          },
        },
      ],
      check: (s) => {
        const mounted = !!desktopTourRef.current?.isWindowMounted('Projects');
        return {
          passed: s.desktop && mounted,
          detail: `desktop=${s.desktop}, projectsMounted=${mounted}`,
          waitingLabel: !s.desktop ? 'Zooming into monitor…' : 'Opening Projects…',
        };
      },
    },
    'monitor-credits': {
      cues: [
        {
          atMs: 300,
          key: 'cursor-credits',
          when: (s) => s.desktop,
          run: () => {
            moveCursorToApp('Credits', 'Credits');
          },
        },
        {
          atMs: 1600,
          key: 'open-credits',
          when: (s) => s.desktop && firedCuesRef.current.has('cursor-credits'),
          run: () => {
            triggerCursorClick();
            desktopTourRef.current?.openApp('Credits');
          },
        },
        {
          atMs: 2900,
          key: 'hide-cursor-final',
          run: () => {
            hideCursor();
          },
        },
        {
          atMs: 3650,
          key: 'zoom-out-monitor',
          when: () => firedCuesRef.current.has('open-credits') && !!desktopTourRef.current?.isWindowMounted('Credits'),
          run: () => {
            actionsRef.current.leaveMonitor();
          },
        },
      ],
      check: (s) => {
        const creditsOpened = firedCuesRef.current.has('open-credits');
        const zoomedOut = firedCuesRef.current.has('zoom-out-monitor') && !s.desktop && !!tourCameraRef.current?.isSettled();
        return {
          passed: creditsOpened && zoomedOut,
          detail: `creditsOpened=${creditsOpened}, desktop=${s.desktop}, settled=${!!tourCameraRef.current?.isSettled()}`,
          waitingLabel: !creditsOpened ? 'Opening Credits…' : 'Zooming out from monitor…',
        };
      },
    },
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
              Starting in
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
              {currentStep.title}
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
