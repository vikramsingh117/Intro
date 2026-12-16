import { useEffect, useState } from 'react';
import Head from 'next/head';

const MOTION_FPS = 7.5;
const IDLE_FPS = 1.8;
const SLEEP_FPS = 2.2;

const MOTIONS = [
  {
    id: 'sleep-loop',
    title: 'Sleeping (Loop 0–3)',
    dir: 'sleep',
    frames: [0, 1, 2, 3],
    fps: SLEEP_FPS,
    note: 'Default sleeping loop',
  },
  {
    id: 'sleep-stir',
    title: 'Sleep Stir (4, 6, 7)',
    dir: 'sleep',
    frames: [4, 6, 7],
    fps: MOTION_FPS,
    note: 'Plays on click before waking',
  },
  {
    id: 'wake',
    title: 'Waking Up & Stretching',
    dir: 'wake',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Runs after sleep stir',
  },
  {
    id: 'idle',
    title: 'Idle · Looking Around',
    dir: 'idle',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: IDLE_FPS,
    note: 'Slow idle variant A',
  },
  {
    id: 'idleLookBack',
    title: 'Idle · Looking Back',
    dir: 'idleLookBack',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: IDLE_FPS,
    note: 'Slow idle variant B',
  },
  {
    id: 'lick',
    title: 'Licking Itself',
    dir: 'lick',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Plays when petted',
  },
  {
    id: 'walk',
    title: 'Walking',
    dir: 'walk',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Desk roaming',
  },
  {
    id: 'jumpUp',
    title: 'Jumping Up (Side)',
    dir: 'jumpUp',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Side jump up',
  },
  {
    id: 'jumpDown',
    title: 'Jumping Down (Side)',
    dir: 'jumpDown',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Side jump down',
  },
  {
    id: 'jumpUpBack',
    title: 'Jumping Up (Back)',
    dir: 'jumpUpBack',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Redone vertical jump up',
  },
  {
    id: 'jumpDownFront',
    title: 'Jumping Down (Front)',
    dir: 'jumpDownFront',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Redone vertical jump down',
  },
  {
    id: 'walkLeft',
    title: 'Walking Right (Sheet 3)',
    dir: 'walkLeft',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Directional walk (facing right)',
  },
  {
    id: 'walkDown',
    title: 'Walking Down',
    dir: 'walkDown',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Toward camera',
  },
  {
    id: 'walkDownLeft',
    title: 'Walking Down-Left',
    dir: 'walkDownLeft',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Diagonal front-left',
  },
  {
    id: 'walkDownRight',
    title: 'Facing Bottom-Right',
    dir: 'walkDownRight',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Diagonal front-right',
  },
  {
    id: 'walkUpLeft',
    title: 'Facing Top-Left',
    dir: 'walkUpLeft',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Diagonal back-left',
  },
  {
    id: 'walkUpRight',
    title: 'Facing Top-Right',
    dir: 'walkUpRight',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Diagonal back-right',
  },
  {
    id: 'walkUp',
    title: 'Walking Up',
    dir: 'walkUp',
    frames: [0, 1, 2, 3, 4, 5, 6],
    fps: MOTION_FPS,
    note: 'Away from camera',
  },
  {
    id: 'facingBack',
    title: 'Facing Back (Idle)',
    dir: 'facingBack',
    frames: [0, 1, 2, 3, 4, 5, 6],
    fps: IDLE_FPS,
    note: 'Sitting facing away',
  },
  {
    id: 'punchLeft',
    title: 'Punching Left',
    dir: 'punchLeft',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Swatting / playing',
  },
  {
    id: 'meowPaw',
    title: 'Meowing With Paw',
    dir: 'meowPaw',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Expressive meow',
  },
  {
    id: 'runRight',
    title: 'Running To Right',
    dir: 'runRight',
    frames: [0, 1, 2, 3, 4, 5, 6, 7],
    fps: MOTION_FPS,
    note: 'Fast dash',
  },
  {
    id: 'longJumpRight',
    title: 'Long Jumping Right',
    dir: 'longJumpRight',
    frames: [0, 1, 2, 3, 4, 5, 6],
    fps: MOTION_FPS,
    note: 'Horizontal leap',
  },
];

const BG_MODES = {
  desk: { label: 'Desk Wood', bg: '#5c3c24', checker: false },
  dark: { label: 'Dark Night', bg: '#15171c', checker: false },
  light: { label: 'Light Grid', bg: '#eef0f4', checker: true },
};

