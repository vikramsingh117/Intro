// Handles wheel, pinch, and Safari gesture exit/zoom controls when a room object is focused, plus guided tour wheel locks.
import { useEffect, useRef } from 'react';

export default function useFocusExitGestures({
  workbenchRef,
  windowZoomControls,
  focused,
  focusKey,
  outside,
  tourActive,
  zoomOutOfFocus,
}) {
  const zoomOutOfFocusRef = useRef(zoomOutOfFocus);
  zoomOutOfFocusRef.current = zoomOutOfFocus;
  const previousFocusKey = useRef(focusKey);

  useEffect(() => {
    const previous = previousFocusKey.current;
    previousFocusKey.current = focusKey;
    if (!focused || tourActive) return;
    const element = workbenchRef.current;
    if (!element) return;
    const switchedBetweenFocused = previous !== focusKey && previous.includes('true');
    const readyAt = switchedBetweenFocused ? performance.now() + 450 : 0;
    let exited = false;
    let pinchStart = null;
    let gestureStartScale = 1;
    const inside = (event) => (event.target instanceof Node && element.contains(event.target)) || element.matches(':hover');
    const isScrollableContent = (target) => {
      let node = target instanceof Element ? target : null;
      while (node && node !== element) {
        const style = window.getComputedStyle(node);
        if (node.hasAttribute?.('data-window-body')) return true;
        if (/auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return true;
        node = node.parentElement;
      }
      return false;
    };
    const exit = () => {
      if (exited || performance.now() < readyAt) return;
      exited = true;
      zoomOutOfFocusRef.current();
    };
    const wheel = (event) => {
      if (!inside(event)) return;
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      if (outside) {
        if (!delta) return;
        if (windowZoomControls.current?.handleWheel(delta, event)) {
          event.preventDefault();
          return;
        }
        if (delta <= 0) return;
        event.preventDefault();
        exit();
        return;
      }
      if (delta <= 0) return;
      // Plain scrolling over text, apps, editors, and other scrollable regions
      // always belongs to that content, including at its top or bottom edge.
      // A modifier-pinch or a wheel over non-scrollable space can still exit.
      if (!(event.ctrlKey || event.metaKey) && isScrollableContent(event.target)) return;
      event.preventDefault();
      exit();
    };
    const distance = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const touchStart = (event) => {
      if (inside(event) && event.touches.length === 2) pinchStart = distance(event.touches);
    };
    const touchMove = (event) => {
      if (pinchStart !== null && event.touches.length === 2 && distance(event.touches) < pinchStart - 12) exit();
    };
    const touchEnd = () => {
      pinchStart = null;
    };
    const gestureStart = (event) => {
      if (inside(event)) {
        event.preventDefault();
        gestureStartScale = Number.isFinite(event.scale) ? event.scale : 1;
      }
    };
    const gestureChange = (event) => {
      if (!inside(event)) return;
      event.preventDefault();
      if (Number.isFinite(event.scale) && event.scale < gestureStartScale * 0.98) exit();
    };
    window.addEventListener('wheel', wheel, { capture: true, passive: false });
    window.addEventListener('touchstart', touchStart, { capture: true, passive: true });
    window.addEventListener('touchmove', touchMove, { capture: true, passive: true });
    window.addEventListener('touchend', touchEnd, { capture: true, passive: true });
    window.addEventListener('touchcancel', touchEnd, { capture: true, passive: true });
    window.addEventListener('gesturestart', gestureStart, { capture: true, passive: false });
    window.addEventListener('gesturechange', gestureChange, { capture: true, passive: false });
    return () => {
      window.removeEventListener('wheel', wheel, { capture: true });
      window.removeEventListener('touchstart', touchStart, { capture: true });
      window.removeEventListener('touchmove', touchMove, { capture: true });
      window.removeEventListener('touchend', touchEnd, { capture: true });
      window.removeEventListener('touchcancel', touchEnd, { capture: true });
      window.removeEventListener('gesturestart', gestureStart, { capture: true });
      window.removeEventListener('gesturechange', gestureChange, { capture: true });
    };
  }, [workbenchRef, windowZoomControls, focused, focusKey, outside, tourActive]);

  useEffect(() => {
    if (!tourActive) return undefined;
    const element = workbenchRef.current;
    if (!element) return undefined;
    const onWheel = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-tour-scrollable="true"]')) return;
      if (target && element.contains(target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, [workbenchRef, tourActive]);
}
