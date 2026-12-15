// Non-interactable distant horizon haze and left-side far-skyline silhouettes
// with rooftop beacon masts placed behind CityExterior without covering existing moon/stars.
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  Matrix4,
  SRGBColorSpace,
  Vector3,
} from 'three';

const skyTextureCache = new Map();
let beaconTexture = null;

function getBeaconTexture() {
  if (beaconTexture) return beaconTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.2, 'rgba(255, 110, 95, 0.95)');
  grad.addColorStop(0.55, 'rgba(255, 50, 40, 0.35)');
  grad.addColorStop(1.0, 'rgba(255, 40, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  beaconTexture = new CanvasTexture(canvas);
  beaconTexture.colorSpace = SRGBColorSpace;
  return beaconTexture;
}

function getHorizonTexture(year) {
  if (skyTextureCache.has(year)) return skyTextureCache.get(year);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Transparent at the top so existing 3D moon & stars remain untouched; soft horizon haze at bottom
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (year === '2021') {
    grad.addColorStop(0.0, 'rgba(154, 184, 183, 0)');
    grad.addColorStop(0.55, 'rgba(213, 214, 190, 0.35)');
    grad.addColorStop(1.0, 'rgba(227, 207, 169, 0.85)');
  } else if (year === '2025') {
    grad.addColorStop(0.0, 'rgba(39, 58, 66, 0)');
    grad.addColorStop(0.55, 'rgba(59, 78, 84, 0.45)');
    grad.addColorStop(1.0, 'rgba(73, 90, 92, 0.85)');
  } else {
    grad.addColorStop(0.0, 'rgba(14, 23, 36, 0)');
    grad.addColorStop(0.55, 'rgba(25, 37, 54, 0.35)');
    grad.addColorStop(0.82, 'rgba(43, 48, 64, 0.65)');
    grad.addColorStop(1.0, 'rgba(62, 51, 53, 0.88)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  skyTextureCache.set(year, texture);
  return texture;
}

const MAST_HEIGHT = 1.85;

// Keep only a small cluster of distant hazy skyscrapers on the left side
const FAR_TOWERS = Array.from({ length: 9 }, (_, i) => {
  const hash = (n) => ((Math.sin((i + 1) * 31.7 + n * 57.3) * 43758.5453) % 1 + 1) % 1;
  const x = -30 + i * 2.1 + (hash(1) - 0.5) * 0.9;
  const height = 7 + hash(2) * 14 + (i % 4 === 0 ? 5 : 0);
  const width = 1.6 + hash(3) * 2.2;
  const depth = 1.6 + hash(4) * 2.0;
  const zOffset = -28 - hash(5) * 12;
  return {
    x,
    y: height * 0.5 - 8.5,
    z: zOffset,
    w: width,
    h: height,
    d: depth,
    shade: 0.8 + hash(6) * 0.35,
    hasBeacon: height > 13.5,
  };
});

const BEACON_TOWERS = FAR_TOWERS.filter((t) => t.hasBeacon);

const _mat = new Matrix4();
const _pos = new Vector3();
const _col = new Color();

export default function CityBackdrop({ year = '2026' }) {
  const towersRef = useRef(null);
  const mastsRef = useRef(null);
  const horizonTexture = useMemo(() => (typeof document !== 'undefined' ? getHorizonTexture(year) : null), [year]);
  const beaconMap = useMemo(() => (typeof document !== 'undefined' ? getBeaconTexture() : null), []);
  const beaconColor = useMemo(() => new Color('#ff3b30').multiplyScalar(year === '2026' ? 2.8 : 1.6), [year]);

  const towerBaseColor = year === '2021' ? '#8ba2a1' : year === '2025' ? '#1f2c33' : '#090e17';

  useLayoutEffect(() => {
    const mesh = towersRef.current;
    if (mesh) {
      const base = new Color(towerBaseColor);
      FAR_TOWERS.forEach((t, i) => {
        _pos.set(t.x, t.y, t.z);
        _mat.makeScale(t.w, t.h, t.d);
        _mat.setPosition(_pos);
        mesh.setMatrixAt(i, _mat);
        _col.copy(base).multiplyScalar(t.shade);
        mesh.setColorAt(i, _col);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    const masts = mastsRef.current;
    if (masts) {
      BEACON_TOWERS.forEach((t, i) => {
        _pos.set(t.x, t.y + t.h * 0.5 + MAST_HEIGHT * 0.5, t.z);
        _mat.makeScale(0.08, MAST_HEIGHT, 0.08);
        _mat.setPosition(_pos);
        masts.setMatrixAt(i, _mat);
      });
      masts.instanceMatrix.needsUpdate = true;
    }
  }, [towerBaseColor]);

  // Distant window lights & rooftop beacon tips on the left-side far towers
  const { lightsGeom, beaconsGeom } = useMemo(() => {
    const lightPositions = [];
    const lightColors = [];
    const beaconPositions = [];
    const warm = new Color('#ffd996');
    const cool = new Color('#9ed6e6');

    FAR_TOWERS.forEach((t, ti) => {
      const hash = (n) => ((Math.sin((ti + 1) * 17.3 + n * 41.9) * 29431.7) % 1 + 1) % 1;
      const count = 3 + Math.floor(hash(1) * 4);
      for (let j = 0; j < count; j++) {
        const lx = t.x + (hash(j * 3 + 2) - 0.5) * t.w * 0.72;
        const ly = t.y + (hash(j * 3 + 3) - 0.5) * t.h * 0.78;
        const lz = t.z + t.d * 0.52;
        lightPositions.push(lx, ly, lz);
        const c = hash(j * 3 + 4) > 0.35 ? warm : cool;
        lightColors.push(c.r, c.g, c.b);
      }
      if (t.hasBeacon) {
        beaconPositions.push(t.x, t.y + t.h * 0.5 + MAST_HEIGHT + 0.05, t.z);
      }
    });

    const lg = new BufferGeometry();
    lg.setAttribute('position', new BufferAttribute(new Float32Array(lightPositions), 3));
    lg.setAttribute('color', new BufferAttribute(new Float32Array(lightColors), 3));

    const bg = new BufferGeometry();
    bg.setAttribute('position', new BufferAttribute(new Float32Array(beaconPositions), 3));

    return { lightsGeom: lg, beaconsGeom: bg };
  }, []);

  if (!horizonTexture) return null;

  return (
    <group position={[0, 1.4, 0]} rotation={[0, 0.62, 0]}>
      {/* Transparent-top horizon haze plane behind stars & towers */}
      <mesh position={[0, 3.5, -48]} renderOrder={-2} raycast={() => null}>
        <planeGeometry args={[120, 56]} />
        <meshBasicMaterial map={horizonTexture} transparent depthWrite={false} fog={false} />
      </mesh>

      {/* Left-side far hazy skyline silhouettes (opaque, rendered in front of stars) */}
      <instancedMesh
        ref={towersRef}
        args={[undefined, undefined, FAR_TOWERS.length]}
        renderOrder={1}
        raycast={() => null}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial fog={false} />
      </instancedMesh>

      {/* Rooftop beacon masts */}
      {BEACON_TOWERS.length > 0 && (
        <instancedMesh
          ref={mastsRef}
          args={[undefined, undefined, BEACON_TOWERS.length]}
          renderOrder={1}
          raycast={() => null}
          frustumCulled={false}
        >
          <cylinderGeometry args={[0.6, 1.0, 1, 6]} />
          <meshBasicMaterial color={towerBaseColor} fog={false} />
        </instancedMesh>
      )}

      {/* Distant window lights & rooftop beacons (night / rain only) */}
      {year !== '2021' && (
        <>
          <points geometry={lightsGeom} renderOrder={2} raycast={() => null} frustumCulled={false}>
            <pointsMaterial
              size={0.18}
              vertexColors
              transparent
              opacity={year === '2026' ? 0.75 : 0.4}
              depthWrite={false}
              blending={AdditiveBlending}
              toneMapped={false}
              fog={false}
            />
          </points>
          <points geometry={beaconsGeom} renderOrder={2} raycast={() => null} frustumCulled={false}>
            <pointsMaterial
              map={beaconMap}
              color={beaconColor}
              size={0.68}
              transparent
              opacity={0.95}
              depthWrite={false}
              blending={AdditiveBlending}
              toneMapped={false}
              fog={false}
            />
          </points>
        </>
      )}
    </group>
  );
}
