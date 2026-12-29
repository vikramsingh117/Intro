// Routes monitor windows to the About journey, work history, or project history experiences.
// Shared callbacks let those app views open physical room objects while profile and contribution links stay external.
import dynamic from 'next/dynamic';
import { loadAboutJourney } from './loadAboutJourney';
import BehindTheScenes from './BehindTheScenes';
import { contributions } from '../../lib/contributions';
import { trackInteraction } from '../../lib/visitor-analytics';
import styles from '../../styles/Workbench.module.css';

const AboutJourney = dynamic(loadAboutJourney, { ssr: false, loading: () => <p role="status">Opening About Me…</p> });

export const PROFILE_LINKS = [
  {title:'GitHub',icon:'GH',href:'https://github.com/vikramsingh117'},
  {title:'LinkedIn',icon:'in',href:'https://www.linkedin.com/in/vikram-singh-9b48a4220'},
  {title:'LeetCode',icon:'</>',href:'https://leetcode.com/u/vikramandanshu/'},
];
function ExternalLink({href,children}) {
  return <a href={href} target="_blank" rel="noopener noreferrer">{children} ↗<span className={styles.screenReaderOnly}> (opens in a new tab)</span></a>;
}
function Work({ onOpenUpliance }) {
  return <div className={styles.portfolioApp}>
    <p className={styles.eyebrow}>EXPERIENCE / PRODUCT & ENGINEERING</p>
    <h2>From product decisions to working software.</h2>
    <p>I work across the experience people see and the systems that make it reliable.</p>
    <article>
      <small>JAN 2026 — PRESENT · AI PRODUCT ENGINEER</small>
      <h3>Upliance.ai</h3>
      <p>Connected cooking experiences across the upliance touchscreen, upliance mobile app, and internal tool orchestrator. I helped shape product behavior and implemented features in an existing production ecosystem.</p>
      <h4>upliance app · upliance touchscreen</h4>
      <ul><li>Integrated an ADK chatbot backend, including compatibility handling.</li><li>Built diet and allergen settings with GraphQL, including pruning incompatible allergens when diets change and distinguishing unset preferences from saved selections.</li><li>Improved dynamic category ordering and restored recipe-list scroll positions after navigation.</li></ul>
      <p className={styles.appStack}>React · TypeScript · Redux · GraphQL · Android WebView integration</p>
      <h4>upliance mobile app · recipe discovery & chat</h4>
      <ul><li>Device-aware recipe discovery, including filtering My Creations for the selected upliance.</li><li>Air-fryer recipe sorting and social tags, plus allergen and dislike preferences.</li><li>Backend-driven recipe generation in chat, view-only archived sessions, and streamed AI responses.</li><li>Scroll restoration, a What’s New drawer, and mobile UI improvements.</li></ul>
      <p className={styles.appStack}>React · Vite · Apollo Client · Redux Toolkit · SSE · PWA / WebViews</p>
      <h4>Internal tool orchestrator · AI operations</h4>
      <ul><li>Built a chatbot-session viewer with pagination, user enrichment, and recipe results embedded in messages.</li><li>Added recipe-generation timing interfaces and a resource-document synchronization workflow.</li><li>Integrated separate backend services while handling inconsistent message formats and shared asynchronous state.</li></ul>
      <p className={styles.appStack}>React · TypeScript · Material UI · Apollo Client · Hasura GraphQL</p>
      <h4>Real-time systems & infrastructure</h4>
      <p>Voice onboarding with WebSockets, backend maintenance for a platform serving 4,000+ daily active customers, GCP SQL triggers, and centralized SSH access with device-specific policies.</p>
      <div className={styles.portfolioAction}>
        <p>More details from my upliance work are available on the physical upliance display in this room.</p>
        <button data-analytics="semantic" onClick={()=>{trackInteraction('work_open_upliance','upliance');onOpenUpliance();}}>Explore the upliance display →</button>
      </div>
    </article>
    <article><small>MAR — JUN 2025 · BACKEND TRAINEE</small><h3>Office Solutions</h3>
      <ul><li>Delivered a Java/Spring Boot Power BI report benchmarking tool in three weeks, measuring report loading time.</li><li>Worked extensively with embedded Power BI reports in browser iframes, using supported JavaScript APIs to interact with reports and measure their loading time.</li><li>Integrated a small Node.js server for the Microsoft embedding workflow and used Selenium to automate the browser around those embedded reports.</li><li>Used multithreading in Spring Boot, Cucumber for BDD, and JUnit for testing.</li><li>Simplified database relationships and removed unnecessary queries for a 50% performance improvement.</li><li>Wrote 50+ Cucumber and JUnit tests and implemented Redis rate limiting.</li></ul>
      <p className={styles.appStack}>Java · Spring Boot · Node.js · Power BI · Selenium · Redis · Azure · Cucumber · JUnit</p>
    </article>
    <article><small>JAN — MAR 2025 · SWE INTERN</small><h3>Cribble Org</h3>
      <ul><li>Worked on a Telegram MiniApp for a community of 3,000+ members.</li><li>Implemented 50+ global and component-level Winston logs.</li><li>Maintained and optimized Firestore deployments on Google Cloud.</li></ul>
      <p className={styles.appStack}>React · Firebase · Firestore · GCP · Winston</p>
    </article>
  </div>;
}
function Projects() {
  return <div className={styles.portfolioApp}>
    <p className={styles.eyebrow}>PERSONAL PROJECTS / OPEN SOURCE</p><h2>Things I’ve built and contributed to.</h2>
    <div className={styles.extensionGrid}>
      <div className={styles.extensionCard} data-tour-card="true">
        <div className={styles.extensionPreview} aria-hidden="true">
          <svg viewBox="0 0 220 76" fill="none">
            <rect x="2" y="2" width="216" height="72" rx="6" fill="#161f24" stroke="#2c3a42"/>
            <rect x="14" y="10" width="192" height="16" rx="4" fill="#10181c" stroke="#31444e"/>
            <circle cx="24" cy="18" r="3.5" stroke="#eac595" strokeWidth="1.2"/>
            <line x1="26.5" y1="20.5" x2="29" y2="23" stroke="#eac595" strokeWidth="1.2"/>
            <rect x="34" y="16" width="84" height="4" rx="2" fill="#cde5dc"/>
            <text x="194" y="21" fill="#eac595" fontSize="9" fontFamily="monospace">↵</text>
            <text x="16" y="39" fill="#8faeac" fontSize="7" fontFamily="monospace">01</text>
            <rect className={styles.svgScanBar} x="34" y="34" width="120" height="5" rx="2" fill="#3aab7c" fillOpacity=".45"/>
            <text x="164" y="39" fill="#cde5dc" fontSize="7" fontFamily="monospace">CRAWL</text>
            <text x="16" y="52" fill="#8faeac" fontSize="7" fontFamily="monospace">02</text>
            <rect className={`${styles.svgScanBar} ${styles.svgDelay1}`} x="34" y="47" width="98" height="5" rx="2" fill="#d9a441" fillOpacity=".45"/>
            <text x="164" y="52" fill="#cde5dc" fontSize="7" fontFamily="monospace">PARSE</text>
            <text x="16" y="65" fill="#8faeac" fontSize="7" fontFamily="monospace">03</text>
            <rect className={`${styles.svgScanBar} ${styles.svgDelay2}`} x="34" y="60" width="110" height="5" rx="2" fill="#eac595" fillOpacity=".45"/>
            <text x="164" y="65" fill="#cde5dc" fontSize="7" fontFamily="monospace">INDEX</text>
          </svg>
        </div>
        <small>01 / DISCOVERY ENGINE · APR — JUN 2025</small>
        <strong>Go Web Crawler &amp; Search Index</strong>
        <p>Turns live webpages into structured observations: extracted text, keyword frequency, and crawl results stored in MongoDB Atlas.</p>
        <p className={styles.appStack}>Go · GoQuery · MongoDB Atlas · HTML / CSS</p>
        <div className={styles.extensionLinks}>
          <ExternalLink href="https://go-web-crawler.onrender.com/">Open the crawler</ExternalLink>
        </div>
      </div>
      <div className={styles.extensionCard} data-tour-card="true">
        <div className={styles.extensionPreview} aria-hidden="true">
          <svg viewBox="0 0 220 76" fill="none">
            <rect x="2" y="2" width="216" height="72" rx="6" fill="#161f24" stroke="#2c3a42"/>
            <rect x="14" y="56" width="58" height="3" rx="1.5" fill="#31444e"/>
            <rect x="46" y="34" width="22" height="17" rx="2.5" fill="#10181c" stroke="#31444e"/>
            <rect x="49" y="37" width="16" height="11" rx="1.2" fill="#23483b"/>
            <rect x="52" y="40" width="8" height="2" rx="1" fill="#91ddbd"/>
            <rect x="52" y="43.5" width="5" height="2" rx="1" fill="#eac595"/>
            <rect x="55" y="51" width="4" height="5" rx="1" fill="#31444e"/>
            <g className={styles.svgCatGroup}>
              <path className={styles.svgCatTail} d="M23 50 C14 50 13 40 18 37" stroke="#eac595" strokeWidth="3" strokeLinecap="round"/>
              <rect x="21" y="40" width="18" height="16" rx="6" fill="#eac595"/>
              <polygon points="22,34 25,24 31,32" fill="#eac595"/>
              <polygon points="38,34 35,24 29,32" fill="#eac595"/>
              <polygon points="24,32 25.5,27 28.5,31" fill="#dd775b"/>
              <polygon points="36,32 34.5,27 31.5,31" fill="#dd775b"/>
              <rect x="21" y="30" width="18" height="14" rx="5" fill="#eac595"/>
              <g className={styles.svgCatBlink}>
                <circle cx="26.5" cy="36.5" r="1.5" fill="#10181c"/>
                <circle cx="33.5" cy="36.5" r="1.5" fill="#10181c"/>
              </g>
              <circle cx="30" cy="39.2" r="1" fill="#dd775b"/>
              <rect x="24" y="52" width="4" height="4" rx="1.5" fill="#d9b27e"/>
              <rect x="32" y="52" width="4" height="4" rx="1.5" fill="#d9b27e"/>
            </g>
            <circle className={styles.svgCatFloat} cx="41" cy="20" r="1.6" fill="#91ddbd"/>
            <text className={styles.svgCatFloat2} x="19" y="23" fill="#eac595" fontSize="6.5" fontFamily="monospace">z</text>
            <text x="84" y="35" fill="#f1eee5" fontSize="15" fontWeight="600" fontFamily="sans-serif">vikram.dev</text>
            <circle className={styles.svgLedPulse} cx="88" cy="48.5" r="2.2" fill="#3aab7c"/>
            <text x="95" y="51" fill="#8faeac" fontSize="7.5" fontFamily="monospace">2022 — PRESENT · 3D + AI</text>
          </svg>
        </div>
        <small>02 / AN EVOLVING EXPERIMENT · 2022 — NOW</small>
        <strong>Personal portfolio</strong>
        <p>Serverless portfolio with CDN caching, a résumé-grounded AI assistant, interactive monitor, notebook, and simulated terminal.</p>
        <p className={styles.appStack}>Next.js · React · Three.js · Redis · Docker · JWT</p>
        <div className={styles.extensionLinks}>
          <ExternalLink href="https://github.com/vikramsingh117/Intro">View portfolio source</ExternalLink>
        </div>
      </div>
      <div className={styles.extensionCard} data-tour-card="true">
        <div className={styles.extensionPreview} aria-hidden="true">
          <svg viewBox="0 0 220 76" fill="none">
            <rect x="2" y="2" width="216" height="72" rx="6" fill="#161f24" stroke="#2c3a42"/>
            <g className={styles.svgDonutGroup}>
              <circle cx="48" cy="38" r="20" stroke="#2c3a42" strokeWidth="9"/>
              <circle cx="48" cy="38" r="20" stroke="#3aab7c" strokeWidth="9" strokeDasharray="52 74" strokeDashoffset="0"/>
              <circle cx="48" cy="38" r="20" stroke="#eac595" strokeWidth="9" strokeDasharray="36 90" strokeDashoffset="-52"/>
              <circle cx="48" cy="38" r="20" stroke="#dd775b" strokeWidth="9" strokeDasharray="24 102" strokeDashoffset="-88"/>
            </g>
            <text x="48" y="41" textAnchor="middle" fill="#f1eee5" fontSize="9" fontFamily="monospace">₹</text>
            <text x="86" y="24" fill="#cde5dc" fontSize="8" fontFamily="monospace">OFFLINE VAULT</text>
            <rect className={styles.svgVaultBar} x="86" y="31" width="112" height="6" rx="2" fill="#3aab7c" fillOpacity=".45"/>
            <rect className={`${styles.svgVaultBar} ${styles.svgDelay1}`} x="86" y="42" width="92" height="6" rx="2" fill="#eac595" fillOpacity=".45"/>
            <rect className={`${styles.svgVaultBar} ${styles.svgDelay2}`} x="86" y="53" width="74" height="6" rx="2" fill="#dd775b" fillOpacity=".45"/>
          </svg>
        </div>
        <small>03 / OFFLINE ANDROID APP · REVERSE ENG.</small>
        <strong>MoneyManager</strong>
        <p>Offline-first reverse-engineered Android finance app with cloud/OTP bypass, a month-selectable category donut chart, CSV import/export, and on-device SMS scan.</p>
        <p className={styles.appStack}>Java · Smali · Android · Apktool · SQLite</p>
        <div className={styles.extensionLinks}>
          <ExternalLink href="https://github.com/vikramsingh117/MoneyManager">View on GitHub</ExternalLink>
        </div>
      </div>
      <div className={styles.extensionCard} data-tour-card="true">
        <div className={styles.extensionPreview} aria-hidden="true">
          <svg viewBox="0 0 220 76" fill="none">
            <rect x="2" y="2" width="216" height="72" rx="6" fill="#161f24" stroke="#2c3a42"/>
            <rect x="14" y="8" width="44" height="60" rx="6" fill="#10181c" stroke="#31444e"/>
            <circle className={styles.svgLedPulse} cx="22" cy="15" r="2.2" fill="#3aab7c"/>
            <rect x="27" y="13.5" width="22" height="3" rx="1.5" fill="#cde5dc"/>
            <rect x="19" y="20" width="34" height="7" rx="2.5" fill="#1b262c" stroke="#2c3a42"/>
            <circle cx="44" cy="23.5" r="1.8" fill="#eac595"/>
            <rect x="48" y="21.5" width="3.5" height="4" rx="1.5" fill="#3aab7c"/>
            <rect x="19" y="30" width="15" height="7" rx="2" fill="#dd775b" fillOpacity=".75"/>
            <rect x="38" y="30" width="15" height="7" rx="2" fill="#8b6fc9" fillOpacity=".75"/>
            <rect x="19" y="40" width="15" height="7" rx="2" fill="#3aab7c" fillOpacity=".75"/>
            <rect x="38" y="40" width="15" height="7" rx="2" fill="#eac595" fillOpacity=".75"/>
            <rect x="19" y="50" width="34" height="13" rx="3" fill="#161f24" stroke="#2c3a42"/>
            <circle cx="36" cy="56.5" r="2" fill="#465863"/>
            <line className={styles.svgSignalLine} x1="62" y1="38" x2="88" y2="38" stroke="#3aab7c" strokeWidth="1.2" strokeDasharray="3 2"/>
            <text x="75" y="31" textAnchor="middle" fill="#8faeac" fontSize="6" fontFamily="monospace">T1·T2·T3</text>
            <rect x="92" y="10" width="114" height="52" rx="5" fill="#10181c" stroke="#31444e"/>
            <rect x="97" y="15" width="104" height="36" rx="3" fill="#161f24" stroke="#24333b"/>
            <rect x="102" y="19" width="24" height="7" rx="2" fill="#23483b"/>
            <text x="114" y="24.5" textAnchor="middle" fill="#3aab7c" fontSize="5.5" fontFamily="monospace">HDMI</text>
            <polygon className={styles.svgPlayGlyph} points="145,27 145,39 156,33" fill="#eac595"/>
            <rect x="102" y="44" width="94" height="3" rx="1.5" fill="#2c3a42"/>
            <rect className={styles.svgScrubFill} x="102" y="44" width="58" height="3" rx="1.5" fill="#3aab7c"/>
            <circle className={styles.svgScrubKnob} cx="160" cy="45.5" r="2.5" fill="#eac595"/>
            <rect x="134" y="64" width="30" height="3" rx="1.5" fill="#31444e"/>
          </svg>
        </div>
        <small>04 / AI TV REMOTE · NODE.JS + CDP</small>
        <strong>TV Remote</strong>
        <p>Turns your phone into an AI-powered TV remote, touchpad/gyro air mouse, and media controller for a Windows laptop over HDMI using normal Chrome CDP and a 3-tier Gemini/Playwright pipeline.</p>
        <p className={styles.appStack}>Node.js · Gemini API · Chrome CDP · Playwright · MCP</p>
        <div className={styles.extensionLinks}>
          <ExternalLink href="https://github.com/vikramsingh117/tv-remote">View on GitHub</ExternalLink>
        </div>
      </div>
    </div>
    <article><small>CHROME WEB STORE</small><h3>Browser extensions</h3>
      <p>Published Chrome extensions built for developer focus and everyday tab workflows.</p>
      <div className={styles.extensionGrid}>
        <div className={styles.extensionCard} data-tour-card="true">
          <div className={styles.extensionPreview} aria-hidden="true">
            <svg viewBox="0 0 220 76" fill="none">
              <rect x="2" y="2" width="216" height="72" rx="6" fill="#161f24" stroke="#2c3a42"/>
              <circle className={styles.svgDot} cx="20" cy="22" r="5" fill="#3aab7c"/>
              <rect x="34" y="18" width="112" height="8" rx="3" fill="#465863"/>
              <rect x="164" y="17" width="38" height="10" rx="5" fill="#23483b"/>
              <circle className={`${styles.svgDot} ${styles.svgDelay1}`} cx="20" cy="40" r="5" fill="#d9a441"/>
              <rect x="34" y="36" width="132" height="8" rx="3" fill="#465863"/>
              <rect x="164" y="35" width="38" height="10" rx="5" fill="#4a3a1e"/>
              <circle className={`${styles.svgDot} ${styles.svgDelay2}`} cx="20" cy="58" r="5" fill="#dd775b"/>
              <rect x="34" y="54" width="96" height="8" rx="3" fill="#465863"/>
              <rect x="164" y="53" width="38" height="10" rx="5" fill="#4d2922"/>
            </svg>
          </div>
          <strong>LeetCode Classic Dot</strong>
          <p>Restores the classic green, amber, and coral difficulty dots on LeetCode problem lists.</p>
          <div className={styles.extensionLinks}>
            <ExternalLink href="https://chromewebstore.google.com/detail/leetcode-classic-dot-for/pepohifglopmpahkjicpocfmbmbpcgeb">Chrome Web Store</ExternalLink>
            <ExternalLink href="https://github.com/vikramsingh117/leetcode-ui">GitHub</ExternalLink>
          </div>
        </div>
        <div className={styles.extensionCard} data-tour-card="true">
          <div className={styles.extensionPreview} aria-hidden="true">
            <svg viewBox="0 0 220 76" fill="none">
              <rect x="2" y="2" width="216" height="72" rx="6" fill="#161f24" stroke="#2c3a42"/>
              <rect x="12" y="10" width="76" height="16" rx="4" fill="#263b35" stroke="#5b887a"/>
              <rect x="22" y="16" width="42" height="4" rx="2" fill="#cde5dc"/>
              <circle className={styles.svgTabDot} cx="76" cy="18" r="3" fill="#eac595"/>
              <rect className={styles.svgTabIdle} x="94" y="10" width="60" height="16" rx="4" fill="#1d282e"/>
              <rect x="104" y="16" width="38" height="4" rx="2" fill="#50626c"/>
              <rect x="12" y="34" width="196" height="30" rx="5" fill="#1b262c" stroke="#31444e"/>
              <circle className={styles.svgRemindRipple} cx="28" cy="49" r="6" stroke="#eac595" strokeOpacity=".55" strokeWidth="1"/>
              <circle className={styles.svgRemindRing} cx="28" cy="49" r="6" fill="#eac595" fillOpacity=".2" stroke="#eac595"/>
              <line className={styles.svgRemindHand} x1="28" y1="49" x2="28" y2="45" stroke="#eac595" strokeWidth="1.2" strokeLinecap="round"/>
              <line x1="28" y1="49" x2="31" y2="49" stroke="#eac595" strokeWidth="1.1" strokeLinecap="round"/>
              <rect x="42" y="44" width="84" height="5" rx="2" fill="#d9e5e1"/>
              <rect x="42" y="52" width="52" height="4" rx="2" fill="#70878f"/>
              <rect className={styles.svgRemindPill} x="156" y="42" width="42" height="14" rx="4" fill="#3aab7c" fillOpacity=".22" stroke="#3aab7c"/>
              <rect className={styles.svgRemindBar} x="163" y="47.5" width="28" height="3" rx="1.5" fill="#91ddbd" fillOpacity=".8"/>
            </svg>
          </div>
          <strong>Tab Reminder</strong>
          <p>Lightweight Chrome extension for scheduling quick reminders right from your active browser tabs.</p>
          <div className={styles.extensionLinks}>
            <ExternalLink href="https://chromewebstore.google.com/detail/tab-reminder/mdfohebcegdlejcbdfocaogjppibdgic">Chrome Web Store</ExternalLink>
            <ExternalLink href="https://github.com/vikramsingh117/extension">GitHub</ExternalLink>
          </div>
        </div>
      </div>
      <p className={styles.appStack}>Chrome Extensions · JavaScript · CSS</p>
    </article>
    <article><small>SELECTED PULL REQUESTS</small><h3>Open-source work</h3>
      <ul className={styles.contributionLinks}>{contributions.map(item=><li key={item.url}><ExternalLink href={item.url}>{item.project}</ExternalLink><p>{item.title}</p></li>)}</ul>
    </article>
  </div>;
}
export default function PortfolioApps({ title, visible=true, reduced=false, roomYear, wallNotes, onRequestYear, projectorState, onProjectorChange, workBoardDetail, onWorkBoardDetailShown, onOpenWorkBoard, onOpenUpliance, onOpenNotebook, onOpenNotes, onOpenWindow, cityReady=true, onToggleLamp, lampOn, onToggleRadio, onToggleCeiling, ceilingOn, radioPlaying, onGuideEvent }) {
  return title==='My Work'?<Work onOpenUpliance={onOpenUpliance}/>:title==='Projects'?<Projects/>:title==='Behind the Scenes'?<BehindTheScenes active={visible} reduced={reduced}/>:<AboutJourney visible={visible} roomYear={roomYear} wallNotes={wallNotes} onRequestYear={onRequestYear} projectorState={projectorState} onProjectorChange={onProjectorChange} workBoardDetail={workBoardDetail} onWorkBoardDetailShown={onWorkBoardDetailShown} onOpenWorkBoard={onOpenWorkBoard} onOpenUpliance={onOpenUpliance} onOpenNotebook={onOpenNotebook} onOpenNotes={onOpenNotes} onOpenWindow={onOpenWindow} cityReady={cityReady} onToggleLamp={onToggleLamp} lampOn={lampOn} onToggleRadio={onToggleRadio} onToggleCeiling={onToggleCeiling} ceilingOn={ceilingOn} radioPlaying={radioPlaying} onGuideEvent={onGuideEvent}/>;
}
