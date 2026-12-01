// Renders a non-interactive ghost cursor that glides once toward a target control to guide first-time navigation.
// It runs only for fine pointers without reduced motion and cancels cleanly when inactive.
import { useEffect, useRef } from 'react';
import styles from '../../styles/Workbench.module.css';
import { isShadowCursorOnTarget } from './shadowCursorHover.mjs';

export default function ShadowCursor({ active, from, getTarget, reduced = false }) {
  const cursor = useRef(null);

  useEffect(() => {
    const node = cursor.current;
    if (!node || !active || reduced) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) return;

    let cancelled = false;
    let animation = null;
    let timer = null;
    let frame = 0;
    let hoveredElement = null;

    const setHovered = next => {
      if (hoveredElement && hoveredElement !== next) {
        delete hoveredElement.dataset.guideHover;
        hoveredElement = null;
      }
      if (next && next !== hoveredElement) {
        next.dataset.guideHover = 'true';
        hoveredElement = next;
      }
    };

    const runOnce = () => {
      if (cancelled) return;
      const target = getTarget?.();
      if (!target) {
        timer = window.setTimeout(runOnce, 120);
        return;
      }
      const start = from || { x: target.x - 100, y: target.y - 70 };
      const sx = Math.round(start.x);
      const sy = Math.round(start.y);
      const tx = Math.round(target.x);
      const ty = Math.round(target.y);
      const targetElement = target.element || null;

      window.cancelAnimationFrame(frame);
      setHovered(null);
      animation?.cancel();
      animation = node.animate(
        [
          { transform: `translate3d(${sx}px, ${sy}px, 0) scale(1)`, opacity: 0, offset: 0 },
          { transform: `translate3d(${sx}px, ${sy}px, 0) scale(1)`, opacity: .78, offset: .14 },
          { transform: `translate3d(${tx}px, ${ty}px, 0) scale(1)`, opacity: .82, offset: .64 },
          { transform: `translate3d(${tx}px, ${ty}px, 0) scale(.82)`, opacity: .9, offset: .76 },
          { transform: `translate3d(${tx}px, ${ty}px, 0) scale(1)`, opacity: 0, offset: .95 },
          { transform: `translate3d(${tx}px, ${ty}px, 0) scale(1)`, opacity: 0, offset: 1 },
        ],
        { duration: 4000, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' }
      );
      if (targetElement) {
        animation.onfinish = () => {
          window.cancelAnimationFrame(frame);
          setHovered(null);
        };
        const syncHover = () => {
          if (cancelled) return;
          if (!targetElement.isConnected || animation?.playState === 'finished') {
            setHovered(null);
            return;
          }
          const box = node.getBoundingClientRect();
          const opacity = Number(window.getComputedStyle(node).opacity);
          const hovered = isShadowCursorOnTarget(box, targetElement.getBoundingClientRect(), opacity, hoveredElement === targetElement);
          setHovered(hovered ? targetElement : null);
          frame = window.requestAnimationFrame(syncHover);
        };
        frame = window.requestAnimationFrame(syncHover);
      }
    };

    runOnce();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.cancelAnimationFrame(frame);
      setHovered(null);
      animation?.cancel();
    };
  }, [active, from, getTarget, reduced]);

  if (!active || reduced) return null;
  return (
    <div ref={cursor} className={styles.shadowCursor} aria-hidden="true">
      <span className={styles.shadowCursorRing} />
      <span className={styles.shadowCursorIcon} />
    </div>
  );
}
