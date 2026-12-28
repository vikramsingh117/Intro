// Manages the Three.js postprocessing pipeline: MSAA/SMAA, UnrealBloom, vignette/dither sharpening, and lazy glasses lens passes.
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { HalfFloatType, Vector2, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass';
import LensPixelatedPass from './LensPixelatedPass';
import LensCrayonPass from './LensCrayonPass';
import LensSketchPass from './LensSketchPass';

const VIGNETTE_DITHER_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTexel: { value: new Vector2(1 / 1280, 1 / 720) },
    uSharpen: { value: 0.14 },
    uContrast: { value: 0.08 },
    uVignette: { value: 0.2 },
    uDither: { value: 0.85 / 255.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform vec2 uTexel;
    uniform float uSharpen;
    uniform float uContrast;
    uniform float uVignette;
    uniform float uDither;
    varying vec2 vUv;
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 blur = (
        texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb
      ) * 0.25;
      texel.rgb += clamp((texel.rgb - blur) * uSharpen, -0.07, 0.07);
      vec3 clamped = clamp(texel.rgb, 0.0, 1.0);
      texel.rgb = mix(texel.rgb, clamped * clamped * (3.0 - 2.0 * clamped), uContrast);
      vec2 centered = (vUv - 0.5) * vec2(1.12, 1.0);
      float vig = smoothstep(0.42, 1.15, dot(centered, centered));
      texel.rgb *= 1.0 - vig * uVignette;
      float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
      texel.rgb = clamp(texel.rgb + noise * uDither, 0.0, 1.0);
      gl_FragColor = texel;
    }
  `,
};

export default function NightEffects({ enabled = true, optimised = false, exposure = .85, glow = .55, pixelLens = false, crayonLens = false, sketchLens = false, glassesLeaving = false, lensSettings }) {
  const { gl, scene, camera, size, invalidate } = useThree();
  const get = useThree(state => state.get);
  const dpr = useThree(state => state.viewport.dpr);
  const pipeline = useRef(null);
  const bloomPass = useRef(null);
  const msaaBloomRef = useRef(false);
  const outputPass = useRef(null);
  const gradePass = useRef(null);
  const pixelPass = useRef(null);
  const crayonPass = useRef(null);
  const sketchPass = useRef(null);
  const lensMotion = useRef({ mode: 'idle', elapsed: 0 });
  const nonBlurLens = pixelLens || crayonLens || sketchLens;

  useEffect(() => {
    if (optimised || !enabled) return;
    const currentSize = get().size;
    const currentDpr = get().viewport.dpr;
    const maxSamples = gl.capabilities.maxSamples || 0;
    const samples = maxSamples > 0 ? Math.min(4, maxSamples) : 0;
    msaaBloomRef.current = samples > 0;
    const rt = new WebGLRenderTarget(
      Math.max(1, Math.floor(currentSize.width * currentDpr)),
      Math.max(1, Math.floor(currentSize.height * currentDpr)),
      { type: HalfFloatType, samples },
    );
    const composer = new EffectComposer(gl, rt);
    const render = new RenderPass(scene, camera);
    // Slightly lower threshold when 4x MSAA resolves subpixel highlights before bloom so thin city/lamp glow matches non-MSAA SMAA.
    const bloom = new UnrealBloomPass(new Vector2(currentSize.width, currentSize.height), .55, .45, samples > 0 ? .9 : 1.05);
    bloomPass.current = bloom;
    const output = new OutputPass();
    outputPass.current = output;
    const grade = new ShaderPass(VIGNETTE_DITHER_SHADER);
    grade.uniforms.uTexel.value.set(
      1 / Math.max(1, currentSize.width * currentDpr),
      1 / Math.max(1, currentSize.height * currentDpr),
    );
    gradePass.current = grade;
    let smaa = null;
    let lookupImages = [];
    const enableSmaa = () => {
      if (smaa && lookupImages.every(image => image.complete && image.naturalWidth > 0)) {
        smaa.enabled = true;
        invalidate();
      }
    };
    composer.addPass(render);
    composer.addPass(bloom);
    composer.addPass(output);
    composer.addPass(grade);
    // Use native WebGL2 MSAA on the composer target; only fall back to multi-pass SMAA if MSAA is unavailable.
    if (samples === 0) {
      smaa = new SMAAPass(currentSize.width * currentDpr, currentSize.height * currentDpr);
      smaa.enabled = false;
      lookupImages = [smaa.areaTexture.image, smaa.searchTexture.image];
      lookupImages.forEach(image => image.addEventListener('load', enableSmaa));
      enableSmaa();
      composer.addPass(smaa);
    }
    composer.setPixelRatio(currentDpr);
    composer.setSize(currentSize.width, currentSize.height);
    pipeline.current = composer;
    invalidate();
    return () => {
      pipeline.current = null;
      bloomPass.current = null;
      outputPass.current = null;
      gradePass.current = null;
      const p = pixelPass.current; pixelPass.current = null;
      const c = crayonPass.current; crayonPass.current = null;
      const s = sketchPass.current; sketchPass.current = null;
      lookupImages.forEach(image => image.removeEventListener('load', enableSmaa));
      render.dispose(); bloom.dispose(); p?.dispose(); c?.dispose(); s?.dispose(); output.dispose(); grade.dispose(); smaa?.dispose(); composer.dispose();
    };
  }, [gl, scene, camera, get, invalidate, optimised, enabled]);

  useEffect(() => {
    // Resize existing render targets instead of rebuilding shaders.
    pipeline.current?.setPixelRatio(dpr);
    pipeline.current?.setSize(size.width, size.height);
    if (gradePass.current) {
      gradePass.current.uniforms.uTexel.value.set(
        1 / Math.max(1, size.width * dpr),
        1 / Math.max(1, size.height * dpr),
      );
      gradePass.current.uniforms.uSharpen.value = dpr < .9 ? .24 : .14;
    }
    pixelPass.current?.setLensLayout(size.width, size.height, size.width <= 760);
    crayonPass.current?.setLensLayout(size.width, size.height, size.width <= 760);
    sketchPass.current?.setLensLayout(size.width, size.height, size.width <= 760);
    invalidate();
  }, [size.width, size.height, dpr, invalidate, optimised]);

  // Lazily construct non-blur lens passes only when the visitor wears those glasses.
  useEffect(() => {
    if (optimised || !pipeline.current) return;
    if (pixelLens && !pixelPass.current) {
      const pass = new LensPixelatedPass(7, scene, camera, { normalEdgeStrength: .35, depthEdgeStrength: .45 });
      pass.setLensLayout(size.width, size.height, size.width <= 760);
      const outIdx = pipeline.current.passes.indexOf(outputPass.current);
      pipeline.current.insertPass(pass, outIdx >= 0 ? outIdx : pipeline.current.passes.length);
      pixelPass.current = pass;
    }
    if (pixelPass.current) pixelPass.current.enabled = pixelLens;
    invalidate();
  }, [pixelLens, scene, camera, size.width, size.height, invalidate, optimised]);

  useEffect(() => {
    if (optimised || !pipeline.current) return;
    if (crayonLens && !crayonPass.current) {
      const pass = new LensCrayonPass(scene, camera, { normalEdgeStrength: .68, depthEdgeStrength: .76 });
      pass.setLensLayout(size.width, size.height, size.width <= 760);
      pass.updateSettings(lensSettings?.crayon);
      const outIdx = pipeline.current.passes.indexOf(outputPass.current);
      pipeline.current.insertPass(pass, outIdx >= 0 ? outIdx : pipeline.current.passes.length);
      crayonPass.current = pass;
    }
    if (crayonPass.current) crayonPass.current.enabled = crayonLens;
    invalidate();
  }, [crayonLens, scene, camera, size.width, size.height, lensSettings, invalidate, optimised]);

  useEffect(() => {
    if (optimised || !pipeline.current) return;
    if (sketchLens && !sketchPass.current) {
      const pass = new LensSketchPass(scene, camera, { normalEdgeStrength: .82, depthEdgeStrength: .92 });
      pass.setLensLayout(size.width, size.height, size.width <= 760);
      pass.updateSettings(lensSettings?.sketch);
      const outIdx = pipeline.current.passes.indexOf(outputPass.current);
      pipeline.current.insertPass(pass, outIdx >= 0 ? outIdx : pipeline.current.passes.length);
      sketchPass.current = pass;
    }
    if (sketchPass.current) sketchPass.current.enabled = sketchLens;
    invalidate();
  }, [sketchLens, scene, camera, size.width, size.height, lensSettings, invalidate, optimised]);

  useEffect(() => {
    const passes = [pixelPass.current, crayonPass.current, sketchPass.current];
    if (glassesLeaving) {
      lensMotion.current = { mode: 'exit', elapsed: 0 };
      passes.forEach(pass => { pass?.setLensCenterY(.5); pass?.setLensOpacity(1); });
    } else if (nonBlurLens) {
      lensMotion.current = { mode: 'enter', elapsed: 0 };
      passes.forEach(pass => { pass?.setLensCenterY(-.35); pass?.setLensOpacity(.35); });
    } else {
      lensMotion.current = { mode: 'idle', elapsed: 0 };
      passes.forEach(pass => { pass?.setLensCenterY(.5); pass?.setLensOpacity(1); });
    }
    invalidate();
  }, [glassesLeaving, nonBlurLens, invalidate]);

  useEffect(() => {
    crayonPass.current?.updateSettings(lensSettings?.crayon);
    sketchPass.current?.updateSettings(lensSettings?.sketch);
    invalidate();
  }, [lensSettings, invalidate, optimised]);

  useEffect(() => {
    gl.toneMappingExposure = exposure;
    if (bloomPass.current) bloomPass.current.strength = glow * (msaaBloomRef.current ? 1.15 : 1);
    invalidate();
  }, [gl, exposure, glow, size.width, size.height, invalidate, optimised, enabled]);

  useFrame((state, delta) => {
    const motion = lensMotion.current;
    if (motion.mode !== 'idle') {
      motion.elapsed += Math.min(delta, .05);
      const duration = motion.mode === 'enter' ? .7 : .5;
      const progress = Math.min(1, motion.elapsed / duration);
      const eased = motion.mode === 'enter' ? 1 - (1 - progress) ** 3 : progress * progress;
      const center = motion.mode === 'enter' ? -.35 + eased * .85 : .5 - eased * .85;
      const opacity = motion.mode === 'enter' ? .35 + eased * .65 : 1 - eased * .65;
      [pixelPass.current, crayonPass.current, sketchPass.current].forEach(pass => { pass?.setLensCenterY(center); pass?.setLensOpacity(opacity); });
      if (progress < 1) state.invalidate();
      else motion.mode = 'idle';
    }
    if (pipeline.current) pipeline.current.render(delta);
    else gl.render(scene, camera);
  }, 1);
  return null;
}
