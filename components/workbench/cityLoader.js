// Coordinates concurrent byte-tracked sideloading for the window city and train GLTF bundles.
// Downloaded files are served from in-memory blob URLs so Three.js parses them without a second network request.
import { useSyncExternalStore } from 'react';
import { LoadingManager } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  CITY_MODEL_URL,
  KNOWN_CITY_ASSET_BYTES,
  TRAIN_MODEL_URL,
  extractGltfAssetUrls,
  normalizeAssetUrl,
  sharedCityLoadTracker,
} from './cityLoadProgress.mjs';

export { CITY_MODEL_URL, TRAIN_MODEL_URL };

const cityLoadTracker = sharedCityLoadTracker;
const blobUrls = new Map();
const resolvedModels = new Set();
let bundlePromise = null;
let revokeTimer = null;

function resolveCityBlobUrl(url) {
  return blobUrls.get(normalizeAssetUrl(url)) || url;
}

const cityLoadingManager = new LoadingManager();
cityLoadingManager.setURLModifier(resolveCityBlobUrl);

function revokeAllBlobUrls() {
  for (const [key, objectUrl] of blobUrls.entries()) {
    URL.revokeObjectURL(objectUrl);
    blobUrls.delete(key);
  }
}

function onModelResolved(url) {
  resolvedModels.add(normalizeAssetUrl(url));
  if (resolvedModels.has(CITY_MODEL_URL) && resolvedModels.has(TRAIN_MODEL_URL)) {
    if (revokeTimer !== null) window.clearTimeout(revokeTimer);
    revokeTimer = window.setTimeout(() => {
      revokeTimer = null;
      revokeAllBlobUrls();
    }, 1000);
  }
}

async function fetchAssetWithProgress(url) {
  const key = normalizeAssetUrl(url);
  if (blobUrls.has(key)) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const contentEncoding = response.headers.get('content-encoding');
    const contentLength = Number(response.headers.get('content-length'));
    if (!contentEncoding && Number.isFinite(contentLength) && contentLength > 0) {
      cityLoadTracker.setFileSize(key, contentLength);
    }

    const type = response.headers.get('content-type') || undefined;
    let blob;
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          cityLoadTracker.setBytesLoaded(key, received);
        }
      }
      blob = new Blob(chunks, { type });
    } else {
      blob = await response.blob();
      cityLoadTracker.setBytesLoaded(key, blob.size || KNOWN_CITY_ASSET_BYTES[key] || 0);
    }

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      blobUrls.set(key, URL.createObjectURL(blob));
    }
    return blob;
  } catch {
    return null;
  }
}

export function preloadCityBundle() {
  if (typeof window === 'undefined') return Promise.resolve();
  if (bundlePromise) return bundlePromise;
  bundlePromise = (async () => {
    const manifestUrls = [CITY_MODEL_URL, TRAIN_MODEL_URL];
    const manifestBlobs = await Promise.all(manifestUrls.map(url => fetchAssetWithProgress(url)));
    const dependencyUrls = new Set();

    await Promise.all(
      manifestBlobs.map(async (blob, index) => {
        if (!blob) return;
        try {
          const gltf = JSON.parse(await blob.text());
          for (const dep of extractGltfAssetUrls(manifestUrls[index], gltf)) {
            dependencyUrls.add(dep);
          }
        } catch {
          // Ignore parse issues here; GLTFLoader will surface any real error.
        }
      }),
    );

    if (dependencyUrls.size) {
      await Promise.all([...dependencyUrls].map(url => fetchAssetWithProgress(url)));
    }
  })().catch(() => {});
  return bundlePromise;
}

export function markCityBundleReady() {
  cityLoadTracker.markReady();
}

export function useCityLoadProgress() {
  return useSyncExternalStore(
    cityLoadTracker.subscribe,
    cityLoadTracker.getSnapshot,
    cityLoadTracker.getSnapshot,
  );
}

export class CityGLTFLoader extends GLTFLoader {
  constructor(manager) {
    super(manager || cityLoadingManager);
    this.setMeshoptDecoder(MeshoptDecoder);
  }

  load(url, onLoad, onProgress, onError) {
    preloadCityBundle().finally(() => {
      super.load(
        url,
        gltf => {
          onModelResolved(url);
          onLoad?.(gltf);
        },
        onProgress,
        onError,
      );
    });
  }
}
