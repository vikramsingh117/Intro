// Renders the downloaded 3D bridge model with tapered pole lights, varied car-following traffic,
// headlight flashing, and subtle distant horn audio when vehicles bunch up.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Euler,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { RoomGLTFLoader } from './gltfLoader';
import { buildVehicleGeometries, VEHICLE_PALETTE } from './bridgeVehicles';

export const BRIDGE_MODEL_URL = '/models/bridge/bridge.gltf';

export const DEFAULT_BRIDGE_SETTINGS = {
  visible: true,
  x: 6.0,
  y: -2.2,
  z: -22.0,
  size: 3.2,
  length: 0.7,
  height: 1.7,
  depth: 1.4,
  rotX: 0,
  rotY: 126,
  rotZ: -2,
  illumination: 0.4,
  emissiveColor: '#461f1b',
  tint: '#5d7698',
  roughness: 0.45,
  metalness: 0.7,
  poleLight: 1.6,
  poleColor: '#ffd28a',
  poleCount: 20,
  poleSize: 1.0,
  poleY: 0.54,
  poleZ: 0.06,
  poleSpan: 6.4,
  carLight: 3.65,
  carColor: '#e6d29d',
  tailLight: 1.1,
  tailColor: '#ff3329',
  carCount: 7,
  carSpeed: 2.0,
  carSize: 1.7,
  carY: 0.2,
  carLaneZ: 0.13,
};

const DEG2RAD = Math.PI / 180;

let poleGlowTexture = null;
export function getPoleGlowTexture() {
  if (poleGlowTexture) return poleGlowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 244, 214, 0.9)');
  grad.addColorStop(0.55, 'rgba(255, 210, 140, 0.28)');
  grad.addColorStop(1.0, 'rgba(255, 210, 140, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  poleGlowTexture = new CanvasTexture(canvas);
  poleGlowTexture.colorSpace = SRGBColorSpace;
  return poleGlowTexture;
}

let beamTexture = null;
export function getHeadlightBeamTexture() {
  if (beamTexture) return beamTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 64);

  [-12, 12].forEach((offsetY) => {
    const cy = 32 + offsetY;
    const grad = ctx.createLinearGradient(0, cy, 126, cy);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
    grad.addColorStop(0.25, 'rgba(255, 248, 224, 0.45)');
    grad.addColorStop(0.65, 'rgba(255, 240, 200, 0.14)');
    grad.addColorStop(1.0, 'rgba(255, 240, 200, 0.0)');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, cy - 3);
    ctx.lineTo(126, cy - 18);
    ctx.lineTo(126, cy + 18);
    ctx.lineTo(0, cy + 3);
    ctx.closePath();
    ctx.fill();
  });

  beamTexture = new CanvasTexture(canvas);
  beamTexture.colorSpace = SRGBColorSpace;
  return beamTexture;
}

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