function MotionCard({ motion, playing, speedMul, flipX, bgMode }) {
  const [idx, setIdx] = useState(0);
  const [localPaused, setLocalPaused] = useState(false);

  useEffect(() => {
    if (!playing || localPaused) return undefined;
    const ms = Math.max(40, Math.round(1000 / (motion.fps * speedMul)));
    const id = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % motion.frames.length);
    }, ms);
    return () => window.clearInterval(id);
  }, [localPaused, motion.fps, motion.frames.length, playing, speedMul]);

  const currentFrame = motion.frames[idx % motion.frames.length];
  const bg = BG_MODES[bgMode];

  return (
    <div
      style={{
        background: '#1b1d24',
        border: '1px solid rgba(255,255,255,0.1)',
        borderRadius: 12,
        padding: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: '#f3f4f6' }}>{motion.title}</div>
          <div style={{ fontSize: 12, color: '#9ca3af' }}>
            {motion.note} · {(motion.fps * speedMul).toFixed(1)} fps
          </div>
        </div>
        <div style={{ fontSize: 12, fontFamily: 'monospace', color: '#e8c595' }}>
          #{currentFrame}
        </div>
      </div>

      <div
        style={{
          height: 170,
          borderRadius: 8,
          backgroundColor: bg.bg,
          backgroundImage: bg.checker
            ? 'linear-gradient(45deg, #dfe3ea 25%, transparent 25%), linear-gradient(-45deg, #dfe3ea 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #dfe3ea 75%), linear-gradient(-45deg, transparent 75%, #dfe3ea 75%)'
            : 'none',
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <img
          src={`/images/cat/${motion.dir}/${currentFrame}.png`}
          alt={`${motion.title} frame ${currentFrame}`}
          width={192}
          height={180}
          style={{
            imageRendering: 'pixelated',
            transform: flipX ? 'scaleX(-1)' : 'none',
            objectFit: 'contain',
          }}
        />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            onClick={() => setLocalPaused((v) => !v)}
            style={btnStyle}
          >
            {localPaused || !playing ? 'Play' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={() => {
              setLocalPaused(true);
              setIdx((prev) => (prev - 1 + motion.frames.length) % motion.frames.length);
            }}
            style={btnStyle}
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => {
              setLocalPaused(true);
              setIdx((prev) => (prev + 1) % motion.frames.length);
            }}
            style={btnStyle}
          >
            ›
          </button>
        </div>

        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {motion.frames.map((f, i) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setLocalPaused(true);
                setIdx(i);
              }}
              style={{
                width: 24,
                height: 24,
                borderRadius: 5,
                border: i === idx % motion.frames.length ? '1px solid #e8c595' : '1px solid rgba(255,255,255,0.12)',
                background: i === idx % motion.frames.length ? 'rgba(232,197,149,0.2)' : 'rgba(255,255,255,0.04)',
                color: '#e5e7eb',
                fontSize: 11,
                fontFamily: 'monospace',
                cursor: 'pointer',
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const btnStyle = {
  background: 'rgba(255,255,255,0.08)',
  color: '#f3f4f6',
  border: '1px solid rgba(255,255,255,0.14)',
  borderRadius: 6,
  padding: '4px 9px',
  fontSize: 12,
  cursor: 'pointer',
};

export default function CatMotionsPage() {
  const [playing, setPlaying] = useState(true);
  const [speedMul, setSpeedMul] = useState(0.85);
  const [flipX, setFlipX] = useState(false);
  const [bgMode, setBgMode] = useState('desk');

  return (
    <>
      <Head>
        <title>Cat Motions Preview</title>
      </Head>
      <main
        style={{
          minHeight: '100vh',
          background: '#111318',
          color: '#f3f4f6',
          padding: '24px clamp(16px, 3vw, 36px)',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: 1240,
            margin: '0 auto 20px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>Cat Sprite Motions</h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#9ca3af' }}>
              Temp preview endpoint · {MOTIONS.length} motions from <code>/images/cat/</code>
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <button type="button" onClick={() => setPlaying((p) => !p)} style={btnStyle}>
              {playing ? 'Pause All' : 'Play All'}
            </button>
            <button type="button" onClick={() => setFlipX((f) => !f)} style={btnStyle}>
              {flipX ? 'Facing: Left' : 'Facing: Right'}
            </button>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#d1d5db' }}>
              Speed {speedMul.toFixed(2)}x
              <input
                type="range"
                min="0.25"
                max="2.5"
                step="0.05"
                value={speedMul}
                onChange={(e) => setSpeedMul(parseFloat(e.target.value))}
              />
            </label>
            <div style={{ display: 'flex', gap: 4 }}>
              {Object.entries(BG_MODES).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBgMode(key)}
                  style={{
                    ...btnStyle,
                    borderColor: bgMode === key ? '#e8c595' : 'rgba(255,255,255,0.14)',
                    color: bgMode === key ? '#e8c595' : '#f3f4f6',
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          style={{
            maxWidth: 1240,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 16,
          }}
        >
          {MOTIONS.map((motion) => (
            <MotionCard
              key={motion.id}
              motion={motion}
              playing={playing}
              speedMul={speedMul}
              flipX={flipX}
              bgMode={bgMode}
            />
          ))}
        </div>
      </main>
    </>
  );
}
