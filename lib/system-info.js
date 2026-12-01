// Samples local browser, display, storage, network, performance, and WebGL diagnostics on demand.
// Shared by Task Manager and opt-in "What do you know about me?" assistant queries without persisting diagnostics to analytics.

export const unavailable = 'Not exposed';
let cachedGraphics = null;
let memoryMeasurement = null;

export const formatBytes = value => Number.isFinite(value)
  ? value < 1024 ? `${value} B`
    : value < 1024 ** 2 ? `${(value / 1024).toFixed(1)} KB`
      : value < 1024 ** 3 ? `${(value / 1024 ** 2).toFixed(1)} MB`
        : `${(value / 1024 ** 3).toFixed(2)} GB`
  : unavailable;

export const formatMs = value => Number.isFinite(value) && value > 0 ? `${Math.round(value)} ms` : unavailable;
export const yesNo = value => value === undefined ? unavailable : value ? 'Yes' : 'No';

export function browserName() {
  const brands = navigator.userAgentData?.brands?.filter(item => !item.brand.includes('Not')) || [];
  if (brands.length) return brands.map(item => `${item.brand} ${item.version}`).join(' · ');
  const match = navigator.userAgent.match(/(Firefox|Edg|Chrome|Safari)\/?\s?(\d+)?/);
  return match ? `${match[1]} ${match[2] || ''}`.trim() : navigator.userAgent;
}

function storageBytes(storage) {
  try {
    return Array.from({ length: storage.length }, (_, index) => storage.key(index))
      .reduce((total, key) => total + (key?.length || 0) + (storage.getItem(key)?.length || 0), 0) * 2;
  } catch {
    return null;
  }
}

function storageSummary(storage) {
  try { return `${storage.length} keys · ~${formatBytes(storageBytes(storage))}`; } catch { return unavailable; }
}

function browserStorage(name) {
  try { return storageSummary(window[name]); } catch { return unavailable; }
}

function webglInfo() {
  if (cachedGraphics) return cachedGraphics;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { powerPreference: 'high-performance' }) || canvas.getContext('webgl');
  if (!gl) { cachedGraphics = { api: 'Unavailable' }; return cachedGraphics; }
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const result = {
    api: typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? 'WebGL 2' : 'WebGL 1',
    renderer: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    vendor: debug ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
    texture: `${gl.getParameter(gl.MAX_TEXTURE_SIZE).toLocaleString()} px`,
    renderbuffer: `${gl.getParameter(gl.MAX_RENDERBUFFER_SIZE).toLocaleString()} px`,
    textureUnits: gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS),
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  cachedGraphics = result;
  return cachedGraphics;
}

