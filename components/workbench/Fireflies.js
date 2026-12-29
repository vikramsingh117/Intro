// Animates a three-firefly swarm through the plant, monitor, chair, lights, and radio.
// Fireflies skip expensive shadow-map casting so stationary-light shadow caches stay valid while the swarm flies.
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { AnimationMixer, Box3, Quaternion, Vector3 } from 'three';
import { RoomGLTFLoader } from './gltfLoader';
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils';

const MODEL_URL = '/models/firefly/optimized.gltf';
import { LOOP_SECONDS, SWARM, choreography, liveFireflies } from './fireflyChoreography.mjs';
const MODEL_FORWARD = new Vector3(0, -1, 0);
const RECOIL_AXIS = new Vector3(0, 0, 1);
function Firefly({ optimised, paused, source, animations, config, reduced, onLightHit, strikerLight }) {
  const group = useRef(null);
  const elapsed = useRef(0);
  const impactCycle = useRef(-1);
  const actions = useRef({ fly: null, idle: null });
  const { invalidate } = useThree();
  const point = useMemo(() => new Vector3(), []);
  const tangent = useMemo(() => new Vector3(), []);
  const orientation = useMemo(() => new Quaternion(), []);
  const recoilRoll = useMemo(() => new Quaternion(), []);
  const { model, mixer, materials } = useMemo(() => {
    const clone = cloneSkeleton(source);
    const materials = [];
    clone.traverse(node => {
      if (!node.isMesh) return;
      node.castShadow = false;
      node.receiveShadow = false;
      const tune = material => {
        const copy = material.clone();
        if (copy.name === 'M_Firefly') copy.emissiveIntensity = 7;
        materials.push(copy);
        return copy;
      };
      node.material = Array.isArray(node.material) ? node.material.map(tune) : tune(node.material);
    });
    const bounds = new Box3().setFromObject(clone);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const scale = .1232 / Math.max(size.x, size.y, size.z);
    clone.scale.multiplyScalar(scale);
    clone.position.sub(center.multiplyScalar(scale));
    return { model: clone, mixer: new AnimationMixer(clone), materials };
  }, [source]);
  useEffect(() => {
    const flyClip = animations.find(animation => animation.name.includes('Landed_Fly')) || animations[0];
    const idleClip = animations.find(animation => animation.name.includes('Landed_Idol'));
    const fly = flyClip ? mixer.clipAction(flyClip) : null;
    const idle = idleClip ? mixer.clipAction(idleClip) : null;
    if (fly) { fly.time = config.seed % fly.getClip().duration; fly.setEffectiveTimeScale(config.wingSpeed); fly.play(); }
    if (idle) { idle.time = config.seed % idle.getClip().duration; idle.setEffectiveWeight(0); idle.play(); }
    actions.current = { fly, idle };
    invalidate();
    return () => {
      actions.current = { fly: null, idle: null };
      liveFireflies.delete(config.seed);
      mixer.stopAllAction();
      mixer.uncacheRoot(model);
      materials.forEach(material => material.dispose());
    };
  }, [animations, config.seed, config.wingSpeed, invalidate, materials, mixer, model]);
  useEffect(() => { if (!paused && !reduced && !optimised) invalidate(); }, [paused, reduced, optimised, invalidate]);
  useFrame((_, delta) => {
    if (!group.current) return;
    if (reduced || optimised) {
      group.current.position.set(-6.2 + config.offset[0], -.2 + config.offset[1], .2 + config.offset[2]);
      return;
    }
    if (paused) return;
    elapsed.current += Math.min(delta, .05);
    const flightTime = elapsed.current;
    const cycleNumber = Math.floor(flightTime / LOOP_SECONDS);
    const cycleTime = flightTime % LOOP_SECONDS;
    if (config.striker && cycleTime >= 19 && impactCycle.current !== cycleNumber) {
      impactCycle.current = cycleNumber;
      onLightHit?.();
    }
    const resting = choreography(flightTime, config, point, tangent);
    group.current.position.copy(point);
    if (config.striker && strikerLight?.current) strikerLight.current.position.copy(point);
    // The reusable position vector stays owned by this firefly; pixel consumers only read it.
    const sample = liveFireflies.get(config.seed);
    if (sample) sample.time = flightTime;
    else liveFireflies.set(config.seed, { point, time: flightTime });
    orientation.setFromUnitVectors(MODEL_FORWARD, tangent);
    const recoiling = config.striker && cycleTime >= 19 && cycleTime < 19.7;
    if (recoiling) {
      const recoilProgress = (cycleTime - 19) / .7;
      recoilRoll.setFromAxisAngle(RECOIL_AXIS, Math.sin(recoilProgress * Math.PI) * 1.05);
      orientation.multiply(recoilRoll);
    }
    group.current.quaternion.slerp(orientation, recoiling ? .55 : resting ? .08 : .14);
    actions.current.fly?.setEffectiveWeight(resting ? 0 : 1);
    actions.current.idle?.setEffectiveWeight(resting ? 1 : 0);
    mixer.update(Math.min(delta, .05) * 1.35);
  });
  return <group ref={group}>
    <primitive object={model}/>
    <mesh scale={.8} raycast={()=>null}>
      <sphereGeometry args={[.0192, 10, 7]}/>
      <meshStandardMaterial color="#fff6a8" emissive="#ceff45" emissiveIntensity={8} toneMapped={false}/>
    </mesh>
  </group>;
}

function FireflySwarm({ optimised, paused, reduced, onLightHit, strikerLight }) {
  const { scene, animations } = useLoader(RoomGLTFLoader, MODEL_URL);
  return <>
    {SWARM.map(config => <Firefly optimised={optimised} paused={paused} key={config.seed} source={scene} animations={animations} config={config} reduced={reduced} onLightHit={onLightHit} strikerLight={strikerLight}/>)}
  </>;
}

export default function Fireflies({ optimised = false, paused = false, reduced = false, onLightHit, strikerLight: hoistedStrikerLight }) {
  const localStrikerLight = useRef(null);
  const strikerLight = hoistedStrikerLight || localStrikerLight;
  const { invalidate } = useThree();
  useEffect(() => {
    const light = strikerLight.current;
    if (light) {
      light.intensity = !optimised && !reduced ? 2.4 : 0;
      invalidate();
    }
    return () => {
      if (light) light.intensity = 0;
    };
  }, [strikerLight, optimised, reduced, invalidate]);
  useEffect(() => {
    if (paused || reduced || optimised) return undefined;
    const id = window.setInterval(() => {
      if (!document.hidden) invalidate();
    }, 45);
    return () => window.clearInterval(id);
  }, [invalidate, optimised, paused, reduced]);
  return <group name="Firefly swarm">
    {!hoistedStrikerLight && !optimised && <pointLight ref={localStrikerLight} color="#d9ff72" intensity={2.4} distance={1.75} decay={2}/>}
    <Suspense fallback={null}>
      <FireflySwarm optimised={optimised} paused={paused} reduced={reduced} onLightHit={onLightHit} strikerLight={strikerLight}/>
    </Suspense>
  </group>;
}

useLoader.preload(RoomGLTFLoader, MODEL_URL);
