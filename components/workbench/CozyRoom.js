// Builds the room shell, desk, drawers, window, and glasses around the separately loaded interactive props.
// WorkbenchScene supplies selection and lens state while this component owns shared procedural materials.
import GlassesDrawer from './GlassesDrawer';
import DeskGlasses from './DeskGlasses';
import InteractiveObject from './InteractiveObject';
import WindowShutter from './WindowShutter';
import { WINDOW_CENTER_X } from './cityLoadProgress.mjs';
import { RAIN_FRAGMENT_SHADER, RAIN_VERTEX_SHADER, buildRainStreaksGeometry, createRainUniforms } from './rainMaterial';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CanvasTexture, Color, Matrix4, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';

let cachedWindowGlassTexture = null;
function getWindowGlassTexture() {
  if (cachedWindowGlassTexture) return cachedWindowGlassTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Subtle dark tint matching the base pane so exterior city lights remain crisp.
  ctx.fillStyle = 'rgba(16, 37, 50, 0.06)';
  ctx.fillRect(0, 0, 512, 512);

  // Soft perimeter darkening + subtle 4-pane mullion bevel tint.
  const edgeGrad = ctx.createRadialGradient(256, 256, 120, 256, 256, 360);
  edgeGrad.addColorStop(0, 'rgba(16, 37, 50, 0)');
  edgeGrad.addColorStop(1, 'rgba(10, 24, 34, 0.14)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = 'rgba(130, 176, 194, 0.032)';
  ctx.fillRect(250, 0, 12, 512);
  ctx.fillRect(0, 260, 512, 12);

  ctx.save();
  ctx.translate(256, 256);
  ctx.rotate(-0.42);
  const sheenWarm = ctx.createLinearGradient(-320, -90, -140, 110);
  sheenWarm.addColorStop(0, 'rgba(255, 224, 184, 0)');
  sheenWarm.addColorStop(0.5, 'rgba(255, 224, 184, 0.036)');
  sheenWarm.addColorStop(1, 'rgba(255, 224, 184, 0)');
  ctx.fillStyle = sheenWarm;
  ctx.fillRect(-340, -340, 240, 680);

  const sheenCool = ctx.createLinearGradient(80, -120, 250, 120);
  sheenCool.addColorStop(0, 'rgba(140, 190, 235, 0)');
  sheenCool.addColorStop(0.5, 'rgba(140, 190, 235, 0.03)');
  sheenCool.addColorStop(1, 'rgba(140, 190, 235, 0)');
  ctx.fillStyle = sheenCool;
  ctx.fillRect(60, -340, 210, 680);
  ctx.restore();

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  cachedWindowGlassTexture = texture;
  return texture;
}

let cachedContactShadowTexture = null;
function getContactShadowTexture() {
  if (cachedContactShadowTexture) return cachedContactShadowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(8, 12, 11, 0.92)');
  grad.addColorStop(0.48, 'rgba(8, 12, 11, 0.44)');
  grad.addColorStop(1, 'rgba(8, 12, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  cachedContactShadowTexture = texture;
  return texture;
}

let cachedEdgeShadowTexture = null;
function getEdgeShadowTexture() {
  if (cachedEdgeShadowTexture) return cachedEdgeShadowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 16; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  // Bottom edge (uv.y = 0) holds darkest AO fading smoothly upward to transparent.
  const grad = ctx.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, 'rgba(8, 12, 11, 0.9)');
  grad.addColorStop(0.45, 'rgba(8, 12, 11, 0.28)');
  grad.addColorStop(1, 'rgba(8, 12, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 64);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  cachedEdgeShadowTexture = texture;
  return texture;
}

const CONTACT_SHADOW_SPOTS = [
  // Desk props (desktop top is y = -1.5)
  { pos: [-3.35, -1.495, -.45], size: [1.05, 1.05], opacity: .34 }, // DeskLamp
  { pos: [-3.65, -1.495, 1.05], size: [1.35, .72], opacity: .36 }, // Radio
  { pos: [-1.15, -1.495, -.62], size: [1.35, .95], opacity: .28 }, // PaperPile
  { pos: [-1.7, -1.495, .65], size: [1.35, 1.75], opacity: .3 }, // Notebook
  { pos: [1.5, -1.495, -.22], size: [1.65, 1.15], opacity: .4 }, // Monitor stand
  { pos: [1.5, -1.495, 1.12], size: [2.5, .95], opacity: .32 }, // Keyboard
  { pos: [3.15, -1.495, 1.18], size: [1.05, 1.05], opacity: .28 }, // DeskCat
  { pos: [4.25, -1.495, -.65], size: [.95, .62], opacity: .34 }, // PhotoFrame
  { pos: [-4.02, -1.495, -1.11], size: [1.1, 1.0], opacity: .32 }, // Pascal
  // Floor props (floor top is y = -4.8)
  { pos: [1.5, -4.795, 3.65], size: [2.55, 2.55], opacity: .42 }, // Chair
  { pos: [6.53, -4.795, .13], size: [1.75, 1.75], opacity: .38 }, // Stool
  { pos: [-6.65, -4.795, .2], size: [2.25, 2.25], opacity: .38, skip2021: true }, // Plant
  { pos: [-3.15, -4.795, -.12], size: [2.7, 4.1], opacity: .34 }, // Left desk cabinet
  { pos: [4.35, -4.795, -.05], size: [1.2, 4.0], opacity: .32 }, // Right desk leg
];

const CORNER_AO_STRIPS = [
  { pos: [7.35, -4.35, -2.97], size: [33.3, .9], rot: [0, 0, 0], opacity: .26 },
  { pos: [-9.07, -4.35, 21.8], size: [50, .9], rot: [0, Math.PI / 2, 0], opacity: .26 },
  { pos: [-8.68, 9.6, -3.09], size: [28.8, 1.05], rot: [0, 0, -Math.PI / 2], opacity: .22 },
  { pos: [0, -2.18, -1.79], size: [9.4, .8], rot: [0, 0, Math.PI], opacity: .3 },
  { pos: [0, -2.28, -3.09], size: [10.4, 1.1], rot: [0, 0, Math.PI], opacity: .24 },
];

function RoomAOOverlays({ roomYear }) {
  const contactMap = useMemo(() => getContactShadowTexture(), []);
  const edgeMap = useMemo(() => getEdgeShadowTexture(), []);
  const planeGeometry = useMemo(() => new PlaneGeometry(1, 1), []);
  useEffect(() => () => planeGeometry.dispose(), [planeGeometry]);
  return <group>
    {CONTACT_SHADOW_SPOTS.filter(s => !(s.skip2021 && roomYear === '2021')).map((spot, idx) => (
      <mesh key={`c-${idx}`} geometry={planeGeometry} position={spot.pos} rotation={[-Math.PI / 2, 0, 0]} scale={[spot.size[0], spot.size[1], 1]} raycast={() => null}>
        <meshBasicMaterial map={contactMap} transparent opacity={spot.opacity} depthWrite={false} />
      </mesh>
    ))}
    {CORNER_AO_STRIPS.map((strip, idx) => (
      <mesh key={`e-${idx}`} geometry={planeGeometry} position={strip.pos} rotation={strip.rot} scale={[strip.size[0], strip.size[1], 1]} raycast={() => null}>
        <meshBasicMaterial map={edgeMap} transparent opacity={strip.opacity} depthWrite={false} />
      </mesh>
    ))}
  </group>;
}

let cachedWoodTexture = null;
function getWoodTexture() {
  if (cachedWoodTexture) return cachedWoodTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a98360'; ctx.fillRect(0, 0, 1024, 256);
  // Deterministic fine grain, running along the length of the desktop.
  for (let i = 0; i < 210; i++) {
    const y = i * 1.25;
    ctx.strokeStyle = i % 3 === 0 ? '#51351d20' : '#e8cba21a';
    ctx.lineWidth = i % 7 === 0 ? 1.6 : .6;
    ctx.beginPath();
    for (let x = 0; x <= 1024; x += 8) {
      const offset = Math.sin(x * .008 + i * .7) * 2 + Math.sin(x * .021 + i) * .7;
      if (!x) ctx.moveTo(x, y + offset); else ctx.lineTo(x, y + offset);
    }
    ctx.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  cachedWoodTexture = texture;
  return texture;
}

const _matrix = new Matrix4();
const _pos = new Vector3();
const _scale = new Vector3();
const _color = new Color();

function StaticBlocks({ blocks, roughness = .8 }) {
  const meshRef = useRef(null);
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    blocks.forEach((b, i) => {
      _pos.set(b.position[0], b.position[1], b.position[2]);
      _scale.set(b.size[0], b.size[1], b.size[2]);
      _matrix.makeScale(_scale.x, _scale.y, _scale.z);
      _matrix.setPosition(_pos);
      mesh.setMatrixAt(i, _matrix);
      _color.set(b.color);
      mesh.setColorAt(i, _color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [blocks]);
  return <instancedMesh ref={meshRef} args={[undefined, undefined, blocks.length]} castShadow receiveShadow>
    <boxGeometry args={[1, 1, 1]} />
    <meshStandardMaterial roughness={roughness} />
  </instancedMesh>;
}

function Block({ position, size, color, map, roughness = .85 }) {
  return <mesh position={position} castShadow receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} map={map} roughness={roughness} />
  </mesh>;
}

const WINDOW_RAIN_SPECS=Array.from({length:76},(_,index)=>{
  const hash=n=>((Math.sin(index*17.13+n*63.71)*29431.71)%1+1)%1;
  const depth=hash(1);
  return {
    x:-1.75+hash(2)*3.5,
    y:-2.2+hash(3)*4.4,
    z:-.01-depth*.04,
    length:.26+(1-depth)*.36+hash(4)*.14,
    width:.016+(1-depth)*.012,
    speed:5.4+(1-depth)*3.6+hash(5)*1.2,
    slant:-.14-(hash(6)-.5)*.02,
    alpha:.28+(1-depth)*.34+hash(7)*.1,
    phase:hash(8),
  };
});
const TRICKLE_DROPS=[
  {x:-1.18,y:1.5,r:.028,speed:.32,phase:.4},
  {x:-.62,y:.7,r:.022,speed:.24,phase:1.7},
  {x:-.12,y:1.8,r:.031,speed:.38,phase:2.9},
  {x:.38,y:.2,r:.024,speed:.27,phase:4.1},
  {x:.86,y:1.2,r:.029,speed:.34,phase:5.2},
  {x:1.24,y:-.4,r:.021,speed:.22,phase:3.3},
];
const GLASS_DROPLETS=[
  {x:-1.28,y:1.62,r:.032,stretch:1.18,opacity:.32},
  {x:-.88,y:.74,r:.02,stretch:1.42,opacity:.26},
  {x:-.42,y:1.35,r:.025,stretch:1.12,opacity:.34},
  {x:.06,y:.28,r:.017,stretch:1.55,opacity:.24},
  {x:.44,y:1.7,r:.028,stretch:1.24,opacity:.3},
  {x:.82,y:.92,r:.021,stretch:1.38,opacity:.28},
  {x:1.26,y:1.42,r:.016,stretch:1.2,opacity:.25},
  {x:-1.08,y:-.18,r:.023,stretch:1.32,opacity:.28},
  {x:.68,y:-.62,r:.029,stretch:1.18,opacity:.3},
  {x:-1.38,y:-.92,r:.018,stretch:1.3,opacity:.24},
  {x:.22,y:-1.24,r:.024,stretch:1.26,opacity:.27},
  {x:1.08,y:-1.46,r:.019,stretch:1.4,opacity:.24},
];

function RainWindow({ reduced }) {
  const trickles=useRef([]);
  const trickleY=useRef(TRICKLE_DROPS.map(drop=>drop.y));
  const invalidate=useThree(state=>state.invalidate);
  const geometry=useMemo(()=>buildRainStreaksGeometry(WINDOW_RAIN_SPECS),[]);
  const uniforms=useMemo(()=>createRainUniforms({
    color:'#b5d0d3',
    minX:-1.75,
    width:3.5,
    minY:-2.25,
    height:4.5,
    billboard:false,
    clipRect:[-1.64,1.64,-2.14,2.14],
  }),[]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  useEffect(()=>{invalidate();},[invalidate,reduced]);
  useFrame((state,delta)=>{
    if(reduced)return;
    const dt=Math.min(delta,.05);
    uniforms.uTime.value+=dt;
    trickles.current.forEach((node,index)=>{
      if(!node)return;
      const spec=TRICKLE_DROPS[index];
      // Pulsing gravity slip makes droplets hesitate briefly then glide down the glass.
      const surge=.55+.45*Math.sin(uniforms.uTime.value*2.2+spec.phase);
      let y=trickleY.current[index]-dt*spec.speed*(.45+surge);
      if(y<-2.05)y=2.05;
      trickleY.current[index]=y;
      node.position.set(spec.x+Math.sin(y*6.5+spec.phase)*.012,y,.064);
    });
    state.invalidate();
  });
  return <group>
    <mesh geometry={geometry} frustumCulled={false} raycast={()=>null}>
      <shaderMaterial uniforms={uniforms} vertexShader={RAIN_VERTEX_SHADER} fragmentShader={RAIN_FRAGMENT_SHADER}
        transparent depthWrite={false}/>
    </mesh>
    {TRICKLE_DROPS.map((drop,index)=><group key={`trickle-${index}`} ref={node=>{trickles.current[index]=node;}} position={[drop.x,drop.y,.064]}>
      <mesh position={[0,.16,-.001]} raycast={()=>null}>
        <planeGeometry args={[drop.r*.45,.32]}/>
        <meshBasicMaterial color="#a6c3c6" transparent opacity={.14} depthWrite={false} toneMapped={false}/>
      </mesh>
      <mesh scale={[1,1.35,1]} raycast={()=>null}>
        <circleGeometry args={[drop.r,14]}/>
        <meshBasicMaterial color="#95b3b7" transparent opacity={.46} depthWrite={false} toneMapped={false}/>
      </mesh>
      <mesh position={[-drop.r*.26,drop.r*.32,.002]} raycast={()=>null}>
        <circleGeometry args={[drop.r*.28,10]}/>
        <meshBasicMaterial color="#eef8f5" transparent opacity={.68} depthWrite={false} toneMapped={false}/>
      </mesh>
    </group>)}
    {GLASS_DROPLETS.map((drop,index)=><group key={`glass-${index}`} position={[drop.x,drop.y,.062]} scale={[1,drop.stretch,1]}>
      <mesh raycast={()=>null}><circleGeometry args={[drop.r,14]}/><meshBasicMaterial color="#9fb9bd" transparent opacity={drop.opacity} depthWrite={false} toneMapped={false}/></mesh>
      <mesh position={[-drop.r*.24,drop.r*.28,.002]} raycast={()=>null}><circleGeometry args={[drop.r*.27,10]}/><meshBasicMaterial color="#eef8f5" transparent opacity={.52} depthWrite={false} toneMapped={false}/></mesh>
    </group>)}
  </group>;
}

function WindowWeather({ year, reduced }) {
  const day=year==='2021',rain=year==='2025';
  if(year==='2026')return null;
  return <group position={[WINDOW_CENTER_X,1.6,-3.36]}>
    <mesh><planeGeometry args={[3.34,4.34]}/><meshBasicMaterial color={day?'#e5c58f':'#49666b'} transparent opacity={day ? .1 : .24} depthWrite={false}/></mesh>
    {rain&&<RainWindow reduced={reduced}/>}
  </group>;
}

export default function CozyRoom({ roomYear='2026', cityReady=true, keyboardTarget, registerRoomAction, onWindowSelect, onHover, reduced, optimised=false, wearingGlasses, glassesPlacement, glassesLens, onWearGlasses }) {
  const wood = useMemo(() => getWoodTexture(), []);
  const glassTexture = useMemo(() => getWindowGlassTexture(), []);
  const wall = '#63695e';
  const trim = '#343d38';
  const roomBlocks = useMemo(() => [
    { position: [7.35, -4.9, 24.8], size: [33.5, .2, 56], color: '#473e34' },
    { position: [7.35, -2.7, -3.2], size: [33.3, 4.2, .2], color: wall },
    { position: [7.35, 13.9, -3.2], size: [33.3, 20.2, .2], color: wall },
    { position: [-7.15, 1.6, -3.2], size: [4.3, 4.4, .2], color: wall },
    { position: [11.2, 1.6, -3.2], size: [25.6, 4.4, .2], color: wall },
    { position: [-9.3, 9.6, 21.8], size: [.2, 28.8, 50], color: '#596156' },
    { position: [24, 9.6, 24.8], size: [.2, 28.8, 56], color: wall },
    { position: [7.35, 24.1, 24.8], size: [33.5, .2, 56], color: '#7c8075' },
    { position: [7.35, -4.64, -3.04], size: [33.3, .32, .12], color: trim },
    { position: [-9.14, -4.64, 21.8], size: [.12, .32, 50], color: trim },
    { position: [23.84, -4.64, 24.8], size: [.12, .32, 56], color: trim },
    { position: [-4.35, -3.32, -.05], size: [.28, 2.95, 3.65], color: '#343c37' },
    { position: [-4.35, -4.8, -.05], size: [.5, .08, 3.8], color: '#252d29' },
    { position: [4.35, -3.32, -.05], size: [.28, 2.95, 3.65], color: '#343c37' },
    { position: [4.35, -4.8, -.05], size: [.5, .08, 3.8], color: '#252d29' },
    { position: [-3.15, -3.03, 1.78], size: [.65, .065, .09], color: '#33413a' },
    { position: [-3.15, -3.84, 1.78], size: [.65, .065, .09], color: '#33413a' },
    { position: [0, -3.7, -1.7], size: [8.5, .16, .18], color: '#343c37' },
  ], []);
  const windowBlocks = useMemo(() => [
    { position: [WINDOW_CENTER_X - 1.7, 1.6, -3.05], size: [.17, 4.65, .34], color: '#b5b5a1' },
    { position: [WINDOW_CENTER_X + 1.7, 1.6, -3.05], size: [.17, 4.65, .34], color: '#b5b5a1' },
    { position: [WINDOW_CENTER_X, -.6, -3.05], size: [3.55, .18, .34], color: '#b5b5a1' },
    { position: [WINDOW_CENTER_X, 3.8, -3.05], size: [3.55, .18, .34], color: '#b5b5a1' },
    { position: [WINDOW_CENTER_X, 1.6, -3.01], size: [.09, 4.3, .2], color: '#a2a996' },
    { position: [WINDOW_CENTER_X, 1.5, -2.99], size: [3.3, .09, .22], color: '#a2a996' },
    { position: [WINDOW_CENTER_X, -.75, -2.87], size: [3.85, .16, .75], color: '#bca98a' },
    { position: [WINDOW_CENTER_X + .14, .85, -2.84], size: [.07, .34, .08], color: '#788378' },
  ], []);
  const windowLoading = !cityReady;
  const windowLabel = windowLoading
    ? 'Window · loading city…'
    : roomYear === '2021'
      ? 'Window · daylight'
      : roomYear === '2025'
        ? 'Window · rainy city'
        : 'Window · city after dark';
  return <group>
    {/* Extra room to the left of the window for future props; floor and trim meet the moved corner. */}
    <StaticBlocks blocks={roomBlocks} />
    <InteractiveObject focused={keyboardTarget==='window'} label={windowLabel} loading={windowLoading} onHover={onHover} onFocus={windowLoading ? undefined : onWindowSelect}><group onClick={event => {
      event.stopPropagation();
      if (event.delta > 5) return;
      if (windowLoading) {
        window.dispatchEvent(new CustomEvent('cursor-loading-pulse'));
        return;
      }
      onWindowSelect();
    }}>
    {/* Click the window to explore the city. */}
    <WindowWeather year={roomYear} reduced={reduced}/>
    <WindowShutter reduced={reduced}/>
    <mesh position={[WINDOW_CENTER_X, 1.6, -3.33]}>
      <planeGeometry args={[3.4, 4.4]} />
      <meshBasicMaterial
        key={optimised ? 'glass-opt' : 'glass-tex'}
        map={optimised ? null : glassTexture}
        color={optimised ? '#102532' : '#ffffff'}
        transparent
        opacity={optimised ? .06 : 1}
        depthWrite={false}
      />
    </mesh>
    <StaticBlocks blocks={windowBlocks} roughness={.7} />
    </group></InteractiveObject>
    {/* Full desktop, apron, inset legs and a lower stretcher. Monitor rests at y=-1.5. */}
    <Block position={[0, -1.64, -.05]} size={[10, .28, 4.3]} color="#e3c29c" map={wood} roughness={.6} />
    <Block position={[0, -1.91, -1.76]} size={[9.4, .34, .12]} color="#75563b" map={wood} />
    {/* Three inset drawers; leave the center clear for a chair. */}
    {/* Cabinet shell leaves the top drawer cavity open. */}
    {[-4.12,-2.18].map(x => <Block key={x} position={[x,-3.12,-.12]} size={[.11,2.6,3.45]} color="#6e5039" map={wood}/>)}
    <Block position={[-3.15,-3.52,-.12]} size={[1.85,1.8,3.45]} color="#6e5039" map={wood}/>
    <Block position={[-3.15,-2.22,-1.8]} size={[1.85,.8,.1]} color="#6e5039" map={wood}/>
    <GlassesDrawer keyboardFocused={keyboardTarget==='drawer'} registerRoomAction={registerRoomAction} wood={wood} reduced={reduced} onHover={onHover}/>
    {roomYear==='2026' && <DeskGlasses placement={glassesPlacement} keyboardTarget={keyboardTarget} registerRoomAction={registerRoomAction} onHover={onHover} wearingLens={wearingGlasses?glassesLens:null} onWear={onWearGlasses} optimised={optimised}/>}
    {[-3.08,-3.89].map(y => <Block key={y} position={[-3.15,y,1.66]} size={[1.9,.73,.12]} color="#ba9168" map={wood} roughness={.65}/>)}
    {!optimised && <RoomAOOverlays roomYear={roomYear} />}
  </group>;
}
