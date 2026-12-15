// Non-interactable distant sky gradient, stars, moon, and hazy far-skyline silhouettes
// placed behind CityExterior to give the window view realistic aerial perspective and depth.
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

function getSkyTexture(year) {
  if (skyTextureCache.has(year)) return skyTextureCache.get(year);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  if (year === '2021') {
    grad.addColorStop(0.0, '#6a8f9a');
    grad.addColorStop(0.55, '#9ab8b7');
    grad.addColorStop(0.85, '#d5d6be');
    grad.addColorStop(1.0, '#e3cfa9');
  } else if (year === '2025') {
    grad.addColorStop(0.0, '#18242b');
    grad.addColorStop(0.55, '#273a42');
    grad.addColorStop(0.85, '#3b4e54');
    grad.addColorStop(1.0, '#495a5c');
  } else {
    // 2026 clear night with subtle warm urban horizon glow
    grad.addColorStop(0.0, '#070b12');
    grad.addColorStop(0.45, '#0e1724');
    grad.addColorStop(0.75, '#192536');
    grad.addColorStop(0.9, '#2b3040');
    grad.addColorStop(1.0, '#3e3335');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  if (year === '2026') {
    // Soft moon + halo in upper-right sky
    const mx = 372;
    const my = 112;
    const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 68);
    halo.addColorStop(0, 'rgba(235, 242, 255, 0.92)');
    halo.addColorStop(0.18, 'rgba(210, 224, 248, 0.45)');
    halo.addColorStop(0.5, 'rgba(130, 160, 210, 0.12)');
    halo.addColorStop(1, 'rgba(130, 160, 210, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, 68, 0, Math.PI * 2);
    ctx.fill();

    // Crisp moon disc
    ctx.fillStyle = 'rgba(244, 248, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(mx, my, 11, 0, Math.PI * 2);
    ctx.fill();

    // Deterministic subtle starfield in upper 62% of sky
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 150; i++) {
      const sx = rand() * 512;
      const sy = rand() * 310;
      const r = 0.45 + rand() * 1.15;
      const alpha = (0.18 + rand() * 0.65) * (1 - sy / 330);
      ctx.fillStyle = rand() > 0.8 ? `rgba(255, 232, 195, ${alpha.toFixed(3)})` : `rgba(218, 232, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  skyTextureCache.set(year, texture);
  return texture;
}

// Far-horizon hazy skyline blocks placed behind the main city
const FAR_TOWERS = Array.from({ length: 26 }, (_, i) => {
  const hash = (n) => ((Math.sin((i + 1) * 31.7 + n * 57.3) * 43758.5453) % 1 + 1) % 1;
  const spread = (i / 25 - 0.5) * 58 + (hash(1) - 0.5) * 1.8;
  const height = 6 + hash(2) * 16 + (i % 5 === 0 ? 6 : 0);
  const width = 1.6 + hash(3) * 2.8;
  const depth = 1.6 + hash(4) * 2.4;
  const zOffset = -28 - hash(5) * 14;
  return {
    x: spread,
    y: height * 0.5 - 8.5,
    z: zOffset,
    w: width,
    h: height,
    d: depth,
    shade: 0.8 + hash(6) * 0.35,
  };
});

const _mat = new Matrix4();
const _pos = new Vector3();
const _col = new Color();

export default function CityBackdrop({ year = '2026' }) {
  const towersRef = useRef(null);
  const skyTexture = useMemo(() => (typeof document !== 'undefined' ? getSkyTexture(year) : null), [year]);

  const towerBaseColor = year === '2021' ? '#8ba2a1' : year === '2025' ? '#27363d' : '#141d28';

  useLayoutEffect(() => {
    const mesh = towersRef.current;
    if (!mesh) return;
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
  }, [towerBaseColor]);

  // Tiny distant window lights & rooftop aviation beacons on the far skyline
  const { lightsGeom, beaconsGeom } = useMemo(() => {
    const lightPositions = [];
    const lightColors = [];
    const beaconPositions = [];
    const warm = new Color('#ffd996');
    const cool = new Color('#9ed6e6');

    FAR_TOWERS.forEach((t, ti) => {
      const hash = (n) => ((Math.sin((ti + 1) * 17.3 + n * 41.9) * 29431.7) % 1 + 1) % 1;
      const count = 3 + Math.floor(hash(1) * 5);
      for (let j = 0; j < count; j++) {
        const lx = t.x + (hash(j * 3 + 2) - 0.5) * t.w * 0.72;
        const ly = t.y + (hash(j * 3 + 3) - 0.5) * t.h * 0.78;
        const lz = t.z + t.d * 0.52;
        lightPositions.push(lx, ly, lz);
        const c = hash(j * 3 + 4) > 0.35 ? warm : cool;
        lightColors.push(c.r, c.g, c.b);
      }
      if (t.h > 16) {
        beaconPositions.push(t.x, t.y + t.h * 0.5 + 0.2, t.z);
      }
    });

    const lg = new BufferGeometry();
    lg.setAttribute('position', new BufferAttribute(new Float32Array(lightPositions), 3));
    lg.setAttribute('color', new BufferAttribute(new Float32Array(lightColors), 3));

    const bg = new BufferGeometry();
    bg.setAttribute('position', new BufferAttribute(new Float32Array(beaconPositions), 3));

    return { lightsGeom: lg, beaconsGeom: bg };
  }, []);

  if (!skyTexture) return null;

  return (
    <group position={[0, 1.4, 0]} rotation={[0, 0.62, 0]}>
      {/* Sky gradient + moon + stars backdrop plane */}
      <mesh position={[0, 7.5, -48]} raycast={() => null}>
        <planeGeometry args={[120, 68]} />
        <meshBasicMaterial map={skyTexture} depthWrite={false} fog={false} />
      </mesh>

      {/* Far hazy skyline silhouettes */}
      <instancedMesh
        ref={towersRef}
        args={[undefined, undefined, FAR_TOWERS.length]}
        raycast={() => null}
        frustumCulled={false}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial fog={false} />
      </instancedMesh>

      {/* Distant window lights & rooftop beacons (night / rain only) */}
      {year !== '2021' && (
        <>
          <points geometry={lightsGeom} raycast={() => null} frustumCulled={false}>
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
          <points geometry={beaconsGeom} raycast={() => null} frustumCulled={false}>
            <pointsMaterial
              color="#ff4b4b"
              size={0.26}
              transparent
              opacity={0.85}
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
