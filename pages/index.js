// Renders the Simple versus After Hours chooser and queues entry until preload readiness.
// It consumes AfterHoursPreload progress and starts the shared route transition when ready.
import SocialPreview from "../components/SocialPreview";
import Head from "next/head";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAfterHoursPreload } from "../components/AfterHoursPreload";
import { useAfterHoursTransition } from "../components/AfterHoursTransition";
import { useGuidedTour } from "../components/GuidedTourContext";
import { TOTAL_TOUR_MS, formatTourDuration } from "../components/workbench/tourEngine.mjs";
import styles from "../styles/ThemeChooser.module.css";
import { trackInteraction } from '../lib/visitor-analytics';

const MOBILE_TOUR_QUERY = '(max-width: 760px), (hover: none) and (pointer: coarse)';

export default function ThemeChooser() {
  const { enter } = useAfterHoursTransition();
  const { requestTour, emitTourEvent } = useGuidedTour();
  const preview = useRef(null);
  const tourDisc = useRef(null);
  const { stage, progress, ready } = useAfterHoursPreload();
  const [selected, setSelected] = useState(false);
  const [tourSelected, setTourSelected] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const queued=useRef(false);
  const tourQueued=useRef(false);
  useEffect(() => {
    const media = window.matchMedia(MOBILE_TOUR_QUERY);
    const sync = () => {
      setIsMobile(media.matches);
      if (media.matches) {
        tourQueued.current = false;
        setTourSelected(false);
      }
    };
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    if (!isMobile && tourSelected && (ready || stage === 'error')) {
      tourQueued.current = false;
      setTourSelected(false);
      trackInteraction('tour_enter', stage === 'error' ? 'loading_fallback' : 'loaded');
      emitTourEvent('preload_ready_launch', { stage, progress: Math.round(progress) });
      requestTour('home_play_queued');
      enter(tourDisc.current || preview.current);
      return;
    }
    if (selected && (ready || stage === 'error')) {
      queued.current=false;
      setSelected(false);
      trackInteraction('after_hours_enter',stage==='error'?'loading_fallback':'loaded');
      enter(preview.current);
    }
  }, [isMobile, selected, tourSelected, ready, stage, progress, enter, requestTour, emitTourEvent]);
  const roundedProgress = Math.round(progress);
  const ringCircumference = 2 * Math.PI * 30;
  const ringOffset = ringCircumference * (1 - Math.max(0, Math.min(100, progress)) / 100);
  const startGuidedTour = () => {
    if (isMobile) return;
    if (!ready && stage !== 'error') {
      if (!tourQueued.current) {
        tourQueued.current = true;
        trackInteraction('tour_wait', 'queued');
        emitTourEvent('preload_wait', { stage, progress: roundedProgress });
      }
      setSelected(false);
      setTourSelected(true);
      return;
    }
    trackInteraction('tour_enter', 'ready');
    requestTour('home_play_button');
    enter(tourDisc.current || preview.current);
  };
  return <>
    <SocialPreview path="/" title="Vikram Singh — AI Product Engineer" description="Explore my work in AI engineering and product development, through a readable portfolio or a cozy interactive workspace." />
    <Head>
      <title>Vikram Singh — Choose your experience</title>
      <meta name="description" content="Explore Vikram Singh’s portfolio: Simple, an editorial overview, or After Hours, a cozy interactive workspace." />
      <meta name="theme-color" content="#f4f1e8" />
    </Head>
    <main className={styles.page}>
      <h1 className={styles.srOnly}>Choose your portfolio experience</h1>
      <div className={styles.options}>
        <div className={styles.pane} data-cursor-theme="simple">
        <Link href="/simple" prefetch={false}><a className={styles.card} aria-label="Explore the Simple portfolio">
          <div className={styles.simplePreview} aria-hidden="true"><div className={styles.previewBar}>V / S <span>01 — SIMPLE</span></div><div className={styles.previewBody}><div><strong>Vikram Singh.<br/><em>AI product engineer.</em></strong><i/><i/><b>Explore my work ↗</b></div><span className={styles.asterisk}>✳</span></div><div className={styles.previewFooter}><span>WORK</span><span>EXPERIENCE</span><span>CONVERSATION</span></div></div>
          <div className={styles.description}><h2>Simple</h2><span className={styles.enter}>↗</span></div>
        </a></Link>
        </div>
        <div className={`${styles.pane} ${styles.darkPane}`} data-cursor-theme="glossy">
        <div className={styles.afterHoursChoice}>
        {/* Explicit navigation prevents Next Link's hover prefetch from bypassing Simple-first loading. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/after-hours" data-analytics="semantic" className={styles.card} aria-label="Explore the After Hours portfolio" aria-busy={!ready && stage !== 'error'} onClick={event => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          if (!ready && stage !== 'error') {
            if(!queued.current){queued.current=true;trackInteraction('after_hours_wait','queued');}
            setTourSelected(false);
            setSelected(true);
          } else {trackInteraction('after_hours_enter','ready');enter(preview.current);}
        }}>
          <div ref={preview} className={`${styles.glossyPreview} ${styles.loadingPreview}`} style={{ "--download-progress": `${progress}%` }} aria-hidden="true"><div className={styles.unloadedCover}/><div className={styles.previewBar}>V / S <span>02 — AFTER HOURS</span></div><div className={styles.previewBody}><div><strong>Interactive room.<br/><em>Built after hours.</em></strong><i/><i/><b>Explore the room ↗</b></div></div><div className={styles.previewFooter}><span>3D DESK</span><span>NOTEBOOK</span><span>WINDOW</span></div></div>
          <div className={styles.description}><h2>After Hours <span className={styles.recommended}>recommended</span></h2><span className={styles.soon}>↗</span></div>
          <span className={styles.srOnly} role="progressbar" aria-label="After Hours download" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}/>
        </a>
        <p className={styles.loadingNotice} role="status" aria-live="polite">{selected?'After Hours is loading. It will open automatically when ready.':''}</p>
        </div>
        </div>
      </div>
      {!isMobile && <div className={styles.tourCenterWrap} data-cursor-theme="glossy">
        <button
          type="button"
          className={styles.tourPlayButton}
          data-analytics="semantic"
          data-ready={ready || stage === 'error' ? 'true' : 'false'}
          data-queued={tourSelected ? 'true' : 'false'}
          aria-label={ready || stage === 'error'
            ? `Play guided tour of After Hours (${formatTourDuration(TOTAL_TOUR_MS)})`
            : `Play guided tour of After Hours (loading ${roundedProgress}%)`}
          aria-busy={!ready && stage !== 'error'}
          onClick={startGuidedTour}
        >
          <span ref={tourDisc} className={styles.tourPlayDisc} aria-hidden="true">
            <svg className={styles.tourProgressRing} viewBox="0 0 68 68">
              <circle cx="34" cy="34" r="30" className={styles.tourRingTrack} />
              <circle
                cx="34"
                cy="34"
                r="30"
                className={styles.tourRingFill}
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
              />
            </svg>
            <svg className={styles.tourPlayEmblem} viewBox="0 0 24 24" fill="none">
              <path
                d="M12 3.25 14.35 9.65 20.75 12 14.35 14.35 12 20.75 9.65 14.35 3.25 12 9.65 9.65 Z"
                fill="currentColor"
              />
              <circle cx="12" cy="12" r="2.2" fill="#0c1420" />
            </svg>
          </span>
          <span className={styles.tourPlayMeta}>
            <strong>Guided Tour</strong>
            <small>{tourSelected ? `Starting at ${roundedProgress}%…` : ready || stage === 'error' ? `After Hours · ${formatTourDuration(TOTAL_TOUR_MS)}` : `Preparing · ${roundedProgress}%`}</small>
          </span>
        </button>
      </div>}
      <Link href="/privacy"><a className={styles.privacyLink}>Privacy</a></Link>
    </main>
  </>;
}
