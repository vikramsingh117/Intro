// Renders the accessible, document-style portfolio with experience, projects, contributions, and the grounded assistant.
// It coordinates reveal motion, reading progress, role tabs, and the assistant architecture flip without loading the 3D room.
import SocialPreview from "../components/SocialPreview";
import Head from "next/head";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import AboutChat from "../components/AboutChat";
import AssistantJourney from "../components/AssistantJourney";
import Contributions from "../components/Contributions";
import GadgetbridgePreview from "../components/GadgetbridgePreview";
import ProjectDetails from "../components/ProjectDetails";
import styles from "../styles/Home.module.css";

const roles = [
  { company: "Upliance.ai", role: "AI Product Engineer", date: "JAN 2026 — PRESENT", current: true,
    summary: "Connected cooking experiences & AI operations",
    description: "Connected cooking experiences across the upliance touchscreen, upliance mobile app, and internal tool orchestrator. I helped shape product behavior and implemented features in an existing production ecosystem.",
    sections: [
      { title: "upliance app · upliance touchscreen", points: ["Integrated an ADK chatbot backend, including compatibility handling.", "Built diet and allergen settings with GraphQL, including pruning incompatible allergens when diets change and distinguishing unset preferences from saved selections.", "Improved dynamic category ordering and restored recipe-list scroll positions after navigation."], stack: "React · TypeScript · Redux · GraphQL · Android WebView integration" },
      { title: "upliance mobile app · recipe discovery & chat", points: ["Device-aware recipe discovery, including filtering My Creations for the selected upliance.", "Air-fryer recipe sorting and social tags, plus allergen and dislike preferences.", "Backend-driven recipe generation in chat, view-only archived sessions, and streamed AI responses.", "Scroll restoration, a What’s New drawer, and mobile UI improvements."], stack: "React · Vite · Apollo Client · Redux Toolkit · SSE · PWA / WebViews" },
      { title: "Internal tool orchestrator · AI operations", points: ["Built a chatbot-session viewer with pagination, user enrichment, and recipe results embedded in messages.", "Added recipe-generation timing interfaces and a resource-document synchronization workflow.", "Integrated separate backend services while handling inconsistent message formats and shared asynchronous state."], stack: "React · TypeScript · Material UI · Apollo Client · Hasura GraphQL" },
      { title: "Real-time systems & infrastructure", description: "Voice onboarding with WebSockets, backend maintenance for a platform serving 4,000+ daily active customers, GCP SQL triggers, and centralized SSH access with device-specific policies." },
    ] },
  { company: "Office Solutions", role: "Backend Trainee", date: "MAR — JUN 2025",
    summary: "Power BI benchmarking & backend performance",
    description: "Delivered a Java/Spring Boot tool that measured Power BI report loading time, integrating a Node.js embedding workflow.",
    points: ["Refactored and delivered the report benchmarking tool to the client in three weeks.", "Worked extensively with embedded Power BI reports in browser iframes, using supported JavaScript APIs to interact with reports and measure loading time.", "Integrated the Microsoft embedding workflow through a small Node.js server and automated the browser around embedded reports with Selenium.", "Used multithreading in Spring Boot, Cucumber for BDD, and JUnit for 50+ tests.", "Simplified database relationships and removed redundant queries for a 50% performance boost; implemented Redis rate limiting."],
    stack: "Java / Spring Boot / Node.js / Power BI / Selenium / Redis / Azure / Cucumber / JUnit" },
  { company: "Cribble Org", role: "SWE Intern", date: "JAN — MAR 2025",
    summary: "Community apps & observability",
    description: "Worked on a Telegram MiniApp for a community of 3,000+ members.",
    points: ["Implemented Winston logging with 50+ global and component-level logs.", "Maintained and optimized Firestore deployments on Google Cloud."],
    stack: "React / Firebase / Firestore / GCP / Winston" },
];

const roleColors = ["#c54322", "#456b9a", "#3c7854"];

