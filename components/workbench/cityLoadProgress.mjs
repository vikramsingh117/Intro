// Tracks byte-level download progress and shutter kinematics for the sideloaded window city and trains.
// Pure helpers here allow unit tests to verify asset extraction, monotonic progress, and shutter motion without WebGL.
export const CITY_MODEL_URL = '/models/city/optimized.gltf';
export const TRAIN_MODEL_URL = '/models/train/optimized.gltf';
export const CITY_DOWNLOAD_WEIGHT = 0.94;

export const KNOWN_CITY_ASSET_BYTES = {
  '/models/city/optimized.gltf': 7950,
  '/models/city/optimized.bin': 87504,
  '/models/city/optimized/Background_Night_Buildings_baseColor.webp': 228856,
  '/models/city/optimized/Background_Night_Buildings_clearcoat.webp': 76432,
  '/models/city/optimized/Background_Night_Buildings_emissive.webp': 225198,
  '/models/city/optimized/Background_Night_Buildings_metallicRoughness.webp': 122974,
  '/models/city/optimized/Background_Night_Buildings_normal.webp': 220768,
  '/models/train/optimized.gltf': 12156,
  '/models/train/optimized.bin': 560656,
  '/models/train/optimized/material_baseColor.webp': 124092,
};

export const WINDOW_CENTER_X = -3.3;

export const SHUTTER_DIMENSIONS = {
  centerX: WINDOW_CENTER_X,
  z: -3.24,
  width: 3.26,
  bottomY: -0.51,
  cassetteBottomY: 3.55,
  cassetteCenterY: 3.63,
  cassetteHeight: 0.16,
  slatCount: 18,
  slatHeight: 0.235,
  railHeight: 0.09,
};

const SHUTTER_SPAN = SHUTTER_DIMENSIONS.cassetteBottomY - SHUTTER_DIMENSIONS.bottomY;
const SLAT_PITCH = SHUTTER_SPAN / SHUTTER_DIMENSIONS.slatCount;
const SHUTTER_TRAVEL = SHUTTER_SPAN + Math.max(0, (SHUTTER_DIMENSIONS.slatHeight - SLAT_PITCH) * 0.5) + 0.01;

export function normalizeAssetUrl(url) {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('data:') || url.startsWith('blob:')) return url;
  try {
    return new URL(url, 'https://local.invalid').pathname;
  } catch {
    return url;
  }
}

export function extractGltfAssetUrls(gltfUrl, gltf) {
  if (!gltf || typeof gltf !== 'object') return [];
  const baseUrl = normalizeAssetUrl(gltfUrl);
  const refs = [
    ...(Array.isArray(gltf.buffers) ? gltf.buffers.map(item => item?.uri) : []),
    ...(Array.isArray(gltf.images) ? gltf.images.map(item => item?.uri) : []),
  ];
  const resolved = new Set();
  for (const uri of refs) {
    if (!uri || typeof uri !== 'string' || uri.startsWith('data:')) continue;
    try {
      resolved.add(new URL(uri, `https://local.invalid${baseUrl}`).pathname);
    } catch {
      // Ignore malformed URIs; the underlying GLTFLoader will handle or report them.
    }
  }
  return [...resolved];
}

