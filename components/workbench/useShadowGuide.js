// Manages the multi-step shadow cursor guide across the desk monitor, About Me icon, and 2025 timeline.
import { useCallback, useEffect, useRef, useState } from 'react';
import { trackInteraction } from '../../lib/visitor-analytics';

export default function useShadowGuide({
  workbenchRef,
  desktopRef,
  latestMouse,
  focused,
  aimingPaper,
  sceneRestarting,
  roomYear,
  entered,
  desktop,
  photo,
  workBoard,
  outside,
  notebook,
  upliance,
  stickyNotes,
  wearingGlasses,
}) {
  const [guideStep, setGuideStep] = useState('monitor');
  const [guideOrigin, setGuideOrigin] = useState(null);
  const [guideDelayDone, setGuideDelayDone] = useState(false);
  const guideStepShown = useRef(null);

  const monitorGuideReady = guideStep === 'monitor' && !focused && !aimingPaper && !sceneRestarting && roomYear === '2026';
  const aboutGuideReady = guideStep === 'about_me' && entered && desktop && !photo && !outside && !notebook && !upliance && roomYear === '2026';
  const timelineGuideReady = guideStep === 'timeline_2025' && entered && desktop && !photo && !outside && !notebook && !upliance && roomYear === '2026';
  const currentGuideReady = monitorGuideReady || aboutGuideReady || timelineGuideReady;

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
      setGuideStep('about_me');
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
              : stickyNotes.editor || stickyNotes.placing
                ? 'sticky_note'
                : wearingGlasses
                  ? 'glasses'
                  : roomYear !== '2026'
                    ? `room_${roomYear}`
                    : null;
    if (ignored) {
      if (guideStepShown.current === 'monitor') trackInteraction('guide_ignored', ignored);
      setGuideStep('done');
    }
  }, [guideStep, entered, photo, workBoard, outside, notebook, upliance, stickyNotes.editor, stickyNotes.placing, wearingGlasses, roomYear]);

  useEffect(() => {
    if ((guideStep === 'about_me' || guideStep === 'timeline_2025') && !entered && !outside && guideStepShown.current === guideStep) {
      trackInteraction('guide_ignored', 'exit_monitor');
      setGuideStep('done');
    }
  }, [guideStep, entered, outside]);

  const handleDesktopGuideAction = useCallback((action, title) => {
    if (guideStep === 'about_me') {
      if (action === 'open' && title === 'About Me') {
        if (guideStepShown.current === 'about_me') trackInteraction('guide_followed', 'about_me');
        setGuideStep('timeline_2025');
        return;
      }
      if (guideStepShown.current === 'about_me') trackInteraction('guide_ignored', title);
      setGuideStep('done');
      return;
    }
    if (guideStep === 'timeline_2025') {
      if ((action === 'focus' || action === 'open') && title === 'About Me') return;
      if (guideStepShown.current === 'timeline_2025') trackInteraction('guide_ignored', title);
      setGuideStep('done');
    }
  }, [guideStep]);

  const handleJourneyGuideEvent = useCallback((kind, value) => {
    if (guideStep === 'timeline_2025') {
      if (kind === 'year') {
        if (guideStepShown.current === 'timeline_2025') trackInteraction('guide_followed', `timeline_${value}`);
        setGuideStep('done');
        return;
      }
      if (guideStepShown.current === 'timeline_2025') trackInteraction('guide_ignored', `about_${value}`);
      setGuideStep('done');
    }
  }, [guideStep]);

  const getGuideTarget = useCallback(() => {
    if (guideStep === 'monitor') {
      const canvas = workbenchRef.current?.querySelector('canvas');
      const rect = canvas?.getBoundingClientRect();
      const sx = Number(desktopRef.current?.dataset.screenX);
      const sy = Number(desktopRef.current?.dataset.screenY);
      return rect && Number.isFinite(sx) && Number.isFinite(sy) ? { x: rect.left + sx, y: rect.top + sy } : null;
    }
    if (guideStep === 'about_me') {
      const el = desktopRef.current?.querySelector('[data-guide-target="about-me"]');
      const rect = el?.getBoundingClientRect();
      return rect && rect.width ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, element: el } : null;
    }
    if (guideStep === 'timeline_2025') {
      const el = desktopRef.current?.querySelector('[data-guide-target="timeline-prev"]');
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
    handleJourneyGuideEvent,
  };
}