function ExperienceTabs({ selected, onSelect }) {
  return <div className={styles.experienceNav} style={{ "--signal-color": roleColors[selected] }}>
    <div className={styles.roleTabs} role="tablist" aria-label="Work experience" aria-orientation="vertical">
      {roles.map((item, index) => <button data-track={`experience:${item.company}`} key={item.company} id={"role-" + index} role="tab" aria-selected={selected === index} aria-controls="experience-panel" tabIndex={selected === index ? 0 : -1} onClick={() => onSelect(index)} onKeyDown={event => {
        const next = event.key === "ArrowRight" || event.key === "ArrowDown"
          ? (index + 1) % roles.length
          : event.key === "ArrowLeft" || event.key === "ArrowUp"
            ? (index + roles.length - 1) % roles.length
            : event.key === "Home" ? 0
              : event.key === "End" ? roles.length - 1
                : null;
        if (next !== null) { event.preventDefault(); onSelect(next); document.getElementById("role-" + next).focus(); }
      }}>
        <div className={styles.roleTabTop}><span>0{index + 1} · {item.date}</span>{selected === index && <i className={styles.dot} aria-hidden="true" />}</div>
        <strong>{item.company}</strong>
        <small>{item.role}</small>
      </button>)}
    </div>
    <p className={styles.diagramCaption}>Select a company to explore the role.</p>
  </div>;
}

