// Renders layered procedural cloud planes that conceal the city model's base behind the room window.
// Uses a shared tileable DataTexture and fewer layers to minimize fragment ALU and alpha overdraw.
import { useEffect, useMemo } from 'react';
import { Color, DataTexture, DoubleSide, LinearFilter, RedFormat, RepeatWrapping } from 'three';

const NOISE_SIZE = 128;

function createNoiseTexture() {
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE);
  const hash = (x, y) => {
    const n = Math.sin(((x & 127) * 127.1) + ((y & 127) * 311.7)) * 43758.5453;
    return n - Math.floor(n);
  };
  // Pre-compute tileable 2-octave value noise once so fragment shader avoids trigonometric hashing.
  const sample = (fx, fy, period) => {
    const ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy;
    const ux = tx * tx * (3 - 2 * tx), uy = ty * ty * (3 - 2 * ty);
    const x0 = ((ix % period) + period) % period;
    const y0 = ((iy % period) + period) % period;
    const x1 = (x0 + 1) % period;
    const y1 = (y0 + 1) % period;
    const a = hash(x0, y0), b = hash(x1, y0), c = hash(x0, y1), d = hash(x1, y1);
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
  for (let y = 0; y < NOISE_SIZE; y++) {
    for (let x = 0; x < NOISE_SIZE; x++) {
      const n1 = sample((x / NOISE_SIZE) * 16, (y / NOISE_SIZE) * 16, 16);
      const n2 = sample((x / NOISE_SIZE) * 32, (y / NOISE_SIZE) * 32, 32);
      data[y * NOISE_SIZE + x] = Math.round((n1 * 0.68 + n2 * 0.32) * 255);
    }
  }
  const tex = new DataTexture(data, NOISE_SIZE, NOISE_SIZE, RedFormat);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const vertexShader = `
  varying vec2 cloudUv;
  varying float worldZ;
  void main() {
    cloudUv = uv;
    worldZ = (modelMatrix * vec4(position, 1.0)).z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const fragmentShader = `
  varying vec2 cloudUv;
  varying float worldZ;
  uniform sampler2D tNoise;
  uniform float layer;
  uniform float density;
  uniform vec3 lowerColor;
  uniform vec3 upperColor;
  void main() {
    // The exterior window glass is at world Z -3.33. Clip behind it,
    // independent of city rotation, scale, and the cloud spread controls.
    if (worldZ >= -3.5) discard;
    float exteriorFade = 1.0 - smoothstep(-5.5, -3.5, worldZ);
    vec2 p = cloudUv * 2.0 - 1.0;
    float edge = 1.0 - smoothstep(0.5, 1.0, length(p));
    vec2 q = p * 0.75 + vec2(layer * 0.14, layer * 0.075);
    float cloud = texture2D(tNoise, q).r * 0.68 + texture2D(tNoise, q * 2.1).r * 0.32;
    // Dense lower layers seal the base; the upper layers break into softer billows.
    float body = mix(0.96, smoothstep(0.14, 0.78, cloud), layer);
    float alpha = exteriorFade * edge * body * density * mix(0.92, 0.52, layer);
    vec3 color = mix(lowerColor, upperColor, cloud * 0.6 + layer * 0.4);
    gl_FragColor = vec4(color, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const FOG_COLORS = {
  '2021': ['#827456', '#d6c18c'],
  '2025': ['#31494f', '#84999b'],
  '2026': ['#0b131d', '#384a5c'],
};

const LAYER_COUNT = 7;

export default function CityFog({ base, settings, year = '2026' }) {
  const density = settings.fogDensity ?? 1;
  const colors = FOG_COLORS[year] || FOG_COLORS['2026'];
  const noiseTexture = useMemo(() => createNoiseTexture(), []);
  useEffect(() => () => noiseTexture.dispose(), [noiseTexture]);
  const layers = useMemo(() => Array.from({ length: LAYER_COUNT }, (_, i) => ({
    tNoise: { value: noiseTexture },
    layer: { value: i / (LAYER_COUNT - 1) },
    density: { value: density },
    lowerColor: { value: new Color(colors[0]) },
    upperColor: { value: new Color(colors[1]) },
  })), [noiseTexture, density, colors]);
  const height = settings.fogHeight ?? 2;
  const thickness = settings.fogThickness ?? 4;
  const spread = settings.fogSpread ?? 80;
  if (density === 0) return null;
  return <group name="city-base-clouds">
    {layers.map((uniforms, i) => <mesh key={i}
      position={[0, base + height - thickness + (i / (LAYER_COUNT - 1)) * thickness, 0]}
      rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
      <planeGeometry args={[spread, spread]} />
      <shaderMaterial uniforms={uniforms} vertexShader={vertexShader} fragmentShader={fragmentShader}
        transparent depthWrite={false} side={DoubleSide} />
    </mesh>)}
  </group>;
}
