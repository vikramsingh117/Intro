// Loads and renders the shared city together with bloom, antialiasing, and optional glasses passes.
// WorkbenchScene and CityStudio share this component, so resize and postprocessing state remain self-contained.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CityFog from './CityFog';
import CityTrain from './CityTrain';
import CityBackdrop from './CityBackdrop';
import DistantBridge from './DistantBridge';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, HalfFloatType, Object3D, SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderTarget } from 'three';
import { CITY_MODEL_URL, CityGLTFLoader, markCityBundleReady } from './cityLoader';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass';
import LensPixelatedPass from './LensPixelatedPass';
import LensCrayonPass from './LensCrayonPass';
import LensSketchPass from './LensSketchPass';
import { RAIN_FRAGMENT_SHADER, RAIN_VERTEX_SHADER, buildRainStreaksGeometry, createRainUniforms } from './rainMaterial';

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

export function NightEffects({ optimised = false, exposure = .85, glow = .55, pixelLens = false, crayonLens = false, sketchLens = false, glassesLeaving = false, lensSettings }) {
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
  const lensMotion = useRef({ mode:'idle', elapsed:0 });
  const nonBlurLens = pixelLens || crayonLens || sketchLens;
  useEffect(() => {
    if(optimised)return;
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
  }, [gl, scene, camera, get, invalidate, optimised]);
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
    const passes=[pixelPass.current,crayonPass.current,sketchPass.current];
    if(glassesLeaving){
      lensMotion.current={mode:'exit',elapsed:0};
      passes.forEach(pass=>{pass?.setLensCenterY(.5);pass?.setLensOpacity(1);});
    }else if(nonBlurLens){
      lensMotion.current={mode:'enter',elapsed:0};
      passes.forEach(pass=>{pass?.setLensCenterY(-.35);pass?.setLensOpacity(.35);});
    }else{
      lensMotion.current={mode:'idle',elapsed:0};
      passes.forEach(pass=>{pass?.setLensCenterY(.5);pass?.setLensOpacity(1);});
    }
    invalidate();
  }, [glassesLeaving,nonBlurLens,invalidate]);
  useEffect(() => {
    crayonPass.current?.updateSettings(lensSettings?.crayon);
    sketchPass.current?.updateSettings(lensSettings?.sketch);
    invalidate();
  }, [lensSettings, invalidate, optimised]);
  useEffect(() => {
    gl.toneMappingExposure = exposure;
    if (bloomPass.current) bloomPass.current.strength = glow * (msaaBloomRef.current ? 1.15 : 1);
    invalidate();
  }, [gl, exposure, glow, size.width, size.height, invalidate, optimised]);
  useFrame((state, delta) => {
    const motion=lensMotion.current;
    if(motion.mode!=='idle'){
      motion.elapsed+=Math.min(delta,.05);
      const duration=motion.mode==='enter' ? .7 : .5;
      const progress=Math.min(1,motion.elapsed/duration);
      const eased=motion.mode==='enter'?1-(1-progress)**3:progress*progress;
      const center=motion.mode==='enter'?-.35+eased*.85:.5-eased*.85;
      const opacity=motion.mode==='enter' ? .35+eased*.65 : 1-eased*.65;
      [pixelPass.current,crayonPass.current,sketchPass.current].forEach(pass=>{pass?.setLensCenterY(center);pass?.setLensOpacity(opacity);});
      if(progress<1)state.invalidate();else motion.mode='idle';
    }
    if (pipeline.current) pipeline.current.render(delta);
    else gl.render(scene, camera);
  }, 1);
  return null;
}

const CITY_RAIN_SPECS=Array.from({length:220},(_,index)=>{
  const hash=n=>((Math.sin(index*12.9898+n*78.233)*43758.5453)%1+1)%1;
  const depthFactor=hash(1);
  const z=-4.8-depthFactor*16.2;
  return {
    x:-18+hash(2)*20,
    y:-1.5+hash(3)*15,
    z,
    length:.52+(1-depthFactor)*.68+hash(4)*.24,
    width:.026+(1-depthFactor)*.024,
    speed:11.5+(1-depthFactor)*6.5+hash(5)*2.2,
    slant:-.11-(hash(6)-.5)*.025,
    alpha:.22+(1-depthFactor)*.34+hash(7)*.1,
    phase:hash(8),
  };
});

