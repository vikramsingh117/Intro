// Builds single-draw-call slanted rain streak geometries and shaders for the 2025 window and city exterior.
// Cylindrical billboarding keeps 3D exterior drops facing the camera with true world-space parallax.
import { BufferAttribute, BufferGeometry, Color } from 'three';

export const RAIN_VERTEX_SHADER = `
  attribute vec3 aOffset;
  attribute vec2 aSize;
  attribute vec4 aParams;

  uniform float uTime;
  uniform float uMinX;
  uniform float uWidth;
  uniform float uMinY;
  uniform float uHeight;
  uniform float uBillboard;

  varying vec2 vUv;
  varying float vAlpha;
  varying float vEdgeFade;
  varying vec2 vLocalPos;

  void main() {
    vUv = uv;
    float speed = aParams.x;
    float slant = aParams.y;
    vAlpha = aParams.z;
    float phase = aParams.w;

    float ySpan = max(0.001, uHeight);
    float xSpan = max(0.001, uWidth);
    float yNorm = mod(aOffset.y - uMinY - uTime * speed + phase * ySpan, ySpan);
    float cy = uMinY + yNorm;
    float cx = uMinX + mod(aOffset.x - uMinX + (cy - aOffset.y) * (-slant), xSpan);
    vec3 center = vec3(cx, cy, aOffset.z);

    float yFrac = yNorm / ySpan;
    vEdgeFade = smoothstep(0.0, 0.12, yFrac) * smoothstep(1.0, 0.88, yFrac);

    vec3 streakDir = normalize(vec3(-slant, 1.0, 0.0));
    vec3 sideDir;
    if (uBillboard > 0.5) {
      vec3 worldCenter = (modelMatrix * vec4(center, 1.0)).xyz;
      vec3 toCam = normalize(cameraPosition - worldCenter);
      sideDir = normalize(cross(streakDir, toCam));
    } else {
      sideDir = vec3(streakDir.y, -streakDir.x, 0.0);
    }

    vec3 displaced = center + sideDir * (position.x * aSize.x) + streakDir * (position.y * aSize.y);
    vLocalPos = displaced.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

export const RAIN_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform vec4 uClipRect;
  uniform float uUseClip;

  varying vec2 vUv;
  varying float vAlpha;
  varying float vEdgeFade;
  varying vec2 vLocalPos;

  void main() {
    if (uUseClip > 0.5) {
      if (vLocalPos.x < uClipRect.x || vLocalPos.x > uClipRect.y ||
          vLocalPos.y < uClipRect.z || vLocalPos.y > uClipRect.w) {
        discard;
      }
    }

    float dx = abs(vUv.x - 0.5) * 2.0;
    float crossProfile = exp(-dx * dx * 4.6);
    float head = smoothstep(0.0, 0.16, vUv.y);
    float tail = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.45);
    float alpha = crossProfile * head * tail * vAlpha * vEdgeFade;
    if (alpha < 0.004) discard;

    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createRainUniforms({
  color = '#b9d4d8',
  minX = -1.7,
  width = 3.4,
  minY = -2.3,
  height = 4.6,
  billboard = false,
  clipRect = null,
} = {}) {
  return {
    uTime: { value: 0 },
    uColor: { value: new Color(color) },
    uMinX: { value: minX },
    uWidth: { value: width },
    uMinY: { value: minY },
    uHeight: { value: height },
    uBillboard: { value: billboard ? 1 : 0 },
    uUseClip: { value: clipRect ? 1 : 0 },
    uClipRect: { value: clipRect || [-2, 2, -2, 2] },
  };
}

export function buildRainStreaksGeometry(drops) {
  const count = drops.length;
  const positions = new Float32Array(count * 4 * 3);
  const uvs = new Float32Array(count * 4 * 2);
  const offsets = new Float32Array(count * 4 * 3);
  const sizes = new Float32Array(count * 4 * 2);
  const params = new Float32Array(count * 4 * 4);
  const indices = new Uint32Array(count * 6);

  const corners = [
    [-0.5, -0.5, 0, 0],
    [0.5, -0.5, 1, 0],
    [0.5, 0.5, 1, 1],
    [-0.5, 0.5, 0, 1],
  ];

  for (let i = 0; i < count; i += 1) {
    const d = drops[i];
    const vBase = i * 4;
    for (let c = 0; c < 4; c += 1) {
      const vi = vBase + c;
      const vi3 = vi * 3;
      const vi2 = vi * 2;
      const vi4 = vi * 4;
      positions[vi3] = corners[c][0];
      positions[vi3 + 1] = corners[c][1];
      positions[vi3 + 2] = 0;
      uvs[vi2] = corners[c][2];
      uvs[vi2 + 1] = corners[c][3];
      offsets[vi3] = d.x;
      offsets[vi3 + 1] = d.y;
      offsets[vi3 + 2] = d.z;
      sizes[vi2] = d.width;
      sizes[vi2 + 1] = d.length;
      params[vi4] = d.speed;
      params[vi4 + 1] = d.slant;
      params[vi4 + 2] = d.alpha;
      params[vi4 + 3] = d.phase;
    }
    const iBase = i * 6;
    indices[iBase] = vBase;
    indices[iBase + 1] = vBase + 1;
    indices[iBase + 2] = vBase + 2;
    indices[iBase + 3] = vBase;
    indices[iBase + 4] = vBase + 2;
    indices[iBase + 5] = vBase + 3;
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setAttribute('aOffset', new BufferAttribute(offsets, 3));
  geometry.setAttribute('aSize', new BufferAttribute(sizes, 2));
  geometry.setAttribute('aParams', new BufferAttribute(params, 4));
  geometry.setIndex(new BufferAttribute(indices, 1));
  return geometry;
}
