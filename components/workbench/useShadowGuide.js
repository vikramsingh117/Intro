// Manages the multi-step shadow cursor guide across the desk monitor and Rewind app icon.
import { useCallback, useEffect, useRef, useState } from 'react';
import { trackInteraction } from '../../lib/visitor-analytics';

export default function useShadowGuide({
  workbenchRef,
  desktopRef,
  latestMouse,
  focused,
  aimingPaper,
  sceneRestarting,
  entered,
  desktop,
  photo,
  workBoard,
  outside,
  notebook,
  upliance,
  wearingGlasses,
}) {
  const [guideStep, setGuideStep] = useState('monitor');
  const [guideOrigin, setGuideOrigin] = useState(null);
  const [guideDelayDone, setGuideDelayDone] = useState(false);
  const guideStepShown = useRef(null);

  const monitorGuideReady = guideStep === 'monitor' && !focused && !aimingPaper && !sceneRestarting;
  const rewindGuideReady = guideStep === 'rewind' && entered && desktop && !photo && !outside && !notebook && !upliance;
  const currentGuideReady = monitorGuideReady || rewindGuideReady;

  useEffect(() => {
    setGuideDelayDone(false);
    setGuideOrigin(null);
    if (!currentGuideReady) return;
    const timer = window.setTimeout(() => setGuideDelayDone(true), 2000);
    return () => window.clearTimeout(timer);
  }, [guideStep, currentGuideReady]);

  useEffect(() => {
    if (!currentGuideReady || !guideDelayDone || guideOrigin) return;
    if (latestMouse.current) {
      guideStepShown.current = guideStep;
      setGuideOrigin(latestMouse.current);
      return;
    }
    const onMove = (event) => {
      if (event.pointerType !== 'mouse') return;
      const point = { x: event.clientX, y: event.clientY };
      latestMouse.current = point;
      guideStepShown.current = guideStep;
      setGuideOrigin(point);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [currentGuideReady, guideDelayDone, guideOrigin, guideStep, latestMouse]);

  useEffect(() => {
    if (guideStep !== 'monitor') return;
    if (entered) {
      if (guideStepShown.current === 'monitor') trackInteraction('guide_followed', 'monitor');
      setGuideStep('rewind');
      return;
    }
    const ignored = photo
      ? 'photo'
      : workBoard
        ? 'work_board'
        : outside
          ? 'window'
          : notebook
            ? 'notebook'
            : upliance
              ? 'upliance'
              : wearingGlasses
                ? 'glasses'
                : null;
    if (ignored) {
      if (guideStepShown.current === 'monitor') trackInteraction('guide_ignored', ignored);
      setGuideStep('done');
    }
  }, [guideStep, entered, photo, workBoard, outside, notebook, upliance, wearingGlasses]);

  useEffect(() => {
    if (guideStep === 'rewind' && !entered && !outside && guideStepShown.current === 'rewind') {
      trackInteraction('guide_ignored', 'exit_monitor');
      setGuideStep('done');
    }
  }, [guideStep, entered, outside]);

  const handleDesktopGuideAction = useCallback((action, title) => {
    if (guideStep !== 'rewind') return;
    if (action === 'open' && title === 'Rewind') {
      if (guideStepShown.current === 'rewind') trackInteraction('guide_followed', 'rewind');
      setGuideStep('done');
      return;
    }
    if (guideStepShown.current === 'rewind') trackInteraction('guide_ignored', title);
    setGuideStep('done');
  }, [guideStep]);

  const getGuideTarget = useCallback(() => {
    if (guideStep === 'monitor') {
      const canvas = workbenchRef.current?.querySelector('canvas');
      const rect = canvas?.getBoundingClientRect();
      const sx = Number(desktopRef.current?.dataset.screenX);
      const sy = Number(desktopRef.current?.dataset.screenY);
      return rect && Number.isFinite(sx) && Number.isFinite(sy) ? { x: rect.left + sx, y: rect.top + sy } : null;
    }
    if (guideStep === 'rewind') {
      const el = desktopRef.current?.querySelector('[data-guide-target="rewind"]');
      const rect = el?.getBoundingClientRect();
      return rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, element: el } : null;
    }
    return null;
  }, [guideStep, workbenchRef, desktopRef]);

  const shadowGuideActive = currentGuideReady && guideDelayDone && !!guideOrigin;

  return {
    guideOrigin,
    getGuideTarget,
    shadowGuideActive,
    handleDesktopGuideAction,
  };
}
