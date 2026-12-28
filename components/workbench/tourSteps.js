// Defines the guided-tour world waypoints, viewport helper, and step cue/readiness specs.
export const WORLD_POINTS = {
  catSleep: [3.15, -1.12, 1.18],
  deskLamp: [-3.35, -0.35, -0.45],
  ceilingLight: [6.8, 3.8, -0.45],
  notebook: [-1.7, -1.35, 0.65],
  paperPile: [-1.15, -1.26, -0.62],
  upliance: [6.61, -0.5, -0.17],
  monitor: [1.5, 0.21, -0.51],
};

export const isPortraitViewport = () =>
  typeof window !== 'undefined' && (window.innerWidth <= 760 || window.innerWidth < window.innerHeight);

export function buildTourStepSpecs({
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
}) {
  return {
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
  };
}
