// Renders the History monitor app with the side-by-side performance comparison video and top improvements.
// Video playback automatically pauses when the window is minimized or the monitor loses focus.
import { useEffect, useRef, useState } from 'react';
import styles from '../../styles/History.module.css';

const COMPARISON_VIDEO_URL = '/videos/side-by-side-comparison.webm';

const HIGHLIGHTS = [
  { label: 'Download size', value: '5.49 MB', detail: 'down from 20.85 MB · 74% smaller' },
  { label: 'Frame rate', value: '30 FPS', detail: 'up from 23.8 FPS · +26% smoother' },
  { label: 'Heavy stutters', value: '12', detail: 'down from 183 · 93% fewer' },
  { label: 'Memory used', value: '58.3 MB', detail: 'down from 91.6 MB · 36% lighter' },
];

const CHANGES = [
  {
    number: '01',
    title: 'Lighter 3D models & artwork',
    summary:
      'The desk props, city train, and hand-drawn notebook pages carried far more detail than needed. Trimming extra shapes, merging repeated parts into single pieces, and compressing images cut the initial download by 74% and gave your graphics card 80% less 3D detail to draw each frame.',
    impact: '20.85 MB → 5.49 MB download',
  },
  {
    number: '02',
    title: 'Setting up lights once instead of rebuilding the scene',
    summary:
      'Previously, lights appeared in waves as objects finished loading, forcing the graphics card to rebuild every surface three separate times—causing the long startup freeze on the left. Glass lenses and fireflies also triggered full-room redraws. Putting lights in place early and simplifying glass and shadows cut heavy stutters by 93%.',
    impact: '183 → 12 heavy stutters',
  },
  {
    number: '03',
    title: 'Skipping invisible background work',
    summary:
      'Heavy window fog, off-screen desktop apps, and hidden animations used to load or run all at once even when out of view. Simplifying the fog, pausing background animations when focused elsewhere, and loading desktop apps only when opened lowered memory use by 36% and kept movement smooth.',
    impact: '91.6 MB → 58.3 MB memory',
  },
];

export default function History({ active = true, reduced = false }) {
  const videoRef = useRef(null);
  const userPaused = useRef(false);
  const programmaticPause = useRef(false);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!active) {
      if (!video.paused) {
        programmaticPause.current = true;
        video.pause();
      }
      return;
    }
    if (!reduced && !userPaused.current) {
      video.play().catch(() => {});
    }
  }, [active, reduced]);

  return (
    <section className={styles.history} aria-label="Optimization history and comparison" data-analytics="semantic">
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>HISTORY / BEFORE &amp; AFTER</span>
          <h2 className={styles.title}>Making the 3D room faster &amp; lighter.</h2>
          <p className={styles.lead}>
            Recorded side by side running the exact same tour from entry to notebook before and after optimization.
          </p>
        </div>
      </header>

      <div className={styles.videoCard}>
        <div className={styles.videoLegend}>
          <span className={styles.legendItem} data-side="before">
            <i aria-hidden="true" />
            Before (main)
          </span>
          <span className={styles.legendItem} data-side="after">
            <i aria-hidden="true" />
            After (optimized)
          </span>
        </div>
        {videoError ? (
          <p className={styles.videoFallback} role="status">
            Comparison video could not be loaded.
          </p>
        ) : (
          <video
            ref={videoRef}
            className={styles.video}
            src={COMPARISON_VIDEO_URL}
            autoPlay={!reduced}
            loop
            muted
            playsInline
            controls
            preload="metadata"
            aria-label="Side-by-side comparison video: baseline main branch on the left versus optimized branch on the right"
            onPlay={() => {
              userPaused.current = false;
            }}
            onPause={() => {
              if (programmaticPause.current) {
                programmaticPause.current = false;
                return;
              }
              if (active && !videoRef.current?.ended) userPaused.current = true;
            }}
            onError={() => setVideoError(true)}
          />
        )}
      </div>

      <div className={styles.highlights}>
        {HIGHLIGHTS.map((item) => (
          <div key={item.label} className={styles.highlightCard}>
            <span className={styles.highlightLabel}>{item.label}</span>
            <strong className={styles.highlightValue}>{item.value}</strong>
            <span className={styles.highlightDetail}>{item.detail}</span>
          </div>
        ))}
      </div>

      <div className={styles.changesSection}>
        <div className={styles.changesHeader}>
          <h3 className={styles.changesHeading}>What made it so much faster</h3>
          <span className={styles.changesTag}>TOP 3 CHANGES</span>
        </div>
        <div className={styles.changesList}>
          {CHANGES.map((change) => (
            <div key={change.number} className={styles.changeCard}>
              <div className={styles.changeMeta}>
                <span className={styles.changeNumber}>{change.number}</span>
                <span className={styles.changeImpact}>{change.impact}</span>
              </div>
              <h4 className={styles.changeTitle}>{change.title}</h4>
              <p className={styles.changeBody}>{change.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
