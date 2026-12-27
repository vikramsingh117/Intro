// Builds the interactive desk photo frame, deriving a muted Sobel-outline texture for its resting state.
// Focusing the frame coordinates the full-color reveal with the room camera transition and reduced-motion preference.
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { CanvasTexture, SRGBColorSpace, TextureLoader } from 'three';
import InteractiveObject from './InteractiveObject';
import { ModelBoundaryBox, ModelLoadSignal } from './ModelLoadingBoundary';

export const PHOTO_TARGET = [4.25, -.92, -.65];

function Photo({ revealed, reduced }) {
  const colorMaterial = useRef(null);
  const transition = useRef(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    transition.current = { from: colorMaterial.current.opacity, to: revealed ? 1 : 0, elapsed: 0 };
    invalidate();
  }, [revealed, reduced, invalidate]);
  useFrame((state, dt) => {
    const fade = transition.current;
    if (!fade || !colorMaterial.current) return;
    // Match the camera's duration and easing, including interrupted zooms.
    fade.elapsed += Math.min(dt, .05);
    const progress = reduced ? 1 : Math.min(1, fade.elapsed / 1.45);
    const ease = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
    colorMaterial.current.opacity = fade.from + (fade.to - fade.from) * ease;
    if (progress < 1) state.invalidate();
    else transition.current = null;
  });
  const texture = useLoader(TextureLoader, '/images/workbench-framed-photo.webp');
  texture.colorSpace = SRGBColorSpace;
  const outline = useMemo(() => {
    const canvas = document.createElement('canvas');
    const size = 192;
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(texture.image, 0, 0, size, size);
    const src = ctx.getImageData(0, 0, size, size).data;
    const lum = new Float32Array(size * size);
    for (let i = 0, o = 0; i < lum.length; i++, o += 4) {
      lum[i] = src[o] * .2126 + src[o + 1] * .7152 + src[o + 2] * .0722;
    }
    const result = ctx.createImageData(size, size);
    const out = result.data;
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const innerY = y > 0 && y < size - 1;
      for (let x = 0; x < size; x++) {
        const i = row + x;
        let edge = 0;
        if (innerY && x > 0 && x < size - 1) {
          // Sobel edges retain the subject and mountain contours without photo color.
          const a = lum[i - size - 1], b = lum[i - size], c = lum[i - size + 1];
          const d = lum[i - 1], f = lum[i + 1];
          const g = lum[i + size - 1], h = lum[i + size], j = lum[i + size + 1];
          const horizontal = -a + c - 2 * d + 2 * f - g + j;
          const vertical = -a - 2 * b - c + g + 2 * h + j;
          edge = Math.min(1, Math.max(0, (Math.hypot(horizontal, vertical) - 35) / 110));
        }
        // Dark charcoal with muted warm contours fits the room at rest.
        const o = i * 4;
        out[o] = 23 + edge * 104;
        out[o + 1] = 31 + edge * 94;
        out[o + 2] = 32 + edge * 77;
        out[o + 3] = 255;
      }
    }
    ctx.putImageData(result, 0, 0);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    return map;
  }, [texture]);
  useEffect(() => () => outline.dispose(), [outline]);
  return <group>
    <mesh position={[0, 0, .071]}>
      <planeGeometry args={[.78, .78]} />
      <meshBasicMaterial map={outline} toneMapped={false} />
    </mesh>
    <mesh position={[0, 0, .072]}>
      <planeGeometry args={[.78, .78]} />
      <meshBasicMaterial ref={colorMaterial} map={texture} transparent opacity={0} depthWrite={false} toneMapped={false} />
    </mesh>
  </group>;
}

export default function PhotoFrame({ focused, reduced, keyboardFocused, onSelect, onHover, onReady }) {
  return <InteractiveObject focused={focused || keyboardFocused} label="Photo frame · take a closer look" onHover={onHover} onFocus={onSelect}>
    <group position={PHOTO_TARGET} onClick={event => { event.stopPropagation(); if (event.delta <= 5) onSelect(); }}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[1.12, 1.12, .12]} />
        <meshStandardMaterial color="#61432e" roughness={.65} />
      </mesh>
      <mesh position={[0, 0, .065]}>
        <planeGeometry args={[.96, .96]} />
        <meshStandardMaterial color="#eee3cf" roughness={.95} />
      </mesh>
      <mesh position={[0, 0, .07]}>
        <planeGeometry args={[.78, .78]} />
        <meshStandardMaterial color="#b6b1a1" roughness={.95} />
      </mesh>
      <Suspense fallback={<ModelBoundaryBox position={[0, 0, .08]} size={[.96, .96, .1]} reduced={reduced} />}><Photo revealed={focused} reduced={reduced} /><ModelLoadSignal id="photo" onReady={onReady} /></Suspense>
      <mesh position={[0, -.28, -.23]} rotation={[-.4, 0, 0]} castShadow>
        <boxGeometry args={[.45, .55, .06]} />
        <meshStandardMaterial color="#493626" roughness={.8} />
      </mesh>
    </group>
  </InteractiveObject>;
}