export default function SimplePortfolio() {
  const [activeRole, setActiveRole] = useState(0);
  const [showJourney, setShowJourney] = useState(false);
  const page = useRef(null);
  const progress = useRef(null);
  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const elements = page.current.querySelectorAll("[data-reveal]");
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.dataset.reveal = "visible"; observer.unobserve(entry.target); }
      });
    }, { threshold: .08 });
    if (!motion.matches) elements.forEach(element => {
      if (element.getBoundingClientRect().top > window.innerHeight) {
        element.dataset.reveal = "waiting";
        observer.observe(element);
      }
    });
    let frame;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const total = document.documentElement.scrollHeight - window.innerHeight;
        progress.current.style.transform = "scaleX(" + (total > 0 ? Math.min(1, Math.max(0, window.scrollY / total)) : 0) + ")";
      });
    };
    const revealAll = () => { if (motion.matches) elements.forEach(element => { element.dataset.reveal = "visible"; }); };
    motion.addEventListener("change", revealAll);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener("change", revealAll);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  const role = roles[activeRole];
  return <>
    <SocialPreview path="/simple" title="Vikram Singh — AI Product Engineer" description="My experience, projects, and contributions across AI engineering, product development, and backend systems." />
    <Head>
      <title>Vikram Singh — AI Product Engineer & Systems Builder</title>
      <meta name="description" content="AI product engineer in Mumbai. Building real-time AI experiences, reliable backends, and useful software. Explore Vikram Singh’s work and ask his portfolio assistant." />
      <meta name="theme-color" content="#f4f1e8" />
      <link rel="icon" href="/favicon.ico" />
    </Head>
    <a className={styles.skipLink} href="#main">Skip to content</a>
    <div className={styles.readProgress} ref={progress} aria-hidden="true" />
    <div className={styles.page} ref={page}>
      <nav className={styles.themeNav} aria-label="Portfolio navigation">
        <Link href="/"><a className={styles.themeSwitch}>← Home</a></Link>
      </nav>
      <main id="main">
        <section id="home" className={styles.hero}>
          <div className={styles.heroText}>
            <p className={styles.kicker}><span className={styles.dot} /> AI PRODUCT ENGINEER · MUMBAI, INDIA</p>
            <h1>Vikram Singh.<br/><em>AI product engineer.</em></h1>
            <p className={styles.intro}>I work where product decisions and engineering meet: shaping AI experiences, then owning the interfaces, integrations, and systems that make them reliable. Currently at upliance.</p>
            <p className={styles.openSource}>Merged contributions to <a href="https://github.com/kestra-io/kestra/pull/13219" target="_blank" rel="noreferrer">Kestra ↗</a> and <a href="https://github.com/MCPJam/inspector/pull/737" target="_blank" rel="noreferrer">MCPJam Inspector ↗</a>. Open PR for the <a href="https://github.com/anthropics/claude-agent-sdk-python/pull/259" target="_blank" rel="noreferrer">Claude Agent SDK ↗</a>.</p>
            <div className={styles.heroActions}><a className={styles.primaryLink} href="#ask">Ask my assistant <span>↗</span></a><a className={styles.textLink} href="#work">Explore my work ↓</a><a className={styles.textLink} href="https://github.com/vikramsingh117" target="_blank" rel="noreferrer">GitHub ↗</a></div>
          </div>
          <div id="ask" className={styles.heroVisual}>
            <button data-track="assistant:how_it_works" className={styles.howItWorks} onClick={() => setShowJourney(value => !value)} aria-expanded={showJourney} aria-controls="assistant-journey">
              {showJourney ? "Back to assistant" : "How this assistant works"}
            </button>
            <div className={styles.flipCard}>
              <div className={`${styles.flipInner} ${showJourney ? styles.flipped : ""}`}>
                <div className={styles.flipFront} aria-hidden={showJourney} inert={showJourney ? "" : undefined}><AboutChat /></div>
                <div id="assistant-journey" className={styles.flipBack} aria-hidden={!showJourney} inert={!showJourney ? "" : undefined}>
                  {showJourney && <AssistantJourney />}
                </div>
              </div>
            </div>
          </div>
        </section>
        <section id="experience" className={styles.experience} data-reveal>
          <div className={styles.sectionHead}><div><p className={styles.kicker}>01 / EXPERIENCE</p><h2>Where I’ve <em>worked.</em></h2></div></div>
          <div className={styles.experienceGrid}>
            <div className={styles.experienceDrawing}><ExperienceTabs selected={activeRole} onSelect={setActiveRole} /></div>
            <div key={activeRole} id="experience-panel" role="tabpanel" aria-labelledby={"role-" + activeRole} tabIndex={0} className={styles.rolePanel}>
              <p className={styles.kicker}>{role.current ? "CURRENT CHAPTER" : "PREVIOUS CHAPTER"} / {role.role}</p><h3>{role.summary}</h3><p>{role.description}</p>
              {role.sections ? role.sections.map(section => <details className={styles.roleDetails} key={section.title}><summary>{section.title}</summary>{section.description && <p>{section.description}</p>}{section.points && <ul>{section.points.map(point => <li key={point}>{point}</li>)}</ul>}{section.stack && <p className={styles.roleStack}>{section.stack}</p>}</details>) : <><ul>{role.points.map(point => <li key={point}>{point}</li>)}</ul><p className={styles.roleStack}>{role.stack}</p></>}
            </div>
          </div>
        </section>
        <section id="work" className={styles.work} data-reveal>
          <div className={styles.sectionHead}><div><p className={styles.kicker}>02 / SELECTED WORK</p><h2>Selected <em>projects.</em></h2></div></div>
          <div className={styles.projects}>
            <article className={styles.portfolioProject}>
              <div className={styles.projectLabel}><span>01 / OFFLINE ANDROID APP</span><span>REVERSE ENG.</span></div>
              <div className={styles.extensionArt} aria-hidden="true">
                <svg viewBox="0 0 220 76" fill="none">
                  <rect x="2" y="2" width="216" height="72" rx="6" fill="#eef0e7" stroke="#cfd5c7"/>
                  <g className={styles.svgDonutGroup}>
                    <circle cx="48" cy="38" r="20" stroke="#d8ddd0" strokeWidth="9"/>
                    <circle cx="48" cy="38" r="20" stroke="#2f7d57" strokeWidth="9" strokeDasharray="52 74" strokeDashoffset="0"/>
                    <circle cx="48" cy="38" r="20" stroke="#c98a1c" strokeWidth="9" strokeDasharray="36 90" strokeDashoffset="-52"/>
                    <circle cx="48" cy="38" r="20" stroke="#c54322" strokeWidth="9" strokeDasharray="24 102" strokeDashoffset="-88"/>
                  </g>
                  <text x="48" y="41" textAnchor="middle" fill="#243c32" fontSize="9" fontFamily="monospace">₹</text>
                  <text x="86" y="24" fill="#243c32" fontSize="8" fontFamily="monospace">OFFLINE VAULT</text>
                  <rect className={styles.svgVaultBar} x="86" y="31" width="112" height="6" rx="2" fill="#2f7d57" fillOpacity=".45"/>
                  <rect className={`${styles.svgVaultBar} ${styles.svgVaultBar2}`} x="86" y="42" width="92" height="6" rx="2" fill="#c98a1c" fillOpacity=".45"/>
                  <rect className={`${styles.svgVaultBar} ${styles.svgVaultBar3}`} x="86" y="53" width="74" height="6" rx="2" fill="#c54322" fillOpacity=".45"/>
                </svg>
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>JAVA · SMALI · ANDROID · APKTOOL · SQLITE</p><h3><a className={styles.cardLink} href="https://github.com/vikramsingh117/MoneyManager" target="_blank" rel="noreferrer">MoneyManager ↗</a></h3><p>Offline-first reverse-engineered Android finance app with cloud/OTP bypass, a month-selectable category donut chart, CSV import/export, and on-device SMS parsing.</p><div className={styles.cardDetails}><ProjectDetails>Built by compiling custom Java via javac → D8 → baksmali into Smali and patching the Axio/Walnut APK with Apktool. Includes side-by-side package install, SQLite-backed month-grouped search, and zero cloud telemetry.</ProjectDetails></div><a href="https://github.com/vikramsingh117/MoneyManager" target="_blank" rel="noreferrer" className={styles.projectLink}>GitHub <span>↗</span></a></div>
            </article>
            <article className={styles.portfolioProject}>
              <div className={styles.projectLabel}><span>02 / AN EVOLVING EXPERIMENT</span><span>2022 — NOW</span></div>
              <div className={styles.extensionArt} aria-hidden="true">
                <svg viewBox="0 0 220 76" fill="none">
                  <rect x="2" y="2" width="216" height="72" rx="6" fill="#eef0e7" stroke="#cfd5c7"/>
                  <rect x="14" y="56" width="58" height="3" rx="1.5" fill="#c2c9ba"/>
                  <rect x="46" y="34" width="22" height="17" rx="2.5" fill="#fbfaf5" stroke="#8f9d90"/>
                  <rect x="49" y="37" width="16" height="11" rx="1.2" fill="#dcece3"/>
                  <rect x="52" y="40" width="8" height="2" rx="1" fill="#2f7d57"/>
                  <rect x="52" y="43.5" width="5" height="2" rx="1" fill="#c98a1c"/>
                  <rect x="55" y="51" width="4" height="5" rx="1" fill="#8f9d90"/>
                  <g className={styles.svgCatGroup}>
                    <path className={styles.svgCatTail} d="M22 50 C14 50 13 41 18 38" stroke="#243c32" strokeWidth="2.2" strokeLinecap="round"/>
                    <path d="M21 55 V35 L23 26 L28 31 H32 L37 26 L39 35 V55 Z" fill="#fbfaf5" stroke="#243c32" strokeWidth="1.2" strokeLinejoin="round"/>
                    <g className={styles.svgCatBlink}>
                      <circle cx="26.5" cy="37" r="1.4" fill="#c54322"/>
                      <circle cx="33.5" cy="37" r="1.4" fill="#c54322"/>
                    </g>
                  </g>
                  <circle className={styles.svgCatFloat} cx="41" cy="20" r="1.6" fill="#2f7d57"/>
                  <text className={styles.svgCatFloat2} x="19" y="23" fill="#c98a1c" fontSize="6.5" fontFamily="monospace">z</text>
                  <text x="84" y="35" fill="#243c32" fontSize="15" fontWeight="600" fontFamily="sans-serif">vikram.dev</text>
                  <circle className={styles.svgLedPulse} cx="88" cy="48.5" r="2.2" fill="#2f7d57"/>
                  <text x="95" y="51" fill="#5c6d63" fontSize="7.5" fontFamily="monospace">2022 — PRESENT · 3D + AI</text>
                </svg>
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>NEXT.JS · THREE.JS · R3F · MESHOPT · GEMINI SSE</p><h3>Personal portfolio</h3><p>An interactive 3D serverless portfolio engineered over 4+ years — pairing a demand-rendered Three.js workspace with heavily compressed CAD models and a streaming AI assistant.</p><div className={styles.cardDetails}><ProjectDetails>Performance: frameloop="demand" rendering, cached stationary shadows, hoisted light pools that prevent shader stalls, adaptive DPR scaling, Simple-first preloading, and sideloaded exterior city assets. 3D models: Meshopt-compressed CAD upliance shrunk from ~240 MB (1.95M tris) to 616 KB (32.7k tris) with articulated lid and LEDs, a 1.47 MB WebP city with elevated trains and procedural bridge traffic, plus a CSS matrix3d-projected HTML desktop. AI assistance: SSE-streamed Gemini assistant grounded in curated résumé and repo context, with a dual card/CLI interface exposing token counts, TTFT, and latency metrics alongside a resilient résumé-mode fallback.</ProjectDetails></div><a href="#ask" className={styles.projectLink}>Try the portfolio assistant <span>↗</span></a></div>
            </article>
            <article className={styles.portfolioProject}>
              <div className={styles.projectLabel}><span>03 / AI TV REMOTE</span><span>NODE.JS · CDP</span></div>
              <div className={styles.extensionArt} aria-hidden="true">
                <svg viewBox="0 0 220 76" fill="none">
                  <rect x="2" y="2" width="216" height="72" rx="6" fill="#eef0e7" stroke="#cfd5c7"/>
                  <rect x="14" y="8" width="44" height="60" rx="6" fill="#fbfaf5" stroke="#c2c9ba"/>
                  <circle className={styles.svgLedPulse} cx="22" cy="15" r="2.2" fill="#2f7d57"/>
                  <rect x="27" y="13.5" width="22" height="3" rx="1.5" fill="#5c6d63"/>
                  <rect x="19" y="20" width="34" height="7" rx="2.5" fill="#eef0e7" stroke="#cfd5c7"/>
                  <circle cx="44" cy="23.5" r="1.8" fill="#c98a1c"/>
                  <rect x="48" y="21.5" width="3.5" height="4" rx="1.5" fill="#2f7d57"/>
                  <rect x="19" y="30" width="15" height="7" rx="2" fill="#c54322" fillOpacity=".75"/>
                  <rect x="38" y="30" width="15" height="7" rx="2" fill="#7a63ad" fillOpacity=".75"/>
                  <rect x="19" y="40" width="15" height="7" rx="2" fill="#2f7d57" fillOpacity=".75"/>
                  <rect x="38" y="40" width="15" height="7" rx="2" fill="#c98a1c" fillOpacity=".75"/>
                  <rect x="19" y="50" width="34" height="13" rx="3" fill="#e9eadf" stroke="#cfd5c7"/>
                  <circle cx="36" cy="56.5" r="2" fill="#8f9d90"/>
                  <line className={styles.svgSignalLine} x1="62" y1="38" x2="88" y2="38" stroke="#2f7d57" strokeWidth="1.2" strokeDasharray="3 2"/>
                  <text x="75" y="31" textAnchor="middle" fill="#5c6d63" fontSize="6" fontFamily="monospace">T1·T2·T3</text>
                  <rect x="92" y="10" width="114" height="52" rx="5" fill="#fbfaf5" stroke="#c2c9ba"/>
                  <rect x="97" y="15" width="104" height="36" rx="3" fill="#eef0e7" stroke="#cfd5c7"/>
                  <rect x="102" y="19" width="24" height="7" rx="2" fill="#dcece3"/>
                  <text x="114" y="24.5" textAnchor="middle" fill="#2f7d57" fontSize="5.5" fontFamily="monospace">HDMI</text>
                  <polygon className={styles.svgPlayGlyph} points="145,27 145,39 156,33" fill="#c54322"/>
                  <rect x="102" y="44" width="94" height="3" rx="1.5" fill="#d8ddd0"/>
                  <rect className={styles.svgScrubFill} x="102" y="44" width="58" height="3" rx="1.5" fill="#2f7d57"/>
                  <circle className={styles.svgScrubKnob} cx="160" cy="45.5" r="2.5" fill="#c54322"/>
                  <rect x="134" y="64" width="30" height="3" rx="1.5" fill="#c2c9ba"/>
                </svg>
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>NODE.JS · GEMINI API · CHROME CDP · PLAYWRIGHT · MCP</p><h3><a className={styles.cardLink} href="https://github.com/vikramsingh117/tv-remote" target="_blank" rel="noreferrer">TV Remote ↗</a></h3><p>Turns your phone into an AI-powered TV remote, touchpad/gyro air mouse, and media controller for a Windows laptop over HDMI.</p><div className={styles.cardDetails}><ProjectDetails>Runs against normal Google Chrome over CDP (--remote-debugging-port=9222) with a persistent profile so logins, extensions, and DRM work normally. Features a 3-tier execution pipeline (URL/OS, zero-screenshot DOM, and Playwright fallback), Gemini voice/text commands with multi-model fallback, Tailscale HTTPS for live mic and gyro, and a stdio MCP server.</ProjectDetails></div><a href="https://github.com/vikramsingh117/tv-remote" target="_blank" rel="noreferrer" className={styles.projectLink}>GitHub <span>↗</span></a></div>
            </article>
            <article className={styles.portfolioProject}>
              <div className={styles.projectLabel}><span>04 / SMARTWATCH FORK</span><span>BLE · ANDROID</span></div>
              <div className={styles.extensionArt} aria-hidden="true">
                <GadgetbridgePreview theme="light" />
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>JAVA · KOTLIN · BLE · NRF CONNECT · ADB · GRADLE</p><h3><a className={styles.cardLink} href="https://github.com/vikramsingh117/Gadgetbridge" target="_blank" rel="noreferrer">Gadgetbridge (Watch Fork) ↗</a></h3><p>Patched fork of Gadgetbridge 2026.12.0 adding BLE integration and docs for three Indian-brand smartwatches: boAt Wave Call 2, Fire-Boltt 063, and Smartwatch SK.</p><div className={styles.cardDetails}><ProjectDetails>Reverse-engineered GATT services and verified hex commands using nRF Connect and adb on Android, built with portable Temurin JDK 21, Android SDK 37.2, and Gradle 9.9.3. Added fallback UART UUIDs (6e40… → 6677fff0) and enabled display, notifications, and calls for boAt Wave Call 2 (WAVECALL2_D87A), and documented MoYoung/BSW037 integration for Fire-Boltt 063 and Smartwatch SK (live steps verified).</ProjectDetails></div><a href="https://github.com/vikramsingh117/Gadgetbridge" target="_blank" rel="noreferrer" className={styles.projectLink}>GitHub <span>↗</span></a></div>
            </article>
            <article className={styles.searchProject}>
              <div className={styles.projectLabel}><span>05 / DISCOVERY ENGINE</span><span>2025</span></div>
              <div className={styles.searchArt} aria-label="Illustration of the crawler and search index">
                <div className={styles.searchBox}><span>⌕</span> Search the index<i>↵</i></div>
                <div className={styles.indexRows}><span>01</span><div/><b>CRAWL</b><span>02</span><div/><b>PARSE</b><span>03</span><div/><b>INDEX</b></div>
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>GO · MONGODB ATLAS · GOQUERY</p><h3><a className={styles.cardLink} href="https://go-web-crawler.onrender.com/" target="_blank" rel="noreferrer" aria-label="Go web crawler & search index (opens in a new tab)">Go web crawler & search index ↗</a></h3><p>Turns live webpages into structured observations: extracted text, keyword frequency, and crawl results stored for inspection.</p><div className={styles.cardDetails}><ProjectDetails>Built with Go and net/http, GoQuery for HTML parsing, and MongoDB Atlas. Handles Gzip, Brotli, and Deflate responses, with a responsive HTML/CSS interface and environment-based database configuration. April–June 2025.</ProjectDetails></div></div>
            </article>
            <article className={styles.portfolioProject}>
              <div className={styles.projectLabel}><span>06 / CHROME EXTENSION</span><span>WEB STORE</span></div>
              <div className={styles.extensionArt} aria-hidden="true">
                <svg viewBox="0 0 220 76" fill="none">
                  <rect x="2" y="2" width="216" height="72" rx="6" fill="#eef0e7" stroke="#cfd5c7"/>
                  <circle className={styles.svgDot} cx="20" cy="22" r="5" fill="#2f7d57"/>
                  <rect x="34" y="18" width="112" height="8" rx="3" fill="#aeb8a8"/>
                  <rect x="164" y="17" width="38" height="10" rx="5" fill="#dcece3"/>
                  <circle className={`${styles.svgDot} ${styles.svgDot2}`} cx="20" cy="40" r="5" fill="#c98a1c"/>
                  <rect x="34" y="36" width="132" height="8" rx="3" fill="#aeb8a8"/>
                  <rect x="164" y="35" width="38" height="10" rx="5" fill="#f6ebd1"/>
                  <circle className={`${styles.svgDot} ${styles.svgDot3}`} cx="20" cy="58" r="5" fill="#c54322"/>
                  <rect x="34" y="54" width="96" height="8" rx="3" fill="#aeb8a8"/>
                  <rect x="164" y="53" width="38" height="10" rx="5" fill="#f6dfd6"/>
                </svg>
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>CHROME EXTENSION · CSS</p><h3><a className={styles.cardLink} href="https://chromewebstore.google.com/detail/leetcode-classic-dot-for/pepohifglopmpahkjicpocfmbmbpcgeb" target="_blank" rel="noreferrer">LeetCode Classic Dot ↗</a></h3><p>Restores the classic green, amber, and coral difficulty dots on LeetCode problem lists.</p><div className={styles.extensionLinksRow}><a href="https://chromewebstore.google.com/detail/leetcode-classic-dot-for/pepohifglopmpahkjicpocfmbmbpcgeb" target="_blank" rel="noreferrer" className={styles.projectLink}>Chrome Web Store <span>↗</span></a><a href="https://github.com/vikramsingh117/leetcode-ui" target="_blank" rel="noreferrer" className={styles.projectLink}>GitHub <span>↗</span></a></div></div>
            </article>
            <article className={styles.portfolioProject}>
              <div className={styles.projectLabel}><span>06 / CHROME EXTENSION</span><span>WEB STORE</span></div>
              <div className={styles.extensionArt} aria-hidden="true">
                <svg viewBox="0 0 220 76" fill="none">
                  <rect x="2" y="2" width="216" height="72" rx="6" fill="#eef0e7" stroke="#cfd5c7"/>
                  <rect x="12" y="10" width="76" height="16" rx="4" fill="#dcece3" stroke="#8ab59f"/>
                  <rect x="22" y="16" width="42" height="4" rx="2" fill="#243c32" fillOpacity=".7"/>
                  <circle className={styles.svgTabDot} cx="76" cy="18" r="3" fill="#c54322"/>
                  <rect className={styles.svgTabIdle} x="94" y="10" width="60" height="16" rx="4" fill="#fbfaf5" stroke="#cfd5c7"/>
                  <rect x="104" y="16" width="38" height="4" rx="2" fill="#aeb8a8"/>
                  <rect x="12" y="34" width="196" height="30" rx="5" fill="#fbfaf5" stroke="#c2c9ba"/>
                  <circle className={styles.svgRemindRipple} cx="28" cy="49" r="6" stroke="#c98a1c" strokeOpacity=".55" strokeWidth="1"/>
                  <circle className={styles.svgRemindRing} cx="28" cy="49" r="6" fill="#f6ebd1" stroke="#c98a1c"/>
                  <line className={styles.svgRemindHand} x1="28" y1="49" x2="28" y2="45" stroke="#c98a1c" strokeWidth="1.2" strokeLinecap="round"/>
                  <line x1="28" y1="49" x2="31" y2="49" stroke="#c98a1c" strokeWidth="1.1" strokeLinecap="round"/>
                  <rect x="42" y="44" width="84" height="5" rx="2" fill="#243c32" fillOpacity=".75"/>
                  <rect x="42" y="52" width="52" height="4" rx="2" fill="#8f9d90"/>
                  <rect className={styles.svgRemindPill} x="156" y="42" width="42" height="14" rx="4" fill="#2f7d57" fillOpacity=".18" stroke="#2f7d57"/>
                  <rect className={styles.svgRemindBar} x="163" y="47.5" width="28" height="3" rx="1.5" fill="#2f7d57" fillOpacity=".75"/>
                </svg>
              </div>
              <div className={styles.projectCopy}><p className={styles.tags}>CHROME EXTENSION · JAVASCRIPT</p><h3><a className={styles.cardLink} href="https://chromewebstore.google.com/detail/tab-reminder/mdfohebcegdlejcbdfocaogjppibdgic" target="_blank" rel="noreferrer">Tab Reminder ↗</a></h3><p>Lightweight Chrome extension for scheduling quick reminders right from your active browser tabs.</p><div className={styles.extensionLinksRow}><a href="https://chromewebstore.google.com/detail/tab-reminder/mdfohebcegdlejcbdfocaogjppibdgic" target="_blank" rel="noreferrer" className={styles.projectLink}>Chrome Web Store <span>↗</span></a><a href="https://github.com/vikramsingh117/extension" target="_blank" rel="noreferrer" className={styles.projectLink}>GitHub <span>↗</span></a></div></div>
            </article>
          </div>
        </section>
        <section className={styles.about} id="about" data-reveal>
          <div><p className={styles.kicker}>03 / BACKGROUND</p><h2>Education &<br/><em>open source.</em></h2>
            <p>B.Tech in Computer Science, VIT Chennai.<br/>2021–2025 · CGPA 8.42/10.</p><p>First on campus at Google Hash Code, among more than 50 teams.</p><Contributions/></div>
          <div className={styles.toolbox}><p className={styles.kicker}>THE TOOLBOX</p><div><small>LANGUAGES</small><p>Java · TypeScript · JavaScript<br/>Python · SQL · Bash · Go</p></div><div><small>FRAMEWORKS & APIs</small><p>React · GraphQL · Spring Boot</p></div><div><small>DATA & INFRASTRUCTURE</small><p>Redis · MongoDB · MySQL · Docker<br/>Linux · GCP · Azure · Firebase · Git</p></div></div>
        </section>
        <footer className={styles.footer}>
          <p className={styles.kicker}>GET IN TOUCH</p><a className={styles.footerTitle} href="mailto:vikramandanshu@gmail.com">Say <em>hello.</em><span>↗</span></a>
          <div className={styles.footerBottom}><a href="mailto:vikramandanshu@gmail.com">vikramandanshu@gmail.com</a><div><a href="https://github.com/vikramsingh117" target="_blank" rel="noreferrer">GitHub ↗</a><a href="https://leetcode.com/u/vikramandanshu/" target="_blank" rel="noreferrer">LeetCode ↗</a><a href="#home">Back to top ↑</a><Link href="/privacy"><a>Privacy</a></Link></div><span>© {new Date().getFullYear()} VIKRAM SINGH</span></div>
        </footer>
      </main>
    </div>
  </>;
}
