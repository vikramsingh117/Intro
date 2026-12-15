// Renders subtle drifting dust motes hovering around the floor plant in the room corner.
// Pauses automatically when an overlay is focused or reduced motion / optimised mode is active.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, SRGBColorSpace } from 'three';

let cachedMoteTexture = null;
function getMoteTexture() {
  if (cachedMoteTexture) return cachedMoteTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(225, 248, 232, 1)');
  grad.addColorStop(0.45, 'rgba(195, 235, 208, 0.45)');
  grad.addColorStop(1, 'rgba(195, 235, 208, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  cachedMoteTexture = texture;
  return texture;
}

const PLANT_X = -6.65;
const PLANT_Z = 0.2;
const TOTAL_COUNT = 36;

const MOTE_SPECS = Array.from({ length: TOTAL_COUNT }, (_, i) => {
  const hash = (n) => ((Math.sin((i + 1) * 19.37 + n * 73.19) * 43758.5453) % 1 + 1) % 1;
  const angle = hash(1) * Math.PI * 2;
  const radius = 0.3 + hash(2) * 1.35;
  return {
    baseX: PLANT_X + Math.cos(angle) * radius,
    baseY: -3.5 + hash(3) * 3.1,
    baseZ: PLANT_Z + Math.sin(angle) * radius,
    speedY: 0.035 + hash(4) * 0.045,
    swayAmp: 0.05 + hash(5) * 0.07,
    phase: hash(6) * Math.PI * 2,
  };
});

export default function DustMotes({ visible = true, paused = false, reduced = false, optimised = false }) {
  const pointsRef = useRef(null);
  const { invalidate } = useThree();
  const timeRef = useRef(0);

  const { geometry, basePositions } = useMemo(() => {
    const positions = new Float32Array(TOTAL_COUNT * 3);
    MOTE_SPECS.forEach((m, i) => {
      positions[i * 3] = m.baseX;
      positions[i * 3 + 1] = m.baseY;
      positions[i * 3 + 2] = m.baseZ;
    });
    const geom = new BufferGeometry();
    geom.setAttribute('position', new BufferAttribute(positions, 3));
    return { geometry: geom, basePositions: new Float32Array(positions) };
  }, []);

  const texture = useMemo(() => (typeof document !== 'undefined' ? getMoteTexture() : null), []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useEffect(() => {
    if (visible && !paused && !reduced && !optimised) invalidate();
  }, [visible, paused, reduced, optimised, invalidate]);

  useFrame((state, delta) => {
    if (!visible || paused || reduced || optimised || !pointsRef.current) return;
    const dt = Math.min(delta, 0.05);
    timeRef.current += dt;
    const t = timeRef.current;
    const attr = geometry.getAttribute('position');
    const arr = attr.array;
    for (let i = 0; i < TOTAL_COUNT; i++) {
      const m = MOTE_SPECS[i];
      const drift = (t * m.speedY + m.phase) % 1.4;
      arr[i * 3] = basePositions[i * 3] + Math.sin(t * 0.7 + m.phase) * m.swayAmp;
      arr[i * 3 + 1] = basePositions[i * 3 + 1] + drift * 0.35;
      arr[i * 3 + 2] = basePositions[i * 3 + 2] + Math.cos(t * 0.55 + m.phase) * m.swayAmp;
    }
    attr.needsUpdate = true;
    state.invalidate();
  });

  if (!visible || reduced || optimised || !texture) return null;

  return (
    <points ref={pointsRef} geometry={geometry} raycast={() => null} frustumCulled={false}>
      <pointsMaterial
        map={texture}
        size={0.08}
        sizeAttenuation
        transparent
        opacity={0.45}
        depthWrite={false}
        blending={AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
}