function sampleFps(duration = 700) {
  if (document.hidden) return Promise.resolve(null);
  return new Promise(resolve => {
    let start = null;
    let frames = 0;
    const frame = now => {
      if (start === null) start = now;
      frames += 1;
      const elapsed = now - start;
      if (elapsed >= duration) resolve(frames * 1000 / elapsed);
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

function browserCapabilities() {
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const pointer = matchMedia('(pointer:coarse)').matches ? 'Coarse / touch' : matchMedia('(pointer:fine)').matches ? 'Fine / mouse' : 'Unknown';
  const contrast = matchMedia('(prefers-contrast:more)').matches ? 'More' : matchMedia('(prefers-contrast:less)').matches ? 'Less' : 'Default';
  const gl = webglInfo();
  return {
    browser: browserName(),
    platform: navigator.userAgentData?.platform || navigator.platform || unavailable,
    language: navigator.languages?.join(', ') || navigator.language || unavailable,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || unavailable,
    cores: navigator.hardwareConcurrency || unavailable,
    memory: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : unavailable,
    touchPoints: navigator.maxTouchPoints || 0,
    pointer,
    viewport: `${window.innerWidth} × ${window.innerHeight} CSS px`,
    screen: `${screen.width} × ${screen.height} CSS px`,
    pixelRatio: `${window.devicePixelRatio}×`,
    colorDepth: `${screen.colorDepth}-bit`,
    orientation: screen.orientation?.type || unavailable,
    reducedMotion: yesNo(matchMedia('(prefers-reduced-motion:reduce)').matches),
    colorScheme: matchMedia('(prefers-color-scheme:dark)').matches ? 'Dark' : 'Light',
    contrast,
    online: navigator.onLine ? 'Online' : 'Offline',
    effectiveType: connection?.effectiveType?.toUpperCase() || unavailable,
    downlink: Number.isFinite(connection?.downlink) ? `~${connection.downlink} Mbps` : unavailable,
    rtt: Number.isFinite(connection?.rtt) ? `~${connection.rtt} ms` : unavailable,
    saveData: connection ? yesNo(connection.saveData) : unavailable,
    localStorage: browserStorage('localStorage'),
    sessionStorage: browserStorage('sessionStorage'),
    gl,
  };
}

export async function collectSystemInformation() {
  if (window.crossOriginIsolated && performance.measureUserAgentSpecificMemory && !memoryMeasurement) {
    memoryMeasurement = performance.measureUserAgentSpecificMemory().catch(() => null);
  }
  const [storage, persistent, fps, memory] = await Promise.all([
    navigator.storage?.estimate?.().catch(() => null),
    navigator.storage?.persisted?.().catch(() => null),
    sampleFps(),
    memoryMeasurement || Promise.resolve(null),
  ]);
  const caps = browserCapabilities();
  const navigation = performance.getEntriesByType('navigation')[0];
  const resources = performance.getEntriesByType('resource');
  const transferred = resources.reduce((total, item) => total + (item.transferSize || 0), 0);
  const heap = performance.memory;
  const details = storage?.usageDetails
    ? Object.entries(storage.usageDetails).map(([name, value]) => [name.replace(/([A-Z])/g, ' $1'), formatBytes(value)])
    : [];

  return {
    capturedAt: new Date(),
    summary: [
      { label: 'Origin storage', value: formatBytes(storage?.usage), detail: storage?.quota ? `${((storage.usage || 0) / storage.quota * 100).toFixed(2)}% of ${formatBytes(storage.quota)}` : 'Estimated across this site' },
      { label: 'Live frame rate', value: Number.isFinite(fps) ? `${Math.round(fps)} FPS` : unavailable, detail: 'Short foreground sample' },
      { label: 'Logical processors', value: caps.cores, detail: navigator.deviceMemory ? `~${navigator.deviceMemory} GB device memory` : 'Memory estimate unavailable' },
      { label: 'Connection', value: navigator.onLine ? (caps.effectiveType !== unavailable ? caps.effectiveType : 'Online') : 'Offline', detail: caps.rtt !== unavailable ? `${caps.rtt} RTT` : 'Browser-reported state' },
    ],
    sections: [
      { title: 'Browser & device', icon: '▣', rows: [
        ['Browser', caps.browser], ['Platform', caps.platform], ['Language', caps.language], ['Time zone', caps.timeZone],
        ['Logical processors', caps.cores], ['Approx. device memory', caps.memory], ['Touch points', caps.touchPoints], ['Primary pointer', caps.pointer],
      ] },
      { title: 'Display', icon: '▤', rows: [
        ['Viewport', caps.viewport], ['Screen', caps.screen], ['Device pixel ratio', caps.pixelRatio], ['Color depth', caps.colorDepth],
        ['Orientation', caps.orientation], ['Reduced motion', caps.reducedMotion], ['Color scheme', caps.colorScheme], ['Contrast preference', caps.contrast],
      ] },
      { title: 'Storage', icon: '◫', note: 'Origin-wide estimate, not this tab. Values may be rounded by the browser.', rows: [
        ['Used by this origin', formatBytes(storage?.usage)], ['Estimated quota', formatBytes(storage?.quota)], ['Persistent storage', persistent === null ? unavailable : yesNo(persistent)],
        ['localStorage', caps.localStorage], ['sessionStorage', caps.sessionStorage], ...details,
      ] },
      { title: 'Network', icon: '⌁', rows: [
        ['Status', caps.online], ['Effective type', caps.effectiveType], ['Downlink', caps.downlink], ['Round-trip time', caps.rtt], ['Data saver', caps.saveData],
      ] },
      { title: 'Page performance', icon: '⌁', note: 'Resource transfer excludes cached or cross-origin bytes the browser withholds.', rows: [
        ['Navigation', navigation?.type || unavailable], ['DOM ready', formatMs(navigation?.domContentLoadedEventEnd)], ['Window loaded', formatMs(navigation?.loadEventEnd)],
        ['Resources observed', resources.length], ['Transferred this load', formatBytes(transferred)], ['Live frame sample', Number.isFinite(fps) ? `${fps.toFixed(1)} FPS` : unavailable],
        ['JS heap used', heap ? formatBytes(heap.usedJSHeapSize) : unavailable], ['App memory estimate', memory ? formatBytes(memory.bytes) : unavailable], ['Cross-origin isolated', yesNo(window.crossOriginIsolated)],
      ] },
      { title: 'Graphics', icon: '◇', rows: [
        ['API', caps.gl.api], ['Renderer', caps.gl.renderer || unavailable], ['Vendor', caps.gl.vendor || unavailable],
        ['Maximum texture', caps.gl.texture || unavailable], ['Maximum renderbuffer', caps.gl.renderbuffer || unavailable], ['Texture units', caps.gl.textureUnits ?? unavailable],
      ] },
    ],
  };
}

// Lightweight snapshot for chat without waiting on the 700ms FPS sample.
export async function collectVisitorDeviceInfo() {
  if (typeof window === 'undefined') return null;
  const storage = await navigator.storage?.estimate?.().catch(() => null);
  const caps = browserCapabilities();
  return {
    browser: caps.browser,
    platform: caps.platform,
    language: caps.language,
    timeZone: caps.timeZone,
    cores: String(caps.cores),
    memory: caps.memory,
    pointer: caps.pointer,
    touchPoints: String(caps.touchPoints),
    viewport: caps.viewport,
    screen: caps.screen,
    pixelRatio: caps.pixelRatio,
    colorScheme: caps.colorScheme,
    reducedMotion: caps.reducedMotion,
    online: caps.online,
    effectiveType: caps.effectiveType,
    downlink: caps.downlink,
    rtt: caps.rtt,
    saveData: caps.saveData,
    storageUsed: formatBytes(storage?.usage),
    storageQuota: formatBytes(storage?.quota),
    localStorage: caps.localStorage,
    gpuRenderer: caps.gl.renderer || unavailable,
    gpuVendor: caps.gl.vendor || unavailable,
    currentPath: window.location?.pathname || '',
  };
}
