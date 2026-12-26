'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import styles from '../../styles/Workbench.module.css';

const History = dynamic(() => import('./History'), { ssr: false });

const CAT_SLIDES = [
  { id: 'sleep', title: 'Sleeping', dir: 'sleep', frames: [0, 1, 2, 3], fps: 1.9, note: '4-frame breathing & Zz loop' },
  { id: 'stir', title: 'Sleep Stir', dir: 'sleep', frames: [4, 6, 7], fps: 6.4, note: 'Wakes up on desk click' },
  { id: 'wake', title: 'Waking Up & Stretch', dir: 'wake', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 4.8, note: 'Slow stretch frames 5–6' },
  { id: 'idle', title: 'Idle · Looking Around', dir: 'idle', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 1.5, note: 'Used on desk & monitor' },
  { id: 'idleLookBack', title: 'Idle · Looking Back', dir: 'idleLookBack', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 1.5, note: 'Alternate calm idle' },
  { id: 'lick', title: 'Licking Itself', dir: 'lick', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 2.0, note: 'On upliance & monitor' },
  { id: 'walk', title: 'Walking', dir: 'walk', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 6.4, note: 'Crosses over keyboard' },
  { id: 'walkDownRight', title: 'Walk Down-Right', dir: 'walkDownRight', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 6.4, note: 'Stays in front of monitor' },
  { id: 'walkUp', title: 'Walking Up', dir: 'walkUp', frames: [0, 1, 2, 3, 4, 5, 6], fps: 6.4, note: 'Heads toward window' },
  { id: 'jumpUpBack', title: 'Jumping Up (Back)', dir: 'jumpUpBack', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 6.4, note: 'Leaps onto window sill' },
  { id: 'facingBack', title: 'Facing Back (Idle)', dir: 'facingBack', frames: [0, 1, 2, 3, 4, 5, 6], fps: 1.5, note: 'Looks out at city night' },
  { id: 'jumpDownFront', title: 'Jumping Down', dir: 'jumpDownFront', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 6.4, note: 'Returns to desk' },
  { id: 'runRight', title: 'Running Right', dir: 'runRight', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 6.4, note: 'Ramped sprint across desk' },
  { id: 'longJumpRight', title: 'Long Jump', dir: 'longJumpRight', frames: [0, 1, 2, 3, 4, 5, 6], fps: 6.4, note: 'Leaps onto upliance & monitor' },
  { id: 'punchLeft', title: 'Punching Left', dir: 'punchLeft', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 6.4, note: 'Swats mascot on frame 4' },
  { id: 'meowPaw', title: 'Meowing With Paw', dir: 'meowPaw', frames: [0, 1, 2, 3, 4, 5, 6, 7], fps: 3.2, note: 'Plays on top of notebook' },
];