function CityRain({ reduced }) {
  const invalidate=useThree(state=>state.invalidate);
  const geometry=useMemo(()=>buildRainStreaksGeometry(CITY_RAIN_SPECS),[]);
  const uniforms=useMemo(()=>createRainUniforms({
    color:'#bdd6da',
    minX:-18,
    width:20,
    minY:-1.5,
    height:15,
    billboard:true,
  }),[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  useEffect(()=>{invalidate();},[invalidate,reduced]);
  useFrame((state,delta)=>{
    if(reduced)return;
    uniforms.uTime.value+=Math.min(delta,.05);
    state.invalidate();
  });
  return <mesh geometry={geometry} renderOrder={22} frustumCulled={false} raycast={()=>null}>
    <shaderMaterial uniforms={uniforms} vertexShader={RAIN_VERTEX_SHADER} fragmentShader={RAIN_FRAGMENT_SHADER}
      transparent depthWrite={false}/>
  </mesh>;
}

const CITY_TREATMENTS={
  '2021':{emissive:.06,warm:1.35,cool:.12,warmColor:'#f4c66f',coolColor:'#f2dfae'},
  '2025':{emissive:.42,warm:.28,cool:.82,warmColor:'#d7c49c',coolColor:'#8fbfc8'},
  '2026':{emissive:1,warm:1,cool:1,warmColor:'#ffd39a',coolColor:'#93c9dd'},
};

function radialTexture(stops) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const context=canvas.getContext('2d'),gradient=context.createRadialGradient(128,128,0,128,128,128);
  stops.forEach(([offset,color])=>gradient.addColorStop(offset,color));
  context.fillStyle=gradient;context.fillRect(0,0,256,256);
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;return texture;
}

const SUN_POSITION=[-5.1,8.15,-18];
const MOON_POSITION=[-5.8,7.65,-18.8];
const SUN_GHOSTS=[
  {factor:.62,size:.11,texture:2,color:'#f3d58a',opacity:.18},
  {factor:.3,size:.16,texture:1,color:'#fff1bd',opacity:.2},
  {factor:-.14,size:.1,texture:2,color:'#edcf82',opacity:.16},
  {factor:-.48,size:.18,texture:2,color:'#d8b86b',opacity:.14},
  {factor:-.82,size:.09,texture:1,color:'#f1d28b',opacity:.13},
  {factor:-1.08,size:.24,texture:3,color:'#cda95c',opacity:.11},
];

function SunGlare() {
  // Three's Lensflare writes a magenta occlusion probe into the active framebuffer.
  // The composer renders into a floating-point target, where that probe can return as
  // cyan/magenta rings. Ordinary warm sprites keep the glare color-stable through bloom.
  const textures=useMemo(()=>[
    radialTexture([[0,'#fffef4'],[.12,'#fff1bd'],[.42,'#e8c57470'],[1,'#c99f4200']]),
    radialTexture([[0,'#fff9e2dd'],[.18,'#f3d58a77'],[.55,'#d2ad5835'],[1,'#aa823000']]),
    radialTexture([[0,'#fff8dd00'],[.38,'#fff1bd00'],[.49,'#fff1bdb0'],[.58,'#d8b86b55'],[.72,'#b78e3500'],[1,'#b78e3500']]),
    radialTexture([[0,'#fff8dd00'],[.58,'#e7c77700'],[.7,'#e7c77766'],[.78,'#c49b4540'],[.9,'#ad843000'],[1,'#ad843000']]),
  ],[]);
  const ghosts=useRef([]);
  const vectors=useMemo(()=>({sun:new Vector3(),world:new Vector3()}),[]);
  useEffect(()=>()=>textures.forEach(texture=>texture.dispose()),[textures]);
  useFrame(({camera})=>{
    vectors.sun.set(...SUN_POSITION).project(camera);
    const visible=vectors.sun.z>-1&&vectors.sun.z<1&&Math.abs(vectors.sun.x)<1.15&&Math.abs(vectors.sun.y)<1.15;
    const distance=2.4;
    const halfHeight=Math.tan((camera.fov||45)*Math.PI/360)*distance;
    const halfWidth=halfHeight*(camera.aspect||1);
    ghosts.current.forEach((ghost,index)=>{
      if(!ghost)return;
      ghost.visible=visible;
      if(!visible)return;
      const spec=SUN_GHOSTS[index];
      vectors.world.set(vectors.sun.x*spec.factor*halfWidth,vectors.sun.y*spec.factor*halfHeight,-distance).applyMatrix4(camera.matrixWorld);
      ghost.position.copy(vectors.world);
      const size=spec.size*halfHeight;
      ghost.scale.set(size,size,1);
    });
  });
  return <>
    <sprite position={SUN_POSITION} scale={[1.85,1.85,1]} raycast={()=>null}>
      <spriteMaterial map={textures[0]} color="#f5d27e" transparent opacity={.58} depthTest depthWrite={false} toneMapped={false} blending={AdditiveBlending}/>
    </sprite>
    <sprite position={SUN_POSITION} scale={[1.38,1.38,1]} raycast={()=>null}>
      <spriteMaterial map={textures[2]} color="#f2d486" transparent opacity={.32} depthTest depthWrite={false} toneMapped={false} blending={AdditiveBlending}/>
    </sprite>
    {SUN_GHOSTS.map((ghost,index)=><sprite key={ghost.factor} ref={node=>{ghosts.current[index]=node;}} visible={false} raycast={()=>null}>
      <spriteMaterial map={textures[ghost.texture]} color={ghost.color} transparent opacity={ghost.opacity} depthTest={false} depthWrite={false} toneMapped={false} blending={AdditiveBlending}/>
    </sprite>)}
  </>;
}

function crescentTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const context=canvas.getContext('2d');
  context.fillStyle='#ffffff';
  context.beginPath();context.arc(128,128,86,0,Math.PI*2);context.fill();
  context.globalCompositeOperation='destination-out';
  context.beginPath();context.arc(164,112,82,0,Math.PI*2);context.fill();
  const texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;return texture;
}