function playDistantDogBarks(muffled = false, volMul = 1, muffleHz = 480) {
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

function playDistantHorn(vehicleType = 0, muffled = false, volMul = 1, muffleHz = 460) {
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

const POINT_VERTEX_SHADER = `
  attribute float aSize;
  uniform float uSize;
  uniform float uScale;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize * aSize * (uScale / max(0.1, -mvPosition.z));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const POINT_FRAGMENT_SHADER = `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    vec4 tex = texture2D(uMap, gl_PointCoord);
    gl_FragColor = vec4(uColor * tex.rgb, tex.a * uOpacity);
  }
`;



const hash01 = (seed) => ((Math.sin(seed * 91.3458) * 47453.5453) % 1 + 1) % 1;

const _carMatrix = new Matrix4();
const _beamMatrix = new Matrix4();
const _carPos = new Vector3();
const _beamPos = new Vector3();
const _carScale = new Vector3();
const _beamScale = new Vector3();
const _quatFwd = new Quaternion();
const _quatRev = new Quaternion().setFromEuler(new Euler(0, Math.PI, 0));

export default function DistantBridge({
  settings = DEFAULT_BRIDGE_SETTINGS,
  year = '2026',
  optimised = false,
  active = false,
  roomMuffled = false,
}) {
  const { scene } = useLoader(RoomGLTFLoader, BRIDGE_MODEL_URL);
  const { invalidate, size: viewportSize } = useThree();

  const model = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new Box3().setFromObject(clone);
    const center = bounds.getCenter(new Vector3());
    const extent = bounds.getSize(new Vector3());
    const maxDim = Math.max(extent.x, extent.y, extent.z) || 1;
    const normScale = 20 / maxDim;
    clone.scale.multiplyScalar(normScale);
    clone.position.sub(center.multiplyScalar(normScale));

    clone.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = false;
      node.receiveShadow = !optimised;
      const cloneMat = (mat) => (mat ? mat.clone() : mat);
      node.material = Array.isArray(node.material) ? node.material.map(cloneMat) : cloneMat(node.material);
    });
    return clone;
  }, [scene, optimised]);

  useEffect(() => () => {
    model.traverse((node) => {
      if (!node.isMesh) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((m) => m?.dispose?.());
    });
  }, [model]);

  useEffect(() => {
    const dayScale = year === '2021' ? 0.15 : 1;
    const emissiveCol = new Color(settings.emissiveColor || DEFAULT_BRIDGE_SETTINGS.emissiveColor);
    const tintCol = new Color(settings.tint || DEFAULT_BRIDGE_SETTINGS.tint);

    model.traverse((node) => {
      if (!node.isMesh) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        if (!mat) return;
        if (mat.color) mat.color.copy(tintCol);
        if (mat.emissive) {
          mat.emissive.copy(emissiveCol);
          mat.emissiveIntensity = (settings.illumination ?? 0.4) * dayScale;
        }
        if (typeof mat.roughness === 'number') mat.roughness = settings.roughness ?? 0.45;
        if (typeof mat.metalness === 'number') mat.metalness = settings.metalness ?? 0.7;
        mat.needsUpdate = true;
      });
    });
    invalidate();
  }, [
    model,
    year,
    settings.illumination,
    settings.emissiveColor,
    settings.tint,
    settings.roughness,
    settings.metalness,
    invalidate,
  ]);

  useEffect(() => {
    invalidate();
  }, [
    settings.visible,
    settings.x,
    settings.y,
    settings.z,
    settings.size,
    settings.length,
    settings.height,
    settings.depth,
    settings.rotX,
    settings.rotY,
    settings.rotZ,
    settings.poleLight,
    settings.poleColor,
    settings.poleCount,
    settings.poleSize,
    settings.poleY,
    settings.poleZ,
    settings.poleSpan,
    settings.carLight,
    settings.carColor,
    settings.tailLight,
    settings.tailColor,
    settings.carCount,
    settings.carSpeed,
    settings.carSize,
    settings.carY,
    settings.carLaneZ,
    invalidate,
  ]);

  // Tapered pole lights (clean bulb points)
  const poleCount = Math.max(2, Math.round(settings.poleCount ?? DEFAULT_BRIDGE_SETTINGS.poleCount));
  const poleY = settings.poleY ?? DEFAULT_BRIDGE_SETTINGS.poleY;
  const poleZ = settings.poleZ ?? DEFAULT_BRIDGE_SETTINGS.poleZ;
  const poleSpan = settings.poleSpan ?? DEFAULT_BRIDGE_SETTINGS.poleSpan;

  const poleGeom = useMemo(() => {
    const positions = [];
    const sizes = [];
    for (let i = 0; i < poleCount; i += 1) {
      const t = poleCount > 1 ? i / (poleCount - 1) : 0.5;
      const px = -poleSpan + t * poleSpan * 2;
      const taper = 1.45 - t * 1.0;
      positions.push(px, poleY, poleZ);
      sizes.push(taper);
      if (poleZ > 0.001) {
        positions.push(px, poleY, -poleZ);
        sizes.push(taper);
      }
    }
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geom.setAttribute('aSize', new BufferAttribute(new Float32Array(sizes), 1));
    return geom;
  }, [poleCount, poleY, poleZ, poleSpan]);

  useEffect(() => () => poleGeom.dispose(), [poleGeom]);

  const glowMap = useMemo(() => (typeof document !== 'undefined' ? getPoleGlowTexture() : null), []);
  const beamMap = useMemo(() => (typeof document !== 'undefined' ? getHeadlightBeamTexture() : null), []);
  const poleIntensity = (settings.poleLight ?? DEFAULT_BRIDGE_SETTINGS.poleLight) * (year === '2021' ? 0.15 : 1);

  const poleMaterial = useMemo(() => {
    if (!glowMap) return null;
    return new ShaderMaterial({
      uniforms: {
        uMap: { value: glowMap },
        uColor: { value: new Color(DEFAULT_BRIDGE_SETTINGS.poleColor) },
        uSize: { value: 1 },
        uScale: { value: 300 },
        uOpacity: { value: 1 },
      },
      vertexShader: POINT_VERTEX_SHADER,
      fragmentShader: POINT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
  }, [glowMap]);

  useEffect(() => () => poleMaterial?.dispose(), [poleMaterial]);

  useEffect(() => {
    if (!poleMaterial) return;
    poleMaterial.uniforms.uColor.value
      .set(settings.poleColor || DEFAULT_BRIDGE_SETTINGS.poleColor)
      .multiplyScalar(Math.max(0, poleIntensity));
    poleMaterial.uniforms.uSize.value = settings.poleSize ?? DEFAULT_BRIDGE_SETTINGS.poleSize;
    poleMaterial.uniforms.uScale.value = (viewportSize.height || 600) * 0.55;
    poleMaterial.uniforms.uOpacity.value = Math.min(1, poleIntensity);
    invalidate();
  }, [poleMaterial, settings.poleColor, settings.poleSize, poleIntensity, viewportSize.height, invalidate]);

  // 6 vehicle types with car-following simulation, headlight flashing, and distant honking
  const carCount = Math.max(1, Math.round(settings.carCount ?? DEFAULT_BRIDGE_SETTINGS.carCount));
  const carY = settings.carY ?? DEFAULT_BRIDGE_SETTINGS.carY;
  const carLaneZ = settings.carLaneZ ?? DEFAULT_BRIDGE_SETTINGS.carLaneZ;
  const carSize = settings.carSize ?? DEFAULT_BRIDGE_SETTINGS.carSize;
  const carSpeed = settings.carSpeed ?? DEFAULT_BRIDGE_SETTINGS.carSpeed;
  const dayMul = year === '2021' ? 0.15 : 1;
  const carIntensity = (settings.carLight ?? DEFAULT_BRIDGE_SETTINGS.carLight) * dayMul;
  const tailIntensity = (settings.tailLight ?? DEFAULT_BRIDGE_SETTINGS.tailLight) * dayMul;

  const vehicleSpecs = useMemo(() => buildVehicleGeometries(), []);
  const bodyRefs = useRef(vehicleSpecs.map(() => null));
  const trimRefs = useRef(vehicleSpecs.map(() => null));
  const glassRefs = useRef(vehicleSpecs.map(() => null));
  const beamsRef = useRef(null);
  const headlightsRef = useRef(null);
  const taillightsRef = useRef(null);
  const simRef = useRef({ cars: [], globalHonkAt: 0 });

  const carMat = useMemo(
    () => new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, emissive: '#1d2532', emissiveIntensity: 0.22, roughness: 0.30, metalness: 0.42 }),
    [],
  );
  const trimMat = useMemo(
    () => new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.45, metalness: 0.35 }),
    [],
  );
  const glassMat = useMemo(
    () => new MeshStandardMaterial({ color: '#334d6e', emissive: '#152438', emissiveIntensity: 0.28, transparent: true, opacity: 0.72, roughness: 0.12, metalness: 0.4, depthWrite: false }),
    [],
  );

  const beamGeom = useMemo(() => {
    const g = new PlaneGeometry(0.58, 0.14);
    g.rotateX(-Math.PI / 2);
    g.translate(0.29, 0.008, 0);
    return g;
  }, []);

  const beamMat = useMemo(() => {
    if (!beamMap) return null;
    return new MeshBasicMaterial({
      map: beamMap,
      color: new Color(DEFAULT_BRIDGE_SETTINGS.carColor),
      transparent: true,
      opacity: 0.85,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
    });
  }, [beamMap]);

  const headlightMat = useMemo(() => {
    if (!glowMap) return null;
    return new ShaderMaterial({
      uniforms: {
        uMap: { value: glowMap },
        uColor: { value: new Color(DEFAULT_BRIDGE_SETTINGS.carColor) },
        uSize: { value: 0.28 },
        uScale: { value: 300 },
        uOpacity: { value: 1 },
      },
      vertexShader: POINT_VERTEX_SHADER,
      fragmentShader: POINT_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
  }, [glowMap]);

  useEffect(() => () => {
    vehicleSpecs.forEach((v) => {
      v.bodyGeom.dispose();
      v.trimGeom.dispose();
      v.glassGeom.dispose();
    });
    carMat.dispose();
    trimMat.dispose();
    glassMat.dispose();
    beamGeom.dispose();
    beamMat?.dispose();
    headlightMat?.dispose();
  }, [vehicleSpecs, carMat, trimMat, glassMat, beamGeom, beamMat, headlightMat]);

  useEffect(() => {
    if (beamMat) {
      beamMat.color
        .set(settings.carColor || DEFAULT_BRIDGE_SETTINGS.carColor)
        .multiplyScalar(Math.max(0, carIntensity * 0.48));
      beamMat.opacity = Math.min(0.95, carIntensity * 0.35);
    }
    if (headlightMat) {
      headlightMat.uniforms.uColor.value
        .set(settings.carColor || DEFAULT_BRIDGE_SETTINGS.carColor)
        .multiplyScalar(Math.max(0, carIntensity));
      headlightMat.uniforms.uSize.value = 0.28 * carSize;
      headlightMat.uniforms.uScale.value = (viewportSize.height || 600) * 0.55;
      headlightMat.uniforms.uOpacity.value = Math.min(1, carIntensity);
    }
    invalidate();
  }, [beamMat, headlightMat, settings.carColor, carIntensity, carSize, viewportSize.height, invalidate]);

  const { carsData, typeCounts } = useMemo(() => {
    const counts = vehicleSpecs.map(() => 0);
    let cursorFwd = 0.04;
    let cursorRev = 0.09;
    const list = Array.from({ length: carCount }, (_, i) => {
      const dir = hash01(i * 3.1 + 1.7) > 0.48 ? 1 : -1;
      const type = Math.floor(hash01(i * 7.3 + 2.1) * vehicleSpecs.length) % vehicleSpecs.length;
      const typeIndex = counts[type];
      counts[type] += 1;

      const clusterGap = hash01(i * 11.7 + 4.3) < 0.38
        ? 0.14 + hash01(i * 19.1) * 0.16
        : 0.055 + hash01(i * 13.3) * 0.055;
      let phase;
      if (dir > 0) {
        phase = cursorFwd % 1;
        cursorFwd += clusterGap;
      } else {
        phase = cursorRev % 1;
        cursorRev += clusterGap;
      }

      const laneJitter = (hash01(i * 23.7) - 0.5) * 0.012;
      const lane = (dir > 0 ? carLaneZ : -carLaneZ) + laneJitter;
      const speedMul = vehicleSpecs[type].speedBias * (0.88 + hash01(i * 29.3) * 0.32);
      const sx = 0.90 + hash01(i * 31.1) * 0.28;
      const sy = 0.92 + hash01(i * 37.7) * 0.22;
      const sz = 0.92 + hash01(i * 41.9) * 0.20;
      const colorHex = VEHICLE_PALETTE[Math.floor(hash01(i * 47.3) * VEHICLE_PALETTE.length)];
      return {
        dir,
        type,
        typeIndex,
        lane,
        pos: phase,
        vel: speedMul,
        speedMul,
        sx,
        sy,
        sz,
        flashTimer: 0,
        flashCooldown: 1 + hash01(i * 53.1) * 3,
        color: new Color(colorHex),
      };
    });
    return { carsData: list, typeCounts: counts };
  }, [carCount, carLaneZ, vehicleSpecs]);

  useEffect(() => {
    simRef.current.cars = carsData.map((c) => ({ ...c }));
    carsData.forEach((car) => {
      const mesh = bodyRefs.current[car.type];
      if (mesh) mesh.setColorAt(car.typeIndex, car.color);
    });
    bodyRefs.current.forEach((mesh) => {
      if (mesh?.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }, [carsData]);

  const headlightGeom = useMemo(() => {
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(new Float32Array(carCount * 2 * 3), 3));
    const sizes = new Float32Array(carCount * 2).fill(1);
    geom.setAttribute('aSize', new BufferAttribute(sizes, 1));
    return geom;
  }, [carCount]);

  const taillightGeom = useMemo(() => {
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(new Float32Array(carCount * 2 * 3), 3));
    return geom;
  }, [carCount]);

  useEffect(() => () => {
    headlightGeom.dispose();
    taillightGeom.dispose();
  }, [headlightGeom, taillightGeom]);

  const taillightColor = useMemo(() => {
    const c = new Color(settings.tailColor || DEFAULT_BRIDGE_SETTINGS.tailColor);
    c.multiplyScalar(Math.max(0, tailIntensity));
    return c;
  }, [settings.tailColor, tailIntensity]);

  const carSpan = Math.min(9.8, poleSpan + 3.0);

  const syncMatrices = () => {
    const spanLen = carSpan * 2;
    const headPosAttr = headlightsRef.current?.geometry?.getAttribute('position');
    const headSizeAttr = headlightsRef.current?.geometry?.getAttribute('aSize');
    const tailAttr = taillightsRef.current?.geometry?.getAttribute('position');
    const beamsMesh = beamsRef.current;

    const invL = 1 / Math.max(0.2, settings.length ?? 1);
    const invH = 1 / Math.max(0.2, settings.height ?? 1);
    const invD = 1 / Math.max(0.2, settings.depth ?? 1);

    simRef.current.cars.forEach((car, i) => {
      const bodyMesh = bodyRefs.current[car.type];
      const trimMesh = trimRefs.current[car.type];
      const glassMesh = glassRefs.current[car.type];
      if (!bodyMesh) return;
      const spec = vehicleSpecs[car.type];
      const x = -carSpan + car.pos * spanLen;
      const quat = car.dir > 0 ? _quatFwd : _quatRev;

      const uSx = car.sx * carSize * invL;
      const uSy = car.sy * carSize * invH;
      const uSz = car.sz * carSize * invD;

      _carPos.set(x, carY, car.lane);
      _carScale.set(uSx, uSy, uSz);
      _carMatrix.compose(_carPos, quat, _carScale);
      bodyMesh.setMatrixAt(car.typeIndex, _carMatrix);
      if (trimMesh) trimMesh.setMatrixAt(car.typeIndex, _carMatrix);
      if (glassMesh) glassMesh.setMatrixAt(car.typeIndex, _carMatrix);

      const frontOffset = spec.halfLen * uSx;
      const lightY = carY + spec.lightY * uSy;
      const spreadZ = spec.spreadZ * uSz;
      const fx = x + car.dir * frontOffset;

      // Double-pulse flash when tailgating a slower car ahead
      const flashPulse = car.flashTimer > 0
        ? (Math.sin(car.flashTimer * 28) > 0 ? 1.85 : 0.75)
        : 1.0;

      if (beamsMesh) {
        _beamPos.set(fx, carY, car.lane);
        _beamScale.set(carSize * invL * (car.flashTimer > 0 ? flashPulse : 1), 1, car.sz * carSize * invD);
        _beamMatrix.compose(_beamPos, quat, _beamScale);
        beamsMesh.setMatrixAt(i, _beamMatrix);
      }

      if (headPosAttr) {
        headPosAttr.setXYZ(i * 2, fx, lightY, car.lane - spreadZ);
        headPosAttr.setXYZ(i * 2 + 1, fx, lightY, car.lane + spreadZ);
      }
      if (headSizeAttr) {
        headSizeAttr.setX(i * 2, flashPulse);
        headSizeAttr.setX(i * 2 + 1, flashPulse);
      }
      if (tailAttr) {
        const rx = x - car.dir * frontOffset;
        tailAttr.setXYZ(i * 2, rx, lightY, car.lane - spreadZ);
        tailAttr.setXYZ(i * 2 + 1, rx, lightY, car.lane + spreadZ);
      }
    });

    [bodyRefs, trimRefs, glassRefs].forEach((groupRef) => {
      groupRef.current.forEach((mesh) => {
        if (mesh) mesh.instanceMatrix.needsUpdate = true;
      });
    });
    if (beamsMesh) beamsMesh.instanceMatrix.needsUpdate = true;
    if (headPosAttr) headPosAttr.needsUpdate = true;
    if (headSizeAttr) headSizeAttr.needsUpdate = true;
    if (tailAttr) tailAttr.needsUpdate = true;
  };

  useEffect(() => {
    syncMatrices();
    invalidate();
  });

  const hornIntervalMs = 5500;
  const dogIntervalSec = 10.5;
  const dogOutsideIntervalSec = 9.5;

  useEffect(() => {
    if (!roomMuffled || settings.visible === false || carSpeed <= 0) return undefined;
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        const cars = simRef.current.cars;
        const pick = cars.length ? cars[Math.floor(Math.random() * cars.length)].type : 0;
        playDistantHorn(pick, true, 1.3, 440);
      }
    }, hornIntervalMs);
    return () => window.clearInterval(timer);
  }, [roomMuffled, settings.visible, carSpeed, hornIntervalMs]);

  useEffect(() => {
    if ((!active && !roomMuffled) || settings.visible === false) return undefined;
    let timer = null;
    const isMuffled = !active;
    const scheduleNext = () => {
      const baseMs = (isMuffled ? dogIntervalSec : dogOutsideIntervalSec) * 1000;
      const delayMs = baseMs * (0.75 + Math.random() * 0.5);
      timer = window.setTimeout(() => {
        if (!document.hidden) {
          const vol = isMuffled ? 0.15 : 0.2;
          playDistantDogBarks(isMuffled, vol, 260);
        }
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [active, roomMuffled, settings.visible, dogIntervalSec, dogOutsideIntervalSec]);

  useFrame((state, delta) => {
    if (!active || settings.visible === false || carSpeed <= 0) return;
    const dt = Math.min(delta, 0.05);
    const cars = simRef.current.cars;
    if (!cars.length) return;

    const spanLen = carSpan * 2;
    const invL = 1 / Math.max(0.2, settings.length ?? 1);
    const baseRate = carSpeed * 0.045;
    const nowSec = state.clock.elapsedTime;

    // Car-following per lane so faster cars trail slower ones, flash headlights, and honk
    [1, -1].forEach((dir) => {
      const laneCars = cars.filter((c) => c.dir === dir);
      if (!laneCars.length) return;
      laneCars.sort((a, b) => (dir > 0 ? a.pos - b.pos : b.pos - a.pos));

      for (let k = 0; k < laneCars.length; k += 1) {
        const car = laneCars[k];
        const ahead = laneCars[(k + 1) % laneCars.length];
        car.flashTimer = Math.max(0, car.flashTimer - dt);
        car.flashCooldown = Math.max(0, car.flashCooldown - dt);

        if (laneCars.length > 1) {
          const rawGap = dir > 0 ? ahead.pos - car.pos : car.pos - ahead.pos;
          const gap = ((rawGap % 1) + 1) % 1 || 1;
          const myLen = vehicleSpecs[car.type].halfLen * car.sx * carSize * invL;
          const aheadLen = vehicleSpecs[ahead.type].halfLen * ahead.sx * carSize * invL;
          const minGap = (myLen + aheadLen + 0.09 * carSize * invL) / spanLen;

          if (gap < minGap * 2.4) {
            const targetVel = gap < minGap * 1.15 ? Math.min(ahead.vel * 0.85, car.speedMul) : ahead.vel;
            car.vel += (targetVel - car.vel) * Math.min(1, dt * 6);
            const closeFlash = (car.speedMul > ahead.vel * 1.03 && gap < minGap * 2.15) || gap < minGap * 1.75;
            if (closeFlash && car.flashCooldown <= 0) {
              car.flashTimer = 0.55;
              car.flashCooldown = 3.5 + hash01(nowSec * 13.7 + k) * 3.0;
              if (nowSec - simRef.current.globalHonkAt > 3.0) {
                simRef.current.globalHonkAt = nowSec;
                playDistantHorn(car.type, false, 1.3, 440);
              }
            }
          } else {
            car.vel += (car.speedMul - car.vel) * Math.min(1, dt * 2.5);
          }

          const step = car.vel * baseRate * dt;
          const clampedStep = Math.min(step, Math.max(0, gap - minGap));
          car.pos = ((car.pos + dir * clampedStep) % 1 + 1) % 1;
        } else {
          car.pos = ((car.pos + dir * car.speedMul * baseRate * dt) % 1 + 1) % 1;
        }
      }
    });

    syncMatrices();
    invalidate();
  });

  const size = settings.size ?? 1;
  return (
    <group
      visible={settings.visible !== false}
      position={[settings.x ?? 0, settings.y ?? 0, settings.z ?? -22]}
      rotation={[(settings.rotX ?? 0) * DEG2RAD, (settings.rotY ?? 0) * DEG2RAD, (settings.rotZ ?? 0) * DEG2RAD]}
      scale={[size * (settings.length ?? 1), size * (settings.height ?? 1), size * (settings.depth ?? 1)]}
    >
      <primitive object={model} />
      {poleIntensity > 0.01 && poleMaterial && (
        <points geometry={poleGeom} material={poleMaterial} raycast={() => null} />
      )}
      {vehicleSpecs.map((spec, idx) => (
        typeCounts[idx] > 0 && (
          <group key={`veh-${idx}-${typeCounts[idx]}`}>
            <instancedMesh
              ref={(el) => { bodyRefs.current[idx] = el; }}
              args={[spec.bodyGeom, carMat, typeCounts[idx]]}
              frustumCulled={false}
              raycast={() => null}
            />
            <instancedMesh
              ref={(el) => { trimRefs.current[idx] = el; }}
              args={[spec.trimGeom, trimMat, typeCounts[idx]]}
              frustumCulled={false}
              raycast={() => null}
            />
            <instancedMesh
              ref={(el) => { glassRefs.current[idx] = el; }}
              args={[spec.glassGeom, glassMat, typeCounts[idx]]}
              frustumCulled={false}
              raycast={() => null}
            />
          </group>
        )
      ))}
      {carIntensity > 0.01 && beamMat && (
        <instancedMesh
          key={`beams-${carCount}`}
          ref={beamsRef}
          args={[beamGeom, beamMat, carCount]}
          frustumCulled={false}
          raycast={() => null}
        />
      )}
      {carIntensity > 0.01 && headlightMat && (
        <points
          ref={headlightsRef}
          geometry={headlightGeom}
          material={headlightMat}
          frustumCulled={false}
          raycast={() => null}
        />
      )}
      {tailIntensity > 0.01 && glowMap && (
        <points ref={taillightsRef} geometry={taillightGeom} frustumCulled={false} raycast={() => null}>
          <pointsMaterial
            map={glowMap}
            color={taillightColor}
            size={0.26 * carSize}
            sizeAttenuation
            transparent
            opacity={Math.min(1, tailIntensity)}
            blending={AdditiveBlending}
            depthWrite={false}
            toneMapped={false}
          />
        </points>
      )}
    </group>
  );
}