function CatSpriteCarousel() {
  const [slideIdx, setSlideIdx] = useState(0);
  const [frameIdx, setFrameIdx] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const [hovered, setHovered] = useState(false);

  const slide = CAT_SLIDES[slideIdx];

  useEffect(() => {
    setFrameIdx(0);
    const ms = Math.max(75, Math.round(1000 / slide.fps));
    const id = window.setInterval(() => {
      setFrameIdx((f) => (f + 1) % slide.frames.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [slide]);

  useEffect(() => {
    if (!autoScroll || hovered) return undefined;
    const id = window.setInterval(() => {
      setSlideIdx((i) => (i + 1) % CAT_SLIDES.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [autoScroll, hovered]);

  const currentFrame = slide.frames[frameIdx % slide.frames.length];

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 10,
        background: '#11161f',
        padding: 14,
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <strong style={{ fontSize: 15, color: '#f2ead6' }}>{slide.title}</strong>
          <div style={{ fontSize: 12, color: '#9ca8b8', marginTop: 2 }}>
            {slide.note} · {slide.frames.length} frames · {slide.fps.toFixed(1)} fps
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            type="button"
            onClick={() => setAutoScroll((v) => !v)}
            style={carouselBtnStyle}
          >
            {autoScroll ? 'Auto: On' : 'Auto: Off'}
          </button>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i - 1 + CAT_SLIDES.length) % CAT_SLIDES.length)}
            style={carouselBtnStyle}
            aria-label="Previous cat animation"
          >
            ‹
          </button>
          <span style={{ fontSize: 12, fontFamily: 'monospace', color: '#80b9ab', minWidth: 44, textAlign: 'center' }}>
            {slideIdx + 1}/{CAT_SLIDES.length}
          </span>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => (i + 1) % CAT_SLIDES.length)}
            style={carouselBtnStyle}
            aria-label="Next cat animation"
          >
            ›
          </button>
        </div>
      </div>

      <div
        style={{
          height: 180,
          borderRadius: 8,
          background: 'radial-gradient(circle at 50% 65%, #2d2219 0%, #161820 75%)',
          border: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`/images/cat/${slide.dir}/${currentFrame}.png`}
          alt={slide.title}
          width={168}
          height={158}
          style={{ imageRendering: 'pixelated', objectFit: 'contain' }}
        />
        <span
          style={{
            position: 'absolute',
            bottom: 8,
            right: 10,
            fontSize: 11,
            fontFamily: 'monospace',
            color: '#e8c595',
            background: 'rgba(0,0,0,0.45)',
            padding: '2px 6px',
            borderRadius: 4,
          }}
        >
          frame #{currentFrame}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 4,
        }}
      >
        {CAT_SLIDES.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSlideIdx(idx)}
            style={{
              flex: '0 0 auto',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 9px',
              borderRadius: 6,
              border: idx === slideIdx ? '1px solid #80b9ab' : '1px solid rgba(255,255,255,0.1)',
              background: idx === slideIdx ? 'rgba(128,185,171,0.16)' : 'rgba(255,255,255,0.03)',
              color: idx === slideIdx ? '#f2ead6' : '#aeb8c4',
              fontSize: 11,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/images/cat/${item.dir}/${item.frames[0]}.png`}
              alt=""
              width={22}
              height={20}
              style={{ imageRendering: 'pixelated' }}
            />
            {item.title}
          </button>
        ))}
      </div>
    </div>
  );
}

const carouselBtnStyle = {
  background: 'rgba(255,255,255,0.07)',
  color: '#f2ead6',
  border: '1px solid rgba(255,255,255,0.14)',
  borderRadius: 6,
  padding: '4px 9px',
  fontSize: 12,
  cursor: 'pointer',
};

export default function BehindTheScenes({ active = true, reduced = false }) {
  return (
    <div className={styles.appPanel}>
      <p className={styles.eyebrow}>BEHIND THE SCENES / LIVE LABS</p>
      <h2>Build Log, Interactive Props &amp; Scene Tuning</h2>
      <p className={styles.lead}>
        Review the room performance build log up top, or explore the live 3D procedural cars, the pixel cat’s sprite animations, and the outside city lighting studio below.
      </p>

      <div style={{ display: 'grid', gap: 18, marginTop: 14 }}>
        <article
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            padding: 14,
            background: 'rgba(15, 20, 29, 0.72)',
          }}
        >
          <small style={{ color: '#80b9ab', letterSpacing: 1, display: 'block', marginBottom: 10 }}>01 · PERFORMANCE BUILD LOG</small>
          <History active={active} reduced={reduced} />
        </article>

        <article
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            padding: 14,
            background: 'rgba(15, 20, 29, 0.72)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
            <div>
              <small style={{ color: '#80b9ab', letterSpacing: 1 }}>02 · PROCEDURAL 3D TRAFFIC (/CARS)</small>
              <h3 style={{ margin: '2px 0 4px' }}>Bridge Vehicles &amp; Lighting Showcase</h3>
            </div>
            <a
              href="/cars"
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12, color: '#80b9ab', textDecoration: 'underline' }}
            >
              Open fullscreen ↗
            </a>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 13, color: '#b7c3d1' }}>
            Drag to orbit and inspect all 6 procedural vehicle classes (sedans, SUVs, box trucks, coupes, hatchbacks, buses) with headlights and taillights right here:
          </p>
          <iframe
            src="/cars"
            title="Procedural 3D Vehicle Studio"
            loading="lazy"
            style={{
              width: '100%',
              height: 360,
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 10,
              background: '#0b0e14',
              display: 'block',
            }}
          />
        </article>

        <article
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            padding: 14,
            background: 'rgba(15, 20, 29, 0.72)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
            <div>
              <small style={{ color: '#80b9ab', letterSpacing: 1 }}>03 · PIXEL CAT SPRITES (/CAT)</small>
              <h3 style={{ margin: '2px 0 4px' }}>Desk &amp; Monitor Cat Animation Carousel</h3>
            </div>
            <a
              href="/cat"
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12, color: '#80b9ab', textDecoration: 'underline' }}
            >
              Open full grid ↗
            </a>
          </div>
          <CatSpriteCarousel />
        </article>

        <article
          style={{
            border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 12,
            padding: 14,
            background: 'rgba(15, 20, 29, 0.72)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
            <div>
              <small style={{ color: '#80b9ab', letterSpacing: 1 }}>04 · FREE CAMERA &amp; LIGHTING (/CITY)</small>
              <h3 style={{ margin: '2px 0 4px' }}>Outside City, Bloom &amp; Bridge Tuner</h3>
            </div>
            <a
              href="/city"
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 12, color: '#80b9ab', textDecoration: 'underline' }}
            >
              Launch /city studio ↗
            </a>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/bts-city-studio.jpg"
            alt="City workspace with free camera and lighting sliders"
            style={{
              width: '100%',
              borderRadius: 8,
              border: '1px solid rgba(255,255,255,0.12)',
              display: 'block',
              marginBottom: 10,
            }}
          />
          <p style={{ margin: 0, fontSize: 13, color: '#b7c3d1' }}>
            Free OrbitControls camera overlooking the exterior skyline, moon, trains, and bridge with live sliders for Camera X/Y/Z, FOV, Bloom, Exposure, Fog, Illumination, and Streetlights.
          </p>
        </article>
      </div>
    </div>
  );
}