const STAR_VERTEX_SHADER=`
  attribute float aSize;
  attribute float aAlpha;
  attribute float aPhase;
  attribute float aSpeed;
  uniform float uDpr;
  uniform float uTime;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = color;
    float twinkle = 0.82 + 0.18 * sin(uTime * aSpeed + aPhase);
    float horizon = smoothstep(-2.0, 10.0, position.y);
    vAlpha = aAlpha * twinkle * horizon;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uDpr;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAGMENT_SHADER=`
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = smoothstep(0.24, 0.02, d);
    float halo = exp(-d * 7.5) * 0.55;
    float alpha = (core + halo) * vAlpha;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const STAR_TINTS=['#f5f8ff','#dce8ff','#bfd6ff','#fff0d8','#cfe4ff'];

function NightStars({ twinkle=false }) {
  const dpr=useThree(state=>state.viewport.dpr);
  const invalidate=useThree(state=>state.invalidate);
  const uniforms=useMemo(()=>({uDpr:{value:1},uTime:{value:0}}),[]);
  const geometry=useMemo(()=>{
    const count=340;
    const positions=new Float32Array(count*3);
    const colors=new Float32Array(count*3);
    const sizes=new Float32Array(count);
    const alphas=new Float32Array(count);
    const phases=new Float32Array(count);
    const speeds=new Float32Array(count);
    const center=new Vector3(-8,2,-14);
    const windowCam=new Vector3(-2.5,3.5,-3.7);
    const moonFromWindow=new Vector3(...MOON_POSITION).sub(windowCam).normalize();
    const candidate=new Vector3();
    const starDir=new Vector3();
    const palette=STAR_TINTS.map(hex=>new Color(hex));
    let seed=20260417;
    const nextRand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    let placed=0,attempts=0;
    while(placed<count&&attempts<4000){
      attempts+=1;
      const azimuth=nextRand()*Math.PI*2;
      const elevation=Math.pow(nextRand(),1.35)*Math.PI*.46-.04;
      const radius=72+nextRand()*22;
      const cosEl=Math.cos(elevation);
      candidate.set(
        center.x+Math.cos(azimuth)*cosEl*radius,
        center.y+Math.sin(elevation)*radius,
        center.z+Math.sin(azimuth)*cosEl*radius,
      );
      if(candidate.z>=-6)continue;
      starDir.copy(candidate).sub(windowCam).normalize();
      if(starDir.dot(moonFromWindow)>.9982)continue;
      const i3=placed*3;
      positions[i3]=candidate.x;positions[i3+1]=candidate.y;positions[i3+2]=candidate.z;
      const tier=nextRand();
      const tint=palette[Math.floor(nextRand()*palette.length)];
      colors[i3]=tint.r;colors[i3+1]=tint.g;colors[i3+2]=tint.b;
      if(tier>.88){sizes[placed]=4.6+nextRand()*1.8;alphas[placed]=.85+nextRand()*.17;}
      else if(tier>.55){sizes[placed]=3+nextRand()*1.4;alphas[placed]=.55+nextRand()*.3;}
      else{sizes[placed]=2+nextRand();alphas[placed]=.28+nextRand()*.27;}
      phases[placed]=nextRand()*Math.PI*2;
      speeds[placed]=.6+nextRand()*1.5;
      placed+=1;
    }
    const geo=new BufferGeometry();
    geo.setAttribute('position',new BufferAttribute(positions,3));
    geo.setAttribute('color',new BufferAttribute(colors,3));
    geo.setAttribute('aSize',new BufferAttribute(sizes,1));
    geo.setAttribute('aAlpha',new BufferAttribute(alphas,1));
    geo.setAttribute('aPhase',new BufferAttribute(phases,1));
    geo.setAttribute('aSpeed',new BufferAttribute(speeds,1));
    geo.setDrawRange(0,placed);
    return geo;
  },[]);
  useEffect(()=>{uniforms.uDpr.value=dpr;invalidate();},[dpr,uniforms,invalidate]);
  useEffect(()=>{invalidate();},[twinkle,invalidate]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  useFrame((state,delta)=>{
    if(!twinkle)return;
    uniforms.uTime.value+=Math.min(delta,.05);
    state.invalidate();
  });
  return <points geometry={geometry} renderOrder={-1} frustumCulled={false} raycast={()=>null}>
    <shaderMaterial uniforms={uniforms} vertexShader={STAR_VERTEX_SHADER} fragmentShader={STAR_FRAGMENT_SHADER}
      vertexColors transparent depthWrite={false} blending={AdditiveBlending}/>
  </points>;
}

function CrescentMoon() {
  const textures=useMemo(()=>[
    crescentTexture(),
    radialTexture([[0,'#f4f7ffbb'],[.18,'#c8dbff80'],[.48,'#7ba5e236'],[1,'#5784c000']]),
  ],[]);
  useEffect(()=>()=>textures.forEach(texture=>texture.dispose()),[textures]);
  return <group>
    <sprite position={MOON_POSITION} scale={[1.48,1.48,1]} raycast={()=>null}>
      <spriteMaterial map={textures[1]} color="#c9dcff" transparent opacity={.46} depthWrite={false} toneMapped={false} blending={AdditiveBlending}/>
    </sprite>
    <sprite position={MOON_POSITION} scale={[.78,.78,1]} raycast={()=>null}>
      <spriteMaterial map={textures[0]} color="#dbe8ff" transparent depthWrite={false} toneMapped={false} rotation={-.18}/>
    </sprite>
  </group>;
}

function CelestialBody({ year, glareActive=false, twinkleActive=false, lighting=true }) {
  const isDay = year === '2021';
  const isNight = year === '2026';
  return <>
    {lighting && <pointLight position={isDay ? SUN_POSITION : MOON_POSITION} color={isDay ? '#ffd18a' : '#9ebfff'} intensity={isDay ? 68 : isNight ? 12 : 0} distance={isDay ? 48 : 32} decay={2} />}
    {isDay && <>
      <group position={SUN_POSITION}>
        <mesh raycast={()=>null}><sphereGeometry args={[.5,32,20]}/><meshBasicMaterial color="#ffdc86" toneMapped={false}/></mesh>
      </group>
      {glareActive&&<SunGlare/>}
    </>}
    {isNight && <>
      <NightStars twinkle={twinkleActive}/>
      <CrescentMoon/>
    </>}
  </>;
}

const RAIN_CLOUDS=[
  {position:[-5.8,6.15,-14.5],size:[5.3,2.14],asset:0,speed:.055,phase:.2,tilt:-.025},
  {position:[-2.1,5.2,-11.5],size:[4.7,1.56],asset:1,speed:.07,phase:1.6,tilt:.018},
  {position:[-9.5,7.15,-20],size:[7.1,2.86],asset:0,speed:.04,phase:2.8,tilt:.012},
  {position:[1.2,6.55,-21.5],size:[5.9,1.96],asset:1,speed:.05,phase:4.1,tilt:-.016},
];
const CLOUD_LAYERS=[
  {position:[-.08,-.11,-.32],scale:1.08,color:'#536a70',opacity:.3},
  {position:[0,0,0],scale:1,color:'#ffffff',opacity:.96},
  {position:[-.07,.1,.2],scale:.965,color:'#d9e3e2',opacity:.16,additive:true},
  {position:[.08,-.17,.3],scale:.94,color:'#40565c',opacity:.16},
];

function RainClouds({ reduced }) {
  const clouds=useRef([]),invalidate=useThree(state=>state.invalidate);
  const textures=useLoader(TextureLoader,['/images/rain-cloud-bank.webp','/images/rain-cloud-wisp.webp']);
  const gl=useThree(state=>state.gl);
  useEffect(()=>{
    const anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
    textures.forEach(texture=>{texture.colorSpace=SRGBColorSpace;texture.anisotropy=anisotropy;texture.needsUpdate=true;});
    invalidate();
  },[textures,gl,invalidate]);
  useEffect(()=>{invalidate();},[invalidate,reduced]);
  useFrame((state)=>{
    if(reduced)return;
    const time=state.clock.elapsedTime;
    clouds.current.forEach((cloud,index)=>{
      if(!cloud)return;
      const spec=RAIN_CLOUDS[index];
      cloud.position.x=spec.position[0]+Math.sin(time*spec.speed+spec.phase)*.7;
      cloud.position.y=spec.position[1]+Math.sin(time*spec.speed*.8+spec.phase)*.08;
      cloud.position.z=spec.position[2]+Math.cos(time*spec.speed*.7+spec.phase)*.28;
    });
    state.invalidate();
  });
  return <group name="2025-rain-clouds">{RAIN_CLOUDS.map((cloud,index)=><group key={index} ref={node=>{clouds.current[index]=node;}} position={cloud.position}>
    {CLOUD_LAYERS.map((layer,layerIndex)=><sprite key={layerIndex} position={layer.position} scale={[cloud.size[0]*layer.scale,cloud.size[1]*layer.scale,1]} renderOrder={20+layerIndex} raycast={()=>null}>
      <spriteMaterial map={textures[cloud.asset]} color={layer.color} transparent opacity={layer.opacity} depthWrite={false} toneMapped={false} rotation={cloud.tilt} blending={layer.additive?AdditiveBlending:undefined}/>
    </sprite>)}
  </group>)}</group>;
}

const LIGHT_CONE_VERTEX=`
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;
const LIGHT_CONE_FRAGMENT=`
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float along = pow(clamp(vUv.y, 0.0, 1.0), 1.45);
    float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.4);
    float alpha = along * edge * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function StreetlightItem({ config, glowTexture, mistScale, pooledLight, optimised }) {
  const x=config.x??4.92;
  const z=config.z??2.9;
  const y=config.y??0;
  const rotation=((config.rotation??0)*Math.PI)/180;
  const tilt=((config.tilt??0)*Math.PI)/180;
  const lampHeight=config.height??.45;
  const poleScale=config.poleScale??1;
  const lightIntensity=config.light??2.4;
  const lightDistance=config.distance??4;
  const bulbGlow=config.glow??1;
  const fogGlow=config.fogGlow??1;
  const coneSpread=config.coneSpread??1;

  const lampHeadRef = useRef(null);
  const worldPos = useMemo(() => new Vector3(), []);
  const coneUniforms=useMemo(()=>({
    uColor:{value:new Color('#ffc878')},
    uOpacity:{value:.24},
  }),[]);
  const invalidate=useThree(state=>state.invalidate);
  useEffect(()=>{
    coneUniforms.uOpacity.value=.24*fogGlow;
    if (pooledLight) {
      const active = !optimised && lightIntensity > 0;
      pooledLight.color.set('#ffbe68');
      pooledLight.distance = lightDistance;
      pooledLight.intensity = active ? lightIntensity : 0;
      if (active && lampHeadRef.current) {
        lampHeadRef.current.updateWorldMatrix(true, false);
        worldPos.set(0, -.06, 0);
        lampHeadRef.current.localToWorld(worldPos);
        pooledLight.position.copy(worldPos);
      }
    }
    invalidate();
  },[coneUniforms,fogGlow,x,z,y,rotation,tilt,lampHeight,poleScale,lightIntensity,lightDistance,bulbGlow,coneSpread,pooledLight,optimised,worldPos,invalidate]);
  useEffect(() => () => { if (pooledLight) pooledLight.intensity = 0; }, [pooledLight]);

  const poleLength=Math.max(.6,lampHeight+.9);
  const poleCenterY=lampHeight-poleLength*.5;
  const armReach=.12*poleScale;
  const coneHeight=Math.max(.35,lampHeight+.42);
  const bulbBrightness=1.55*bulbGlow;

  return <group position={[x,y,z]} rotation={[0,rotation,0]}>
    {/* Pole emerges from beneath the fog surface. */}
    <mesh position={[0,poleCenterY,0]} raycast={()=>null}>
      <cylinderGeometry args={[.016*poleScale,.02*poleScale,poleLength,8]}/>
      <meshStandardMaterial color="#1d2630" metalness={.5} roughness={.6}/>
    </mesh>
    <group position={[0,lampHeight,0]}>
      <mesh position={[armReach*.5,-.01,0]} rotation={[0,0,-Math.PI*.45]} raycast={()=>null}>
        <cylinderGeometry args={[.01*poleScale,.012*poleScale,.14*poleScale,6]}/>
        <meshStandardMaterial color="#1d2630" metalness={.5} roughness={.6}/>
      </mesh>
      <mesh position={[armReach,.01,0]} raycast={()=>null}>
        <boxGeometry args={[.055*poleScale,.02*poleScale,.038*poleScale]}/>
        <meshStandardMaterial color="#25303b" metalness={.45} roughness={.55}/>
      </mesh>
    </group>
    <group ref={lampHeadRef} position={[armReach,lampHeight-.015,0]} rotation={[0,0,tilt]}>
      {bulbGlow>0&&<>
        <mesh raycast={()=>null}>
          <sphereGeometry args={[.024*poleScale,10,8]}/>
          <meshBasicMaterial color={[bulbBrightness,1.2*bulbGlow,.72*bulbGlow]} toneMapped={false}/>
        </mesh>
        <sprite scale={[.85*poleScale*Math.max(.5,bulbGlow),.85*poleScale*Math.max(.5,bulbGlow),1]} renderOrder={5} raycast={()=>null}>
          <spriteMaterial map={glowTexture} color="#ffd18a" transparent opacity={Math.min(1,.48*bulbGlow)} depthWrite={false} toneMapped={false} blending={AdditiveBlending}/>
        </sprite>
      </>}
      {fogGlow>0&&<>
        <mesh position={[0,-coneHeight*.5,0]} renderOrder={5} raycast={()=>null}>
          <coneGeometry args={[.38*coneSpread,coneHeight,18,1,true]}/>
          <shaderMaterial uniforms={coneUniforms} vertexShader={LIGHT_CONE_VERTEX} fragmentShader={LIGHT_CONE_FRAGMENT}
            transparent depthWrite={false} side={DoubleSide} blending={AdditiveBlending}/>
        </mesh>
        <sprite position={[0,-coneHeight*.64,0]} scale={[1.55*coneSpread,1.05*coneSpread,1]} renderOrder={5} raycast={()=>null}>
          <spriteMaterial map={glowTexture} color="#ffb457" transparent opacity={Math.min(1,.34*mistScale*fogGlow)} depthWrite={false} toneMapped={false} blending={AdditiveBlending}/>
        </sprite>
      </>}
    </group>
  </group>;
}