export function createCityLoadTracker(initialSizes = KNOWN_CITY_ASSET_BYTES) {
  const totals = new Map(
    Object.entries(initialSizes).map(([url, size]) => [normalizeAssetUrl(url), Math.max(0, Number(size) || 0)]),
  );
  const loaded = new Map();
  const listeners = new Set();

  let snapshot = buildSnapshot(0, 0, false);

  function buildSnapshot(prevProgress, prevDownload, ready) {
    let totalBytes = 0;
    let loadedBytes = 0;
    for (const [url, size] of totals.entries()) {
      totalBytes += size;
      loadedBytes += Math.min(size, loaded.get(url) || 0);
    }
    const rawDownload = totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : 0;
    const downloadProgress = ready ? 1 : Math.max(prevDownload, rawDownload);
    const progress = ready ? 1 : Math.max(prevProgress, downloadProgress * CITY_DOWNLOAD_WEIGHT);
    return { progress, downloadProgress, loadedBytes, totalBytes, ready };
  }

  function recompute(forceReady = snapshot.ready) {
    const next = buildSnapshot(snapshot.progress, snapshot.downloadProgress, forceReady);
    if (
      next.progress === snapshot.progress &&
      next.downloadProgress === snapshot.downloadProgress &&
      next.loadedBytes === snapshot.loadedBytes &&
      next.totalBytes === snapshot.totalBytes &&
      next.ready === snapshot.ready
    ) {
      return;
    }
    snapshot = next;
    listeners.forEach(listener => listener());
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setFileSize(url, bytes) {
      const key = normalizeAssetUrl(url);
      const size = Math.max(0, Number(bytes) || 0);
      if (!key || !size) return;
      if (totals.get(key) === size) return;
      totals.set(key, size);
      recompute();
    },
    setBytesLoaded(url, bytes) {
      const key = normalizeAssetUrl(url);
      if (!key) return;
      const value = Math.max(0, Number(bytes) || 0);
      const known = totals.get(key) || 0;
      if (value > known) totals.set(key, value);
      if (loaded.get(key) === value) return;
      loaded.set(key, value);
      recompute();
    },
    markReady() {
      for (const [url, size] of totals.entries()) {
        loaded.set(url, size);
      }
      recompute(true);
    },
  };
}

export const sharedCityLoadTracker = createCityLoadTracker();

export function stepShutterOpen(current, target, delta, reduced = false) {
  const clampedTarget = Math.max(0, Math.min(1, target));
  const clampedCurrent = Math.max(0, Math.min(1, current));
  if (reduced) return clampedTarget;
  const dt = Math.min(Math.max(delta || 0, 0), 0.05);
  const diff = clampedTarget - clampedCurrent;
  if (Math.abs(diff) <= 0.0005) return clampedTarget;
  // Cap maximum opening velocity so fast bursts still glide smoothly open.
  const easedStep = Math.abs(diff) * (1 - Math.exp(-dt * 4.8));
  const minStep = Math.min(Math.abs(diff), dt * 0.16);
  const maxStep = dt * 0.92;
  const step = Math.min(Math.abs(diff), Math.min(maxStep, Math.max(minStep, easedStep)));
  return clampedCurrent + Math.sign(diff) * step;
}

export function computeShutterSlatLayout(open, index) {
  const clampedOpen = Math.max(0, Math.min(1, open));
  const travel = SHUTTER_TRAVEL * clampedOpen;
  const closedCenterY = SHUTTER_DIMENSIONS.bottomY + (index + 0.5) * SLAT_PITCH;
  const y = closedCenterY + travel;
  const halfH = SHUTTER_DIMENSIONS.slatHeight * 0.5;
  const slatBottom = y - halfH;
  const slatTop = y + halfH;
  const clipTop = SHUTTER_DIMENSIONS.cassetteBottomY;

  if (slatBottom >= clipTop - 0.002) {
    return { visible: false, y: clipTop, scaleY: 0 };
  }
  if (slatTop > clipTop) {
    const visibleHeight = Math.max(0.001, clipTop - slatBottom);
    return {
      visible: true,
      y: slatBottom + visibleHeight * 0.5,
      scaleY: visibleHeight / SHUTTER_DIMENSIONS.slatHeight,
    };
  }
  return { visible: true, y, scaleY: 1 };
}

export function computeShutterBottomRail(open) {
  const clampedOpen = Math.max(0, Math.min(1, open));
  const travel = SHUTTER_TRAVEL * clampedOpen;
  const halfRail = SHUTTER_DIMENSIONS.railHeight * 0.5;
  const y = SHUTTER_DIMENSIONS.bottomY + halfRail + travel;
  const railBottom = y - halfRail;
  const clipTop = SHUTTER_DIMENSIONS.cassetteBottomY;
  if (railBottom >= clipTop - 0.004 || clampedOpen >= 0.996) {
    return { visible: false, y: clipTop };
  }
  return { visible: true, y: Math.min(y, clipTop - halfRail * 0.25) };
}
