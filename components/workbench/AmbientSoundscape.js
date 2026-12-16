// Spatial Web Audio ambient soundscape for Train 1, Train 2, and City.
// Downloads audio only after cityReady (end of window download phase).
// Plays muffled through the window in the 3D scene, ramps up smoothly when clicking/zooming into the window,
// and keeps train cuts strictly bounded and synced when returning to the window.
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';

const AUDIO_URLS = {
  city: '/audio/ambient/city.wav',
  metroReal: '/audio/ambient/metro-real.mp3',
};

const TRAIN_CONFIG = {
  leave: { offset: 44.5, loopEnd: 66.0, start: 8, end: 30, fadeIn: 0.35, fadeOut: 0.45, vol: 1.0, rate: 1.1 },
  arrive: { offset: 0.0, loopEnd: 20.0, start: 72, end: 93, fadeIn: 0.35, fadeOut: 0.2, vol: 0.65, rate: 1.15 },
  steam: { triggerPct: 93, duration: 0.9, vol: 0.21 },
};

const AMBIENT_DEFAULTS = {
  volumes: { metro1: 0.4, metro2: 0.45, city: 0 },
  gazeFocus: 1.2,
  zoomPower: 1.0,
  distanceRolloff: 1.1,
  dominance: 0.25,
  insideLevel: 0.34,
  insideFilterHz: 420,
  outsideFilterHz: 18000,
};

const bufferCache = new Map();
let sharedCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) sharedCtx = new Ctor();
  return sharedCtx;
}

async function loadBuffer(ctx, url) {
  if (bufferCache.has(url)) return bufferCache.get(url);
  const res = await fetch(url);
  const arr = await res.arrayBuffer();
  const decoded = await ctx.decodeAudioData(arr);
  bufferCache.set(url, decoded);
  return decoded;
}

function createNoiseBuffer(ctx) {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = 9001;
  for (let i = 0; i < len; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 4294967296) * 2 - 1;
  }
  return buf;
}

function inRangePct(pct, start, end) {
  if (start <= end) return pct >= start && pct <= end;
  return pct >= start || pct <= end;
}

function rangeProgress(pct, start, end) {
  const span = start <= end ? end - start : 100 - start + end;
  if (span <= 0.001) return 1;
  const pos = pct >= start ? pct - start : 100 - start + pct;
  return Math.max(0, Math.min(1, pos / span));
}

const _camDir = new Vector3();
const _camRight = new Vector3();
const _toSource = new Vector3();
const _cityPos = new Vector3();
const _metroPos = [new Vector3(), new Vector3()];