function CityStreetlights({ base, settings, year='2026', streetLightPool, optimised }) {
  const glowTexture=useMemo(
    ()=>radialTexture([[0,'#fff3d1ee'],[.18,'#ffd085aa'],[.5,'#ffab4842'],[1,'#ff963000']]),
    [],
  );
  const invalidate=useThree(state=>state.invalidate);
  const lights=settings.streetlights;
  useEffect(()=>{invalidate();},[lights,settings.fogHeight,settings.fogDensity,invalidate]);
  useEffect(()=>()=>glowTexture.dispose(),[glowTexture]);
  if(year!=='2026'||!lights?.length)return null;
  const fogTop=base+(settings.fogHeight??2);
  const mistScale=Math.min(1.35,Math.max(.35,settings.fogDensity??.65));
  return <group name="city-streetlights" position={[0,fogTop,0]}>
    {lights.map((config,index)=><StreetlightItem key={index} config={config} glowTexture={glowTexture} mistScale={mistScale} pooledLight={streetLightPool?.[index]} optimised={optimised}/>)}
  </group>;
}

function CitySkyline({ onReady, settings, year='2026', outside=false, reduced=false, optimised=false, treatment, streetLightPool, trainLightPool, trainTelemetryPool }) {
  const { scene } = useLoader(CityGLTFLoader, CITY_MODEL_URL);
  const { invalidate } = useThree();
  const model = useMemo(() => {
    const clone = scene.clone(true);
    const bounds = new Box3().setFromObject(clone);
    const center = bounds.getCenter(new Vector3());
    const extent = bounds.getSize(new Vector3());
    const scale = 20 / Math.max(extent.x, extent.y, extent.z);
    clone.scale.multiplyScalar(scale);
    clone.position.sub(center.multiplyScalar(scale));
    clone.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = !optimised && outside;
      node.receiveShadow = !optimised;
      const tune = source => {
        const material = source.clone();

        return material;
      };
      node.material = Array.isArray(node.material) ? node.material.map(tune) : tune(node.material);
    });
    return clone;
  }, [scene,optimised,outside]);
  const [modelReady, setModelReady] = useState(false);
  const [trainReady, setTrainReady] = useState(false);
  const needsTrain = year === '2026' && !!(settings.tracks?.length);
  const markTrainReady = useCallback(() => setTrainReady(true), []);
  useEffect(() => {
    setModelReady(true);
    invalidate();
  }, [invalidate]);
  useEffect(() => {
    if (modelReady && (!needsTrain || trainReady)) {
      markCityBundleReady();
      onReady?.(true);
    }
  }, [modelReady, needsTrain, trainReady, onReady]);
  useEffect(() => () => model.traverse(node => {
    if (node.isMesh) (Array.isArray(node.material) ? node.material : [node.material]).forEach(material => material.dispose());
  }), [model]);
  useEffect(() => {
    model.traverse(node => { if(node.isMesh) (Array.isArray(node.material)?node.material:[node.material]).forEach(material=>{material.emissiveIntensity=settings.emissive*treatment.emissive;}); });
    invalidate();
  }, [model,settings.emissive,treatment.emissive,invalidate]);
  const base = useMemo(() => new Box3().setFromObject(model).min.y, [model]);
  const heightScale=settings.heightScale??1;
  return <group rotation={[(settings.tilt??0)*Math.PI/180,settings.rotation*Math.PI/180,0]}>
    <group scale={[settings.scale,settings.scale*heightScale,settings.scale]}><primitive object={model}/></group>
    <group scale={settings.scale}><CityFog base={base*heightScale} settings={settings} year={year}/><CityStreetlights base={base*heightScale} settings={settings} year={year} streetLightPool={streetLightPool} optimised={optimised}/><Suspense fallback={null}><CityTrain base={base*heightScale} settings={settings} year={year} active={outside&&!reduced} optimised={optimised} onReady={markTrainReady} lightPool={trainLightPool} telemetryPool={trainTelemetryPool}/></Suspense></group>
  </group>;
}

