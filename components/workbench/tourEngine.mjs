// Pure definitions, readiness-check gates, and progress math for the After Hours guided tour.
// Kept framework-agnostic so tour pacing, check gating, and debug event formatting can be unit-tested directly.

export const TOUR_EVENT_PREFIX = 'afterhours:tour';
export const TOUR_COUNTDOWN_MS = 3000;

export const TOUR_STEPS = [
  {
    id: 'room-arrival',
    chapter: '01 / INTRO',
    componentLabel: 'Intro',
    eyebrow: '01 / HELLO',
    title: 'Hi, I’m Vikram.',
    accent: 'I love crafting unique experiences.',
    body: 'I’m an AI Engineer who enjoys turning complex technology into spaces and products that feel human, playful, and memorable.',
    minDurationMs: 10500,
    maxWaitMs: 22000,
    checkName: 'sceneAndCatWoken',
    waitingLabel: 'Checking 3D room & waking cat…',
    side: 'left',
  },
  {
    id: 'room-interactions',
    chapter: '01 / PHILOSOPHY',
    componentLabel: 'Craft & Details',
    eyebrow: '01 / PHILOSOPHY',
    title: 'Where AI meets',
    accent: 'thoughtful craft.',
    body: 'I care deeply about the details people actually feel — blending intelligent systems, interaction design, and engineering into one cohesive experience.',
    minDurationMs: 9200,
    maxWaitMs: 28000,
    checkName: 'catHeadingToWindow',
    waitingLabel: 'Waiting for cat to walk from notebook toward window…',
    side: 'left',
  },
  {
    id: 'paper-toss',
    chapter: '02 / EXPERIMENTATION',
    componentLabel: 'Notebook & Paper Toss',
    eyebrow: '02 / EXPERIMENTATION',
    title: 'Serious systems,',
    accent: 'playful spirit.',
    body: 'The best products don’t feel sterile. I like building with a sense of wonder — testing bold ideas and keeping software fun to use.',
    minDurationMs: 13200,
    maxWaitMs: 30000,
    checkName: 'paperTossedCeilingSwungAndWindowReady',
    waitingLabel: 'Flipping notebook, tossing paper balls & waiting for cat…',
    side: 'left',
  },
  {
    id: 'window-outside',
    chapter: '03 / PERSPECTIVE',
    componentLabel: 'Outside View',
    eyebrow: '03 / PERSPECTIVE',
    title: 'Building for',
    accent: 'the real world.',
    body: 'As an AI Engineer, I bridge model behavior and real user needs — thinking beyond prompts into latency, reliability, and end-to-end product feel.',
    minDurationMs: 12200,
    maxWaitMs: 24000,
    checkName: 'outsideMetrosAndBridgeViewed',
    waitingLabel: 'Looking across the metros & bridge…',
    side: 'left',
  },
  {
    id: 'cat-to-upliance',
    chapter: '04 / PRODUCT MINDSET',
    componentLabel: 'Product & AI',
    eyebrow: '04 / PRODUCT MINDSET',
    title: 'From intelligence',
    accent: 'to intuition.',
    body: 'I thrive where product decisions and AI engineering overlap — shaping how people naturally talk to, trust, and rely on smart hardware and software.',
    minDurationMs: 8500,
    maxWaitMs: 24000,
    checkName: 'catReachedAndFramedUpliance',
    waitingLabel: 'Waiting for cat to leap onto Upliance…',
    side: 'left',
  },
  {
    id: 'upliance-focus',
    chapter: '04 / UPLIANCE.AI',
    componentLabel: 'Upliance.ai',
    eyebrow: '04 / UPLIANCE.AI',
    title: 'AI Engineering',
    accent: 'in production.',
    body: 'At Upliance.ai, I build AI-powered cooking experiences across connected devices, mobile apps, and internal AI tools used every day.',
    minDurationMs: 10200,
    maxWaitMs: 22000,
    checkName: 'uplianceStartingPagesViewed',
    waitingLabel: 'Showing Upliance pages…',
    side: 'right',
  },
  {
    id: 'cat-to-monitor',
    chapter: '05 / THE WORK',
    componentLabel: 'Continuous Building',
    eyebrow: '05 / THE WORK',
    title: 'Always shipping,',
    accent: 'always learning.',
    body: 'Beyond day-to-day product engineering, I’m constantly building side tools, experimenting with agents, and contributing to open source.',
    minDurationMs: 8000,
    maxWaitMs: 22000,
    checkName: 'catInMonitor',
    waitingLabel: 'Zooming out & waiting for cat to jump into monitor…',
    side: 'right',
  },
  {
    id: 'monitor-projects',
    chapter: '05 / PROJECTS & OSS',
    componentLabel: 'Projects',
    eyebrow: '05 / PROJECTS & OSS',
    title: 'Driven to',
    accent: 'build things that stick.',
    body: 'From search crawlers and Chrome extensions to open-source AI tooling — I love taking ideas from zero to something people can actually use.',
    minDurationMs: 14500,
    maxWaitMs: 24000,
    checkName: 'projectsWindowMounted',
    waitingLabel: 'Verifying Projects window…',
    side: 'right',
  },
  {
    id: 'monitor-credits',
    chapter: '05 / CREDITS',
    componentLabel: 'Credits',
    eyebrow: '05 / OVER TO YOU',
    title: 'There’s so much',
    accent: 'more to explore.',
    body: 'Dive into the rest of the workspace — chat with my AI Assistant, inspect the Terminal, or step back into the room at your own pace.',
    minDurationMs: 7500,
    maxWaitMs: 18000,
    checkName: 'creditsWindowMounted',
    waitingLabel: 'Opening Credits…',
    side: 'right',
  },
];

