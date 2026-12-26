// Drives the fine-pointer custom cursor across chooser themes and interactive room targets.
// It falls back to native cursors for form controls, embedded content, coarse pointers, and reduced-motion users.
import { useEffect, useRef } from "react";
import styles from "../styles/ThemeCursor.module.css";

export default function ThemeCursor() {
  const cursor = useRef(null);
  const icon = useRef(null);
  const loadingLabel = useRef(null);

  useEffect(() => {
    const media = window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const node = cursor.current;
    let visible = false;
    let hoveredTarget = null;
    let spin = null;
    let loadingPulse = null;
    let aimCenter = null;
    let aimOrigin = null;
    let aimPoint = null;
    let lastPointer = null;
    let aimMotion = null;
    let zoomAngle = 0;
    let zoomResetTimer = null;
    let tourIdleTimer = null;
    const clearTourIdle = () => {
      window.clearTimeout(tourIdleTimer);
      delete node.dataset.idle;
      delete document.documentElement.dataset.tourCursorHidden;
    };
    const scheduleTourIdle = () => {
      window.clearTimeout(tourIdleTimer);
      if (document.documentElement.dataset.tourActive !== 'true') {
        clearTourIdle();
        return;
      }
      tourIdleTimer = window.setTimeout(() => {
        if (document.documentElement.dataset.tourActive !== 'true') return;
        node.dataset.idle = 'true';
        document.documentElement.dataset.tourCursorHidden = 'true';
      }, 1200);
    };
    const place = ([x,y]) => { node.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
    const glide = (from,to,duration=480) => {
      if (!from || !node.animate) { place(to); return; }
      aimMotion?.cancel();
      const start=`translate3d(${from[0]}px, ${from[1]}px, 0)`,end=`translate3d(${to[0]}px, ${to[1]}px, 0)`;
      node.style.transform=start;
      const motion=node.animate([{transform:start},{transform:end}],{duration,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
      aimMotion=motion;
      motion.onfinish=()=>{
        if(aimMotion!==motion)return;
        // Persist the destination as an inline transform, then release the
        // fill-forwards animation so live pointer movement can take over again.
        place(to);
        motion.cancel();
        aimMotion=null;
      };
    };
    const updateHover = target => {
      const loadingText = target?.tagName === 'CANVAS'
        ? target.dataset.cursorLoading || null
        : target?.closest('[data-cursor-loading]')?.dataset.cursorLoading || null;
      const next = target?.tagName === 'CANVAS'
        ? target.dataset.cursorObject || null
        : target?.closest("a, button, summary, [role='button'], [role='tab']") || null;
      node.dataset.interactive = String(!!next);
      node.dataset.loading = String(!!loadingText);
      if (loadingLabel.current && loadingText) {
        loadingLabel.current.textContent = loadingText === 'true' ? 'Loading…' : loadingText;
      }
      if (next && next !== hoveredTarget && media.matches && target?.closest('[data-cursor-theme="glossy"]')) {
        spin?.cancel();
        spin = node.firstElementChild.animate([{ transform: 'rotate(45deg)' }, { transform: 'rotate(135deg)' }], {
          duration: 700, easing: 'ease-in-out', iterations: 1, fill: 'forwards',
        });
      }
      hoveredTarget = next;
    };
    const objectHover = event => { if (!event.target?.closest('[data-native-cursor]')) updateHover(event.target); };

    const hide = () => {
      clearTourIdle();
      if (!visible && !document.documentElement.dataset.chooserCursor) return;
      visible = false;
      hoveredTarget = null;
      aimCenter = null;
      aimOrigin = null;
      aimPoint = null;
      aimMotion?.cancel();
      aimMotion = null;
      spin?.cancel();
      loadingPulse?.cancel();
      window.clearTimeout(zoomResetTimer);
      zoomAngle = 0;
      if (icon.current) icon.current.style.transform = '';
      node.dataset.visible = "false";
      delete node.dataset.loading;
      icon.current.dataset.visible = "false";
      delete document.documentElement.dataset.chooserCursor;
    };
    const move = event => {
      const target = event.target instanceof Element ? event.target : null;
      if (!media.matches || event.pointerType !== "mouse" || target?.closest('[data-calm="true"]') ||
          target?.closest("input, textarea, select, [data-native-cursor], [contenteditable]:not([contenteditable='false']), iframe, :disabled")) {
        hide();
        return;
      }
      lastPointer = [event.clientX,event.clientY];
      if (!aimCenter) {
        aimMotion?.cancel();
        aimMotion=null;
        place(lastPointer);
      } else if (!aimMotion) place(aimPoint||lastPointer);
      const pane = target?.closest("[data-cursor-theme]");
      node.dataset.theme = pane?.dataset.cursorTheme || "simple";
      icon.current.dataset.theme = node.dataset.theme;
      icon.current.dataset.visible = String(!!pane);
      if (pane) document.documentElement.dataset.chooserCursor = "true";
      else delete document.documentElement.dataset.chooserCursor;
      updateHover(target);
      if (!visible) {
        visible = true;
        node.dataset.visible = "true";
      }
      clearTourIdle();
      scheduleTourIdle();
    };
    const roomZoomAim = event => {
      if (!media.matches) return;
      if (event.detail?.active) {
        const nextCenter=[event.detail.x,event.detail.y];
        if(!aimCenter){
          aimOrigin=lastPointer||nextCenter;
          aimPoint=aimOrigin;
        }
        const progress=Math.max(0,Math.min(1,Number(event.detail.progress)||0));
        const nextPoint=[
          aimOrigin[0]+(nextCenter[0]-aimOrigin[0])*progress,
          aimOrigin[1]+(nextCenter[1]-aimOrigin[1])*progress,
        ];
        const from=aimPoint||aimOrigin;
        aimCenter=nextCenter;
        aimPoint=nextPoint;
        glide(from,aimPoint,140);
        node.dataset.theme = 'glossy';
        node.dataset.interactive = 'true';
        node.dataset.visible = 'true';
        icon.current.dataset.theme = 'glossy';
        icon.current.dataset.visible = 'true';
        document.documentElement.dataset.chooserCursor = 'true';
        visible = true;
      } else {
        const from=aimPoint;
        aimCenter = null;
        aimOrigin = null;
        aimPoint = null;
        if (lastPointer) glide(from||lastPointer,lastPointer,360);
      }
    };

    const enterIgnored = event => {
      if (event.target instanceof Element && event.target.closest('iframe, [data-native-cursor]')) hide();
    };
    const leaveDocument = event => {
      if (!event.relatedTarget) hide();
    };
    const pulseLoading = () => {
      if (!loadingLabel.current || node.dataset.loading !== 'true' || !media.matches || !loadingLabel.current.animate) return;
      loadingPulse?.cancel();
      loadingPulse = loadingLabel.current.animate(
        [{ transform: 'translateY(0) scale(1)' }, { transform: 'translateY(0) scale(1.08)' }, { transform: 'translateY(0) scale(1)' }],
        { duration: 220, easing: 'ease-out' },
      );
    };

    const clearLoading = () => {
      loadingPulse?.cancel();
      node.dataset.loading = 'false';
    };

    const onZoom = event => {
      if (!media.matches || !visible || !icon.current) return;
      const delta = Number(event.detail?.delta) || 0;
      const step = Math.max(-45, Math.min(45, -delta * .35));
      if (!step) return;
      zoomAngle += step;
      icon.current.style.transform = `rotate(${Math.round(zoomAngle)}deg)`;
      window.clearTimeout(zoomResetTimer);
      zoomResetTimer = window.setTimeout(() => {
        zoomAngle = 0;
        if (icon.current) icon.current.style.transform = '';
      }, 450);
    };

    const onTourState = () => {
      if (document.documentElement.dataset.tourActive === 'true') {
        scheduleTourIdle();
      } else {
        clearTourIdle();
        if (lastPointer && media.matches) {
          visible = true;
          node.dataset.visible = 'true';
        }
      }
    };

    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerover", enterIgnored, { passive: true });
    document.addEventListener("pointerout", leaveDocument, { passive: true });
    window.addEventListener('cursor-object-change', objectHover);
    window.addEventListener('room-zoom-cursor',roomZoomAim);
    window.addEventListener('cursor-zoom', onZoom);
    window.addEventListener('cursor-loading-pulse', pulseLoading);
    window.addEventListener('cursor-loading-clear', clearLoading);
    window.addEventListener('afterhours:tour:state', onTourState);
    window.addEventListener("blur", hide);
    window.addEventListener("scroll", hide, { passive: true, capture: true });
    document.documentElement.addEventListener("pointerleave", hide);
    document.addEventListener("visibilitychange", hide);
    media.addEventListener("change", hide);
    return () => {
      hide();
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerover", enterIgnored);
      document.removeEventListener("pointerout", leaveDocument);
      window.removeEventListener('cursor-object-change', objectHover);
      window.removeEventListener('room-zoom-cursor',roomZoomAim);
      window.removeEventListener('cursor-zoom', onZoom);
      window.removeEventListener('cursor-loading-pulse', pulseLoading);
      window.removeEventListener('cursor-loading-clear', clearLoading);
      window.removeEventListener('afterhours:tour:state', onTourState);
      window.removeEventListener("blur", hide);
      window.removeEventListener("scroll", hide, true);
      document.documentElement.removeEventListener("pointerleave", hide);
      document.removeEventListener("visibilitychange", hide);
      media.removeEventListener("change", hide);
    };
  }, []);

  // One translated layer keeps the icon and rotating glow exactly together.
  return <div ref={cursor} className={styles.cursor} aria-hidden="true">
    <span />
    <div ref={icon} className={styles.icon} />
    <div ref={loadingLabel} className={styles.loadingLabel} />
  </div>;
}