const PREALLOCATED_STREETLIGHTS = [0, 1];
const PREALLOCATED_TRAINS = [0, 1];

export default function CityExterior({ onReady, settings, bridgeSettings, year='2026', outside=false, rain=false, reduced=false, optimised=false, ready=true, trainLightPoolRef, trainTelemetryRef }) {
  const treatment=CITY_TREATMENTS[year]||CITY_TREATMENTS['2026'];
  const warmTarget = useMemo(() => new Object3D(), []);
  // Pre-allocate exterior streetlight and train pointLights outside Suspense so NUM_POINT_LIGHTS stays fixed at t=0.
  const streetLightPool = useMemo(() => PREALLOCATED_STREETLIGHTS.map(() => null), []);
  const trainLightPool = useMemo(() => PREALLOCATED_TRAINS.map(() => ({ cabinA: null, cabinB: null, headlight: null })), []);
  const trainTelemetryPool = useMemo(() => PREALLOCATED_TRAINS.map(() => ({ vNorm: 0, accel: 0, worldPos: new Vector3(0, 0, -25) })), []);
  useEffect(() => { if (trainLightPoolRef) trainLightPoolRef.current = trainLightPool; }, [trainLightPoolRef, trainLightPool]);
  useEffect(() => { if (trainTelemetryRef) trainTelemetryRef.current = trainTelemetryPool; }, [trainTelemetryRef, trainTelemetryPool]);
  return <>
  {!optimised && <>
    {PREALLOCATED_STREETLIGHTS.map(idx => (
      <pointLight key={`st-${idx}`} ref={el => { streetLightPool[idx] = el; }} position={[0, 0, -25]} color="#ffbe68" intensity={0} distance={7.5} decay={2} />
    ))}
    {PREALLOCATED_TRAINS.map(idx => (
      <group key={`tr-${idx}`}>
        <pointLight ref={el => { trainLightPool[idx].cabinA = el; }} position={[0, 0, -25]} color="#ffffff" intensity={0} distance={8.5} decay={2} />
        <pointLight ref={el => { trainLightPool[idx].cabinB = el; }} position={[0, 0, -25]} color="#ffffff" intensity={0} distance={8.5} decay={2} />
        <pointLight ref={el => { trainLightPool[idx].headlight = el; }} position={[0, 0, -25]} color="#fff1d1" intensity={0} distance={11} decay={2} />
      </group>
    ))}
  </>}
  <group position={[settings.x,settings.y,settings.z]}>
    {ready && <CityBackdrop year={year} />}
    {ready && <Suspense fallback={null}><DistantBridge settings={bridgeSettings} year={year} optimised={optimised} active={outside && !reduced} roomMuffled={!outside && !reduced} /></Suspense>}
    {ready && <Suspense fallback={null}><CitySkyline onReady={onReady} settings={settings} year={year} outside={outside} reduced={reduced} optimised={optimised} treatment={treatment} streetLightPool={streetLightPool} trainLightPool={trainLightPool} trainTelemetryPool={trainTelemetryPool}/></Suspense>}
    {!optimised&&<>
      <primitive object={warmTarget} />
      <spotLight userData={{cacheStationaryShadow:true}} position={[-5,10,8]} target={warmTarget} angle={Math.PI*.48} penumbra={.75} color={treatment.warmColor} intensity={settings.warm*treatment.warm} castShadow={outside} shadow-intensity={settings.shadows} shadow-mapSize={[512,512]} shadow-bias={-.001} shadow-normalBias={.015} distance={42} decay={2}/>
      <pointLight position={[6,8,-3]} color={treatment.coolColor} intensity={settings.cool*treatment.cool} distance={40} decay={2}/>
    </>}
  </group>
  {ready && <CelestialBody year={year} glareActive={outside&&!optimised} twinkleActive={outside&&!reduced&&!optimised} lighting={!optimised}/>}
  {ready && year==='2025' && <RainClouds reduced={reduced||optimised}/>}
  {ready && rain && <CityRain reduced={reduced}/>}
  </>;
}
