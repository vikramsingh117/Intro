// Animates the distant city plane along a camera-relative route with subtle banking and contrails.
// Rendering pauses when the scene is inactive or hidden, while reduced motion holds the aircraft stationary.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { Box3, Vector3 } from 'three';
import { RoomGLTFLoader } from './gltfLoader';

const PLANE_SIZE = 2.1;
const FLIGHT_SPEED = .18;
const PLANE_LIGHT={
  '2021':{color:'#f0e8da',intensity:.45},
  '2025':{color:'#d4e4f2',intensity:.9},
  '2026':{color:'#dceaff',intensity:1.35},
};

export default function FlyingPlane({ active, reduced, settings, year='2026', posRef }) {
  const { scene } = useLoader(RoomGLTFLoader, '/models/plane/optimized.gltf');
  const { gl, invalidate } = useThree();
  const aircraft = useRef(null), elapsed = useRef(22);
  const [visible,setVisible] = useState(true);
  const { model, materials } = useMemo(() => {
    const model = scene.clone(true), materials=[];
    const bounds = new Box3().setFromObject(model);
    const center = bounds.getCenter(new Vector3());
    const extent = bounds.getSize(new Vector3());
    const scale = PLANE_SIZE / Math.max(extent.x,extent.y,extent.z);
    model.scale.multiplyScalar(scale);
    model.position.sub(center.multiplyScalar(scale));
    model.traverse(node => {
      if(!node.isMesh)return;
      const tune=original=>{
        const material=original.clone();
        // Replace dark military camo map on solid fuselage/wings with a clean light finish so the body reads clearly at night.
        if(!material.transparent && !material.alphaTest && material.map){
          material.map=null;
        }
        if(material.color)material.color.set('#edf3fc');
        material.emissive.set('#dceaff');
        material.emissiveIntensity=1.35;
        material.roughness=0.45;
        material.needsUpdate=true;
        materials.push(material);return material;
      };
      node.material=Array.isArray(node.material)?node.material.map(tune):tune(node.material);
    });
    return {model,materials};
  },[scene]);
  useEffect(()=>{
    const light=PLANE_LIGHT[year]||PLANE_LIGHT['2026'];
    materials.forEach(material=>{material.emissive.set(light.color);material.emissiveIntensity=light.intensity;});
    invalidate();
  },[year,materials,invalidate]);
  const route = useMemo(() => {
    const right = new Vector3(settings.cameraZ-settings.targetZ,0,settings.targetX-settings.cameraX).normalize();
    return {right, center:new Vector3(settings.targetX,settings.y+5,settings.targetZ), yaw:Math.atan2(-right.x,-right.z)};
  },[settings]);
  useEffect(()=>()=>materials.forEach(material=>material.dispose()),[materials]);
  useEffect(()=>{
    let intersecting=true;
    const update=()=>setVisible(intersecting&&!document.hidden);
    const observer=new IntersectionObserver(entries=>{intersecting=entries[0].isIntersecting;update();});
    observer.observe(gl.domElement);document.addEventListener('visibilitychange',update);update();
    return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',update);};
  },[gl]);
  useEffect(()=>{invalidate();},[active,reduced,visible,route,invalidate]);
  useFrame((state,delta)=>{
    if(!aircraft.current)return;
    const moving=active&&visible&&!reduced;
    if(moving)elapsed.current=(elapsed.current+Math.min(delta,.05)*FLIGHT_SPEED)%48;
    const offset=reduced?0:elapsed.current-24;
    aircraft.current.position.copy(route.center).addScaledVector(route.right,offset);
    aircraft.current.rotation.set(0,route.yaw,reduced?0:Math.sin(elapsed.current*.18)*.025);
    if(posRef)posRef.current.copy(aircraft.current.position);
    if(moving)state.invalidate();
  });
  return <group ref={aircraft} scale={.65} position={route.center} rotation={[0,route.yaw,0]}>
    <primitive object={model}/>
    <group scale={PLANE_SIZE / 3.2}>
    {/* Short twin contrails, widening and fading behind the direction of travel. */}
    {[-.55,.55].map(x => <group key={x}>
      {Array.from({length:12},(_,index) => <mesh key={index}
        position={[x,-.12,.65+index*.24]} rotation={[Math.PI/2,0,0]} raycast={()=>null}>
        <cylinderGeometry args={[.012+index*.003,.015+index*.003,.25,6]}/>
        <meshBasicMaterial color="#c3d2df" transparent opacity={.16*(1-index/12)**1.5} depthWrite={false} toneMapped={false}/>
      </mesh>)}
    </group>)}
    <mesh position={[-1.48,-.12,-.2]}><sphereGeometry args={[.016,8,6]}/><meshBasicMaterial color="#ff6259" toneMapped={false}/></mesh>
    <mesh position={[1.48,-.12,-.2]}><sphereGeometry args={[.016,8,6]}/><meshBasicMaterial color="#8ee6ac" toneMapped={false}/></mesh>
    <mesh position={[0,.15,1.05]}><sphereGeometry args={[.012,8,6]}/><meshBasicMaterial color="#e4ecff" toneMapped={false}/></mesh>
    </group>
  </group>;
}