export default function AmbientSoundscape({
  ready = false,
  enabled = true,
  outside = false,
  citySettings,
  trainTelemetryRef,
  volumes,
  trainConfigs,
  metersRef,
}) {
  const { camera } = useThree();
  const nodesRef = useRef(null);
  const accumRef = useRef(0);
  const wasOutsideRef = useRef(outside);

  useEffect(() => {
    if (!ready || !enabled) {
      if (nodesRef.current) {
        const { ctx, master } = nodesRef.current;
        master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      }
      return;
    }

    let cancelled = false;
    const ctx = getAudioContext();
    if (!ctx) return;

    const unlock = () => {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    };
    const onVisibility = () => {
      if (!nodesRef.current) return;
      const { ctx: c, master, channels } = nodesRef.current;
      const now = c.currentTime;
      if (document.hidden) {
        master.gain.setTargetAtTime(0, now, 0.06);
        ['metro1', 'metro2'].forEach((k) => {
          const ch = channels[k];
          if (!ch) return;
          if (ch.leaveActive) {
            ch.leaveActive = false;
            try { ch.leaveSrc?.stop(); } catch {}
            try { ch.leaveSrc?.disconnect(); } catch {}
            try { ch.leaveGain?.disconnect(); } catch {}
            ch.leaveSrc = null;
            ch.leaveGain = null;
          }
          if (ch.arriveActive) {
            ch.arriveActive = false;
            try { ch.arriveSrc?.stop(); } catch {}
            try { ch.arriveSrc?.disconnect(); } catch {}
            try { ch.arriveGain?.disconnect(); } catch {}
            ch.arriveSrc = null;
            ch.arriveGain = null;
          }
        });
      } else {
        master.gain.setTargetAtTime(1, now, 0.12);
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    if (nodesRef.current) {
      nodesRef.current.master.gain.setTargetAtTime(document.hidden ? 0 : 1, ctx.currentTime, 0.12);
      unlock();
      return () => {
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
        document.removeEventListener('visibilitychange', onVisibility);
      };
    }

    (async () => {
      try {
        const cityEnabled = AMBIENT_DEFAULTS.volumes.city > 0;
        const [metroBuf, cityBuf] = await Promise.all([
          loadBuffer(ctx, AUDIO_URLS.metroReal),
          cityEnabled ? loadBuffer(ctx, AUDIO_URLS.city) : Promise.resolve(null),
        ]);
        if (cancelled) return;

        // Window muffling low-pass filter -> master -> destination
        const roomFilter = ctx.createBiquadFilter();
        roomFilter.type = 'lowpass';
        roomFilter.frequency.value = outside ? AMBIENT_DEFAULTS.outsideFilterHz : AMBIENT_DEFAULTS.insideFilterHz;
        roomFilter.Q.value = 0.65;

        const master = ctx.createGain();
        master.gain.value = enabled ? 1 : 0;
        roomFilter.connect(master);
        master.connect(ctx.destination);

        const noiseBuf = createNoiseBuffer(ctx);

        const makeLoopChannel = (buffer, offset = 0) => {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          const panner = ctx.createStereoPanner();
          const gain = ctx.createGain();
          gain.gain.value = 0;
          source.connect(panner);
          panner.connect(gain);
          gain.connect(roomFilter);
          source.start(0, offset % buffer.duration);
          return { source, panner, gain };
        };

        const makeTrainChannel = (buffer) => {
          const panner = ctx.createStereoPanner();
          const gain = ctx.createGain();
          gain.gain.value = 0;
          panner.connect(gain);
          gain.connect(roomFilter);

          const steamSrc = ctx.createBufferSource();
          steamSrc.buffer = noiseBuf;
          steamSrc.loop = true;
          const steamFilter = ctx.createBiquadFilter();
          steamFilter.type = 'bandpass';
          steamFilter.frequency.value = 1250;
          steamFilter.Q.value = 1.3;
          const steamGain = ctx.createGain();
          steamGain.gain.value = 0;
          steamSrc.connect(steamFilter);
          steamFilter.connect(steamGain);
          steamGain.connect(panner);
          steamSrc.start();

          return {
            buffer,
            panner,
            gain,
            steamSrc,
            steamFilter,
            steamGain,
            leaveActive: false,
            leaveSrc: null,
            leaveGain: null,
            arriveActive: false,
            arriveSrc: null,
            arriveGain: null,
            steamFired: false,
            closeEndSign: null,
            posEndDist: Infinity,
            negEndDist: Infinity,
          };
        };

        nodesRef.current = {
          ctx,
          roomFilter,
          master,
          channels: {
            metro1: makeTrainChannel(metroBuf),
            metro2: makeTrainChannel(metroBuf),
            city: cityBuf ? makeLoopChannel(cityBuf, 0) : null,
          },
        };
        unlock();
      } catch {
        // Ignore audio decode/network errors gracefully.
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [ready, enabled, outside]);

  useEffect(() => {
    return () => {
      if (!nodesRef.current) return;
      const { channels, roomFilter, master } = nodesRef.current;
      Object.values(channels).forEach((ch) => {
        if (!ch) return;
        if (ch.source) {
          try { ch.source.stop(); } catch {}
          ch.source.disconnect();
        }
        [ch.leaveSrc, ch.arriveSrc].forEach((s) => {
          if (s) {
            try { s.stop(); } catch {}
            s.disconnect();
          }
        });
        ch.leaveGain?.disconnect();
        ch.arriveGain?.disconnect();
        if (ch.steamSrc) {
          try { ch.steamSrc.stop(); } catch {}
          ch.steamSrc.disconnect();
          ch.steamFilter?.disconnect();
          ch.steamGain?.disconnect();
        }
        ch.panner.disconnect();
        ch.gain.disconnect();
      });
      roomFilter.disconnect();
      master.disconnect();
      nodesRef.current = null;
    };
  }, []);

  useFrame((_, delta) => {
    if (!ready || !enabled || !nodesRef.current) return;
    accumRef.current += delta;
    if (accumRef.current < 0.05) return;
    accumRef.current = 0;

    const { ctx, roomFilter, channels } = nodesRef.current;
    if (ctx.state === 'suspended') return;

    const now = ctx.currentTime;

    const stopCut = (src, gainNode) => {
      if (gainNode) gainNode.gain.setTargetAtTime(0, now, 0.08);
      if (src || gainNode) {
        setTimeout(() => {
          try { src?.stop(); } catch {}
          try { src?.disconnect(); } catch {}
          try { gainNode?.disconnect(); } catch {}
        }, 350);
      }
    };

    // For now, mute ambient city/trains when inside the 3D scene and only play when outside in the window
    const justEnteredWindow = outside && !wasOutsideRef.current;
    const justLeftWindow = !outside && wasOutsideRef.current;
    wasOutsideRef.current = outside;

    if (!outside) {
      roomFilter.frequency.setTargetAtTime(AMBIENT_DEFAULTS.insideFilterHz, now, 0.2);
      ['metro1', 'metro2', 'city'].forEach((k) => {
        const ch = channels[k];
        if (!ch) return;
        ch.gain.gain.setTargetAtTime(0, now, 0.12);
        if (justLeftWindow && (k === 'metro1' || k === 'metro2')) {
          if (ch.leaveActive) { stopCut(ch.leaveSrc, ch.leaveGain); ch.leaveActive = false; ch.leaveSrc = null; ch.leaveGain = null; }
          if (ch.arriveActive) { stopCut(ch.arriveSrc, ch.arriveGain); ch.arriveActive = false; ch.arriveSrc = null; ch.arriveGain = null; }
          ch.steamFired = false;
        }
      });
      return;
    }

    roomFilter.frequency.setTargetAtTime(AMBIENT_DEFAULTS.outsideFilterHz, now, 0.36);

    camera.getWorldDirection(_camDir);
    _camRight.crossVectors(_camDir, camera.up).normalize();
    _cityPos.set(citySettings.x, citySettings.y + 1.5, citySettings.z);

    const tracks = citySettings.tracks || [];
    const telemetry = trainTelemetryRef?.current || [];
    for (let i = 0; i < 2; i++) {
      const slot = telemetry[i];
      if (slot?.worldPos && slot.worldPos.z > -22) {
        _metroPos[i].copy(slot.worldPos);
      } else if (tracks[i]) {
        const s = citySettings.scale || 0.85;
        _metroPos[i].set(
          citySettings.x + tracks[i].x * s,
          citySettings.y + tracks[i].y * s,
          citySettings.z + tracks[i].z * s,
        );
      } else {
        _metroPos[i].copy(_cityPos);
      }
    }

    const positions = {
      metro1: _metroPos[0],
      metro2: _metroPos[1],
      city: _cityPos,
    };

    const fov = camera.fov || 45;
    const zoomBoost = Math.pow(Math.max(1, 45 / Math.max(10, fov)), AMBIENT_DEFAULTS.zoomPower);
    const roomAtten = outside ? 1 : (volumes?.insideLevel ?? AMBIENT_DEFAULTS.insideLevel);

    const scores = {};
    let maxScore = 0.0001;
    for (const key of ['metro1', 'metro2', 'city']) {
      _toSource.subVectors(positions[key], camera.position);
      const dist = Math.max(0.5, _toSource.length());
      _toSource.divideScalar(dist);
      const dot = _camDir.dot(_toSource);
      const gazeWeight = Math.pow(Math.max(0, (dot + 1) * 0.5), AMBIENT_DEFAULTS.gazeFocus);
      const distWeight = (1 / (1 + Math.pow(dist / 14, AMBIENT_DEFAULTS.distanceRolloff))) * zoomBoost;
      const score = gazeWeight * distWeight;
      scores[key] = { score, pan: Math.max(-0.9, Math.min(0.9, _camRight.dot(_toSource))) };
      if (score > maxScore) maxScore = score;
    }

    const twoPi = Math.PI * 2;

    for (let i = 0; i < 2; i++) {
      const key = i === 0 ? 'metro1' : 'metro2';
      const ch = channels[key];
      const { score, pan } = scores[key];
      const dominanceMul = Math.pow(score / maxScore, AMBIENT_DEFAULTS.dominance);
      const baseVol = volumes?.[key] ?? AMBIENT_DEFAULTS.volumes[key];
      const spatialGain = Math.min(2.0, baseVol * Math.min(1.8, score * 2.2) * dominanceMul * roomAtten);

      if (justEnteredWindow) {
        if (ch.leaveActive) {
          stopCut(ch.leaveSrc, ch.leaveGain);
          ch.leaveActive = false;
          ch.leaveSrc = null;
          ch.leaveGain = null;
        }
        if (ch.arriveActive) {
          stopCut(ch.arriveSrc, ch.arriveGain);
          ch.arriveActive = false;
          ch.arriveSrc = null;
          ch.arriveGain = null;
        }
        ch.steamFired = false;
      }

      const slot = telemetry[i];
      if (slot?.phase === undefined) continue;
      const rawPhase = slot.phase;

      // Both Train 1 (dPos=9.4 vs dNeg=27.0) and Train 2 (dPos=5.8 vs dNeg=25.7) have closeSign = +1 (anchor = PI/2)
      const anchor = Math.PI * 0.5;
      const relPhase = (((rawPhase - anchor) % twoPi) + twoPi) % twoPi;
      const pathPct = (relPhase / twoPi) * 100;

      const cfg = trainConfigs?.[key] || TRAIN_CONFIG;

      // 1. Starting / Leaving cut (loops within its cut window so it never ends early)
      const lv = cfg.leave || TRAIN_CONFIG.leave;
      const leaveOn = inRangePct(pathPct, lv.start, lv.end);
      if (leaveOn && !ch.leaveActive) {
        ch.leaveActive = true;
        const src = ctx.createBufferSource();
        src.buffer = ch.buffer;
        src.loop = true;
        src.loopStart = TRAIN_CONFIG.leave.offset;
        src.loopEnd = Math.min(TRAIN_CONFIG.leave.loopEnd, ch.buffer.duration);
        src.playbackRate.value = lv.rate;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(g);
        g.connect(ch.panner);
        src.start(now, TRAIN_CONFIG.leave.offset);
        ch.leaveSrc = src;
        ch.leaveGain = g;
      } else if (!leaveOn && ch.leaveActive) {
        ch.leaveActive = false;
        stopCut(ch.leaveSrc, ch.leaveGain);
        ch.leaveSrc = null;
        ch.leaveGain = null;
      }
      if (ch.leaveActive && ch.leaveGain) {
        const p = rangeProgress(pathPct, lv.start, lv.end);
        const fIn = lv.fadeIn > 0 ? Math.min(1, p / Math.max(0.01, lv.fadeIn)) : 1;
        const fOut = lv.fadeOut > 0 ? Math.min(1, (1 - p) / Math.max(0.01, lv.fadeOut)) : 1;
        ch.leaveGain.gain.setTargetAtTime(lv.vol * fIn * fOut, now, 0.05);
      }

      // 2. Arriving cut (loops within its cut window so it never ends early)
      const ar = cfg.arrive || TRAIN_CONFIG.arrive;
      const arriveOn = inRangePct(pathPct, ar.start, ar.end);
      if (arriveOn && !ch.arriveActive) {
        ch.arriveActive = true;
        const src = ctx.createBufferSource();
        src.buffer = ch.buffer;
        src.loop = true;
        src.loopStart = TRAIN_CONFIG.arrive.offset;
        src.loopEnd = Math.min(TRAIN_CONFIG.arrive.loopEnd, ch.buffer.duration);
        src.playbackRate.value = ar.rate;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(g);
        g.connect(ch.panner);
        src.start(now, TRAIN_CONFIG.arrive.offset);
        ch.arriveSrc = src;
        ch.arriveGain = g;
      } else if (!arriveOn && ch.arriveActive) {
        ch.arriveActive = false;
        stopCut(ch.arriveSrc, ch.arriveGain);
        ch.arriveSrc = null;
        ch.arriveGain = null;
      }
      if (ch.arriveActive && ch.arriveGain) {
        const p = rangeProgress(pathPct, ar.start, ar.end);
        const fIn = ar.fadeIn > 0 ? Math.min(1, p / Math.max(0.01, ar.fadeIn)) : 1;
        const fOut = ar.fadeOut > 0 ? Math.min(1, (1 - p) / Math.max(0.01, ar.fadeOut)) : 1;
        ch.arriveGain.gain.setTargetAtTime(ar.vol * fIn * fOut, now, 0.05);
      }

      // 3. Steam release
      const st = cfg.steam || TRAIN_CONFIG.steam;
      const steamWindow = inRangePct(pathPct, st.triggerPct, (st.triggerPct + 3) % 100);
      if (steamWindow && !ch.steamFired) {
        ch.steamFired = true;
        ch.steamGain.gain.cancelScheduledValues(now);
        ch.steamGain.gain.setValueAtTime(0.001, now);
        ch.steamGain.gain.linearRampToValueAtTime(st.vol, now + 0.05);
        ch.steamGain.gain.exponentialRampToValueAtTime(0.0005, now + (st.duration ?? TRAIN_CONFIG.steam.duration));
      } else if (!steamWindow && ch.steamFired) {
        ch.steamFired = false;
      }

      ch.gain.gain.setTargetAtTime(spatialGain, now, outside ? 0.32 : 0.14);
      ch.panner.pan.setTargetAtTime(pan, now, 0.08);
      if (metersRef?.current) {
        metersRef.current[`${key}Pct`] = pathPct;
        metersRef.current[`${key}Stage`] = ch.leaveActive ? 'starting/leaving' : ch.arriveActive ? 'arriving' : 'quiet';
      }
    }

    // City bed
    if (channels.city) {
      const { score, pan } = scores.city;
      const dominanceMul = Math.pow(score / maxScore, AMBIENT_DEFAULTS.dominance);
      const cityVol = volumes?.city ?? AMBIENT_DEFAULTS.volumes.city;
      const finalGain = Math.min(
        2.0,
        cityVol * Math.min(1.8, score * 2.2) * dominanceMul * roomAtten,
      );
      channels.city.gain.gain.setTargetAtTime(finalGain, now, outside ? 0.32 : 0.14);
      channels.city.panner.pan.setTargetAtTime(pan, now, 0.08);
    }
  });

  return null;
}