export const TOTAL_TOUR_MS = TOUR_STEPS.reduce((sum, step) => sum + step.minDurationMs, 0);

export function formatTourDuration(ms) {
  const safeSeconds = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 1000));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function computeTourProgress(steps = TOUR_STEPS, currentIndex = 0, stepElapsedMs = 0) {
  const count = steps.length;
  if (!count) {
    return {
      totalMs: 0,
      elapsedMs: 0,
      remainingMs: 0,
      completedComponents: 0,
      remainingComponents: 0,
      percent: 100,
    };
  }
  const clampedIndex = Math.max(0, Math.min(count - 1, currentIndex));
  const totalMs = steps.reduce((sum, step) => sum + step.minDurationMs, 0);
  let completedMs = 0;
  for (let i = 0; i < clampedIndex; i += 1) {
    completedMs += steps[i].minDurationMs;
  }
  const currentStep = steps[clampedIndex];
  const clampedStepElapsed = Math.max(0, Math.min(currentStep.minDurationMs, stepElapsedMs));
  const elapsedMs = completedMs + clampedStepElapsed;
  const remainingMs = Math.max(0, totalMs - elapsedMs);
  const remainingComponents = Math.max(0, count - clampedIndex - 1);
  return {
    totalMs,
    elapsedMs,
    remainingMs,
    completedComponents: clampedIndex,
    remainingComponents,
    percent: totalMs > 0 ? Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100)) : 0,
  };
}

export function evaluateCheckGate({
  checkPassed = false,
  elapsedInStepMs = 0,
  minDurationMs = 0,
  maxWaitMs = Infinity,
}) {
  const minDurationMet = elapsedInStepMs >= minDurationMs;
  const timedOut = Number.isFinite(maxWaitMs) && elapsedInStepMs >= maxWaitMs;
  const ready = minDurationMet && (checkPassed || timedOut);
  let reason = 'running';
  if (ready && checkPassed) reason = 'passed';
  else if (ready && timedOut) reason = 'timeout_fallback';
  else if (minDurationMet && !checkPassed) reason = 'waiting_for_check';
  return {
    ready,
    checkPassed: !!checkPassed,
    minDurationMet,
    timedOut,
    reason,
  };
}

export function createDebugEvent(type, detail = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    event: `${TOUR_EVENT_PREFIX}:${type}`,
    type,
    timestamp: new Date().toISOString(),
    ...detail,
  };
}

export function appendDebugLog(log, entry, maxEntries = 80) {
  const next = [...log, entry];
  return next.length > maxEntries ? next.slice(next.length - maxEntries) : next;
}
