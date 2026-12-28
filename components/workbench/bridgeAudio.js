// Synthesizes distant vehicle horn bursts and filtered dog bark audio for the night cityscape.
const HORN_VOICES = [
  [415, 520], // Sedan / coupe
  [365, 455], // SUV / hatchback
  [245, 308], // Truck / bus
  [440, 554], // Bright compact
];

const HORN_PATTERNS = [
  [[0, 0.14]],                   // Short tap
  [[0, 0.11], [0.17, 0.18]],     // Quick double beep
  [[0, 0.44]],                   // Long horn
  [[0, 0.56]],                   // Extended horn
  [[0, 0.12], [0.20, 0.46]],     // Short + long horn
  [[0, 0.40]],                   // Medium-long horn
];

const ROOM_HORN_PATTERNS = [
  { steps: [[0, 0.16]], loud: 1.24 },                  // Short & loud
  { steps: [[0, 0.56]], loud: 1.0 },                   // Long sustained
  { steps: [[0, 0.66]], loud: 1.0 },                   // Extra long
  { steps: [[0, 0.13], [0.21, 0.50]], loud: 1.08 },    // Short + long
];

let sharedHornCtx = null;
const DOG_BARK_URLS = ['/audio/ambient/dog-bark-1.mp3', '/audio/ambient/dog-bark-2.mp3'];
const barkBuffers = new Map();
let barkLoadPromise = null;

function getAudioCtx() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedHornCtx) sharedHornCtx = new AudioCtx();
  if (sharedHornCtx.state === 'suspended') {
    sharedHornCtx.resume().catch(() => {});
    return null;
  }
  if (sharedHornCtx.state !== 'running') return null;
  return sharedHornCtx;
}

function ensureBarkBuffers(ctx) {
  if (barkLoadPromise) return barkLoadPromise;
  barkLoadPromise = Promise.all(
    DOG_BARK_URLS.map(async (url) => {
      try {
        const res = await fetch(url);
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        barkBuffers.set(url, decoded);
      } catch {
        // Ignore decode/fetch errors
      }
    }),
  );
  return barkLoadPromise;
}

export function playDistantDogBarks(muffled = false, volMul = 1, muffleHz = 480) {
  if (volMul <= 0) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    ensureBarkBuffers(ctx);
    const loaded = DOG_BARK_URLS.map((u) => barkBuffers.get(u)).filter(Boolean);
    if (!loaded.length) return;

    const buffer = loaded[Math.floor(Math.random() * loaded.length)];
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = 0.94 + Math.random() * 0.12;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(muffled ? muffleHz : 18000, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volMul * (muffled ? 0.5 : 1), now);

    src.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  } catch {
    // Ignore audio errors when blocked by browser policy
  }
}

export function playDistantHorn(vehicleType = 0, muffled = false, volMul = 1, muffleHz = 460) {
  if (volMul <= 0) return;
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isHeavy = vehicleType === 2 || vehicleType === 5;
    const voice = isHeavy
      ? HORN_VOICES[2]
      : HORN_VOICES[Math.floor(Math.random() * HORN_VOICES.length)];
    const detune = 0.96 + Math.random() * 0.08;
    const roomChoice = muffled
      ? ROOM_HORN_PATTERNS[Math.floor(Math.random() * ROOM_HORN_PATTERNS.length)]
      : null;
    const pattern = roomChoice
      ? roomChoice.steps
      : HORN_PATTERNS[Math.floor(Math.random() * HORN_PATTERNS.length)];

    // Air-absorption bandpass + lowpass (much deeper & muffled when heard from inside the 3D room)
    const bandpass = sharedHornCtx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(muffled ? (isHeavy ? 300 : 380) : (isHeavy ? 420 : 540), now);
    bandpass.Q.setValueAtTime(muffled ? 1.2 : 1.6, now);

    const lowpass = sharedHornCtx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(muffled ? muffleHz : 1050, now);

    // Multi-tap distant city echo tail
    const delay = sharedHornCtx.createDelay(0.6);
    delay.delayTime.setValueAtTime(0.24, now);
    const echoFilter = sharedHornCtx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(muffled ? Math.max(220, muffleHz * 0.82) : 820, now);
    const echoFeedback = sharedHornCtx.createGain();
    echoFeedback.gain.setValueAtTime(0.38, now);
    const echoGain = sharedHornCtx.createGain();
    echoGain.gain.setValueAtTime(muffled ? 0.32 : 0.38, now);

    const master = sharedHornCtx.createGain();
    master.gain.setValueAtTime(1, now);

    const env = sharedHornCtx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    const basePeak = (0.038 + Math.random() * 0.011) * (isHeavy ? 1.1 : 1) * volMul;
    const peak = muffled ? basePeak * 0.375 * (roomChoice?.loud ?? 1) : basePeak;
    const attack = roomChoice && roomChoice.loud > 1.1 ? 0.028 : 0.05;
    let maxEnd = 0;
    pattern.forEach(([offset, dur]) => {
      const start = now + offset;
      const end = start + dur;
      maxEnd = Math.max(maxEnd, offset + dur);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(peak, start + attack);
      env.gain.setValueAtTime(peak * 0.85, Math.max(start + attack + 0.005, end - 0.055));
      env.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
    });

    const oscA = sharedHornCtx.createOscillator();
    const oscB = sharedHornCtx.createOscillator();
    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    oscA.frequency.setValueAtTime(voice[0] * detune, now);
    oscB.frequency.setValueAtTime(voice[1] * detune, now);

    oscA.connect(bandpass);
    oscB.connect(bandpass);
    bandpass.connect(lowpass);
    lowpass.connect(env);
    env.connect(master);
    env.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(echoGain);
    echoGain.connect(master);
    echoFilter.connect(echoFeedback);
    echoFeedback.connect(delay);
    master.connect(sharedHornCtx.destination);

    const stopAt = now + maxEnd + 0.85;
    oscA.start(now);
    oscB.start(now);
    oscA.stop(stopAt);
    oscB.stop(stopAt);
  } catch {
    // Ignore audio errors when blocked by browser policy
  }
}
