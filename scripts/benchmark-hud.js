// Injected into both deployments via Playwright addInitScript before app code runs.
// Records rAF frame times, WebGL draw/triangle/VRAM stats, long tasks, and draws a compact HUD.
(() => {
  if (window.__BENCH__) return;

  const config = window.__BENCH_CONFIG__ || { label: 'BUILD', accent: '#34d399', showHud: false };
  const state = {
    label: config.label,
    accent: config.accent,
    showHud: config.showHud !== false,
    checkpoint: 'Boot & Preload',
    active: false,
    benchStartedPerf: null,
    activeStartedPerf: null,
    entryNavStartPerf: performance.now(),
    afterHoursEnteredPerf: null,
    firstWebglDrawPerf: null,
    preloadReadyMs: null,
    totals: {
      drawCalls: 0,
      triangles: 0,
      fboSwitches: 0,
      texUploads: 0,
      texBytes: 0,
      renderedFrames: 0,
    },
    frame: {
      drawCalls: 0,
      triangles: 0,
      fboSwitches: 0,
    },
    lastFbo: null,
    samples: [],
    timeline: [],
    longTasks: [],
    checkpoints: {},
    renderer: null,
  };
  window.__BENCH__ = state;

  function triCount(mode, count) {
    if (!count) return 0;
    if (mode === 4) return Math.floor(count / 3); // TRIANGLES
    if (mode === 5 || mode === 6) return Math.max(0, count - 2); // TRIANGLE_STRIP / TRIANGLE_FAN
    return 0;
  }

  function recordDraw(gl, tris) {
    if (state.renderer === null && gl && typeof gl.getExtension === 'function') {
      try {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        state.renderer = dbg
          ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL))
          : String(gl.getParameter(gl.RENDERER));
      } catch {
        state.renderer = 'unknown';
      }
    }
    if (state.firstWebglDrawPerf === null && state.afterHoursEnteredPerf !== null) {
      state.firstWebglDrawPerf = performance.now();
    }
    state.frame.drawCalls += 1;
    state.frame.triangles += tris;
    state.totals.drawCalls += 1;
    state.totals.triangles += tris;
  }

  function wrapProto(Ctor) {
    if (!Ctor || !Ctor.prototype || Ctor.prototype.__benchWrapped) return;
    const proto = Ctor.prototype;
    proto.__benchWrapped = true;

    const origDrawElements = proto.drawElements;
    proto.drawElements = function (mode, count) {
      recordDraw(this, triCount(mode, count));
      return origDrawElements.apply(this, arguments);
    };

    const origDrawArrays = proto.drawArrays;
    proto.drawArrays = function (mode, first, count) {
      recordDraw(this, triCount(mode, count));
      return origDrawArrays.apply(this, arguments);
    };

    if (proto.drawElementsInstanced) {
      const origDrawElementsInst = proto.drawElementsInstanced;
      proto.drawElementsInstanced = function (mode, count, type, offset, primcount) {
        recordDraw(this, triCount(mode, count) * (primcount || 1));
        return origDrawElementsInst.apply(this, arguments);
      };
    }

    if (proto.drawArraysInstanced) {
      const origDrawArraysInst = proto.drawArraysInstanced;
      proto.drawArraysInstanced = function (mode, first, count, primcount) {
        recordDraw(this, triCount(mode, count) * (primcount || 1));
        return origDrawArraysInst.apply(this, arguments);
      };
    }

    const origBindFbo = proto.bindFramebuffer;
    proto.bindFramebuffer = function (target, fb) {
      if (fb !== state.lastFbo) {
        state.lastFbo = fb;
        state.frame.fboSwitches += 1;
        state.totals.fboSwitches += 1;
      }
      return origBindFbo.apply(this, arguments);
    };

    const origTexImage2D = proto.texImage2D;
    proto.texImage2D = function (...args) {
      state.totals.texUploads += 1;
      let w = 0;
      let h = 0;
      if (args.length >= 9 && typeof args[3] === 'number' && typeof args[4] === 'number') {
        w = args[3];
        h = args[4];
      } else if (args.length >= 6 && args[5]) {
        const src = args[5];
        w = src.naturalWidth || src.videoWidth || src.width || 0;
        h = src.naturalHeight || src.videoHeight || src.height || 0;
      }
      if (w > 0 && h > 0) {
        state.totals.texBytes += w * h * 4;
      }
      return origTexImage2D.apply(this, args);
    };
  }

  wrapProto(window.WebGLRenderingContext);
  wrapProto(window.WebGL2RenderingContext);

  try {
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        state.longTasks.push({
          t: entry.startTime,
          duration: entry.duration,
          checkpoint: state.checkpoint,
          active: state.active,
        });
      }
    });
    observer.observe({ type: 'longtask', buffered: true });
  } catch {
    // Ignore if longtask observer is unsupported.
  }

  window.__BENCH_SET_CP__ = (name, active) => {
    const now = performance.now();
    if (typeof active === 'boolean') {
      if (active && !state.active) state.activeStartedPerf = now;
      state.active = active;
    }
    if (state.checkpoints[state.checkpoint] && !state.checkpoints[state.checkpoint].endPerf) {
      state.checkpoints[state.checkpoint].endPerf = now;
    }
    state.checkpoint = name;
    state.checkpoints[name] = { startPerf: now, endPerf: null };
  };

  window.__BENCH_MARK_AFTER_HOURS__ = () => {
    state.afterHoursEnteredPerf = performance.now();
  };

  // Floating non-intrusive HUD for recorded visual comparison video.
  let hudRoot = null;
  let hudStatsEl = null;
  let hudCpEl = null;
  let hudCanvasCtx = null;
  const sparkHistory = [];
  const MAX_SPARK = 72;

  function ensureHud() {
    if (!state.showHud || hudRoot || !document.documentElement) return;
    hudRoot = document.createElement('div');
    hudRoot.id = '__bench-hud__';
    Object.assign(hudRoot.style, {
      position: 'fixed',
      top: '12px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '2147483647',
      pointerEvents: 'none',
      background: 'rgba(11, 16, 15, 0.84)',
      backdropFilter: 'blur(8px)',
      border: `1px solid ${state.accent}66`,
      borderRadius: '10px',
      padding: '8px 12px',
      color: '#ecf3ee',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      fontSize: '11px',
      lineHeight: '1.35',
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      boxShadow: '0 6px 24px rgba(0, 0, 0, 0.45)',
      minWidth: '520px',
    });

    const left = document.createElement('div');
    left.style.flex = '1';

    const topRow = document.createElement('div');
    Object.assign(topRow.style, { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' });

    const badge = document.createElement('span');
    badge.textContent = state.label;
    Object.assign(badge.style, {
      background: state.accent,
      color: '#09110e',
      fontWeight: '700',
      padding: '1px 6px',
      borderRadius: '4px',
      fontSize: '10px',
      letterSpacing: '0.06em',
    });

    hudCpEl = document.createElement('span');
    hudCpEl.textContent = state.checkpoint;
    hudCpEl.style.color = '#d3e4da';

    topRow.appendChild(badge);
    topRow.appendChild(hudCpEl);

    hudStatsEl = document.createElement('div');
    hudStatsEl.style.color = '#f5faf6';
    hudStatsEl.textContent = 'FPS -- | 1% Low -- | Draws -- | Tris --';

    left.appendChild(topRow);
    left.appendChild(hudStatsEl);

    const canvas = document.createElement('canvas');
    canvas.width = MAX_SPARK * 2;
    canvas.height = 28;
    Object.assign(canvas.style, {
      width: `${MAX_SPARK * 2}px`,
      height: '28px',
      background: 'rgba(0, 0, 0, 0.35)',
      borderRadius: '4px',
      flexShrink: '0',
    });
    hudCanvasCtx = canvas.getContext('2d');

    hudRoot.appendChild(left);
    hudRoot.appendChild(canvas);
    document.documentElement.appendChild(hudRoot);
  }

  let lastFramePerf = null;
  let lastHudPaintPerf = 0;
  let lastTimelinePush = 0;
  let rollingFps = 0;
  let rollingLowFps = 0;
  let lastDraws = 0;
  let lastTris = 0;
  const recentDts = [];

  function tick(now) {
    ensureHud();
    if (lastFramePerf !== null) {
      const dt = now - lastFramePerf;
      const clampedDt = Math.min(dt, 500);
      const fd = state.frame.drawCalls;
      const ft = state.frame.triangles;
      const ff = state.frame.fboSwitches;
      state.frame.drawCalls = 0;
      state.frame.triangles = 0;
      state.frame.fboSwitches = 0;
      if (fd > 0) state.totals.renderedFrames += 1;
      if (fd > 0) {
        lastDraws = fd;
        lastTris = ft;
      }

      if (state.active) {
        state.samples.push({
          t: now - (state.activeStartedPerf || now),
          dt: clampedDt,
          drawCalls: fd,
          triangles: ft,
          fboSwitches: ff,
          checkpoint: state.checkpoint,
        });
      }

      recentDts.push(clampedDt);
      if (recentDts.length > 90) recentDts.shift();

      sparkHistory.push(clampedDt);
      if (sparkHistory.length > MAX_SPARK) sparkHistory.shift();

      const shouldSample = now - lastTimelinePush >= 85 || clampedDt > 45;
      if (shouldSample || (now - lastHudPaintPerf >= 120 && hudStatsEl && hudCpEl)) {
        const avgDt = recentDts.reduce((a, b) => a + b, 0) / Math.max(1, recentDts.length);
        const sorted = [...recentDts].sort((a, b) => a - b);
        const p99Dt = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] || avgDt;
        rollingFps = Math.round(1000 / Math.max(1, avgDt));
        rollingLowFps = Math.round(1000 / Math.max(1, p99Dt));
        const texMb = Number((state.totals.texBytes / (1024 * 1024)).toFixed(1));
        const heapMb = performance.memory
          ? Number((performance.memory.usedJSHeapSize / (1024 * 1024)).toFixed(1))
          : null;

        if (shouldSample) {
          lastTimelinePush = now;
          state.timeline.push({
            epochMs: Date.now(),
            dt: Number(clampedDt.toFixed(1)),
            fps: rollingFps,
            low1Fps: rollingLowFps,
            draws: lastDraws,
            tris: lastTris,
            totalTris: state.totals.triangles,
            texMb,
            heapMb,
            cp: state.checkpoint,
          });
        }

        if (state.showHud && now - lastHudPaintPerf >= 120 && hudStatsEl && hudCpEl) {
          lastHudPaintPerf = now;
          const elapsedSec = state.active && state.activeStartedPerf
            ? ((now - state.activeStartedPerf) / 1000).toFixed(1)
            : '0.0';
          hudCpEl.textContent = `${state.checkpoint} · ${elapsedSec}s`;
          hudStatsEl.textContent =
            `FPS ${rollingFps} | 1% Low ${rollingLowFps} | ${avgDt.toFixed(1)}ms | Draws ${lastDraws} | Tris ${lastTris.toLocaleString()} | Total ${state.totals.triangles.toLocaleString()} | Tex ${texMb.toFixed(1)}MB | Heap ${heapMb ?? '--'}MB`;

          if (hudCanvasCtx) {
            hudCanvasCtx.clearRect(0, 0, MAX_SPARK * 2, 28);
            for (let i = 0; i < sparkHistory.length; i++) {
              const ms = sparkHistory[i];
              const h = Math.max(2, Math.min(28, (ms / 50) * 28));
              hudCanvasCtx.fillStyle = ms <= 18 ? '#34d399' : ms <= 34 ? '#fbbf24' : '#f87171';
              hudCanvasCtx.fillRect(i * 2, 28 - h, 1.5, h);
            }
          }
        }
      }
    }
    lastFramePerf = now;
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
