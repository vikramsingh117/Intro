// Renders the draggable hanging fixture, rope physics, illumination, and power state.
// It responds to basket scoring, room controls, and Fireflies impact events from WorkbenchScene.
import useBasketPulse from './useBasketPulse';
import useTrackedState from './useTrackedState';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { Box3, Object3D, Plane, Vector3 } from 'three';
import { RoomGLTFLoader } from './gltfLoader';
import InteractiveObject from './InteractiveObject';
import useSwitchSound from './useSwitchSound';
import { kickLightRope, createLightRope, stepLightRope } from './lightRope.mjs';
import { ceilingLightBridge } from './ceilingLightBridge';
import { ModelBoundaryBox, ModelLoadSignal } from './ModelLoadingBoundary';

const CEILING_HEIGHT = 24;
// Keep the shade in the room framing while retaining the ceiling connection.
const HANG_HEIGHT = 7.2;
const NECK_OFFSET=2.96;
const ROPE_LENGTH=CEILING_HEIGHT-HANG_HEIGHT+NECK_OFFSET;
function CeilingFixtureModel({ on, basketScore, fireflyFlicker, reduced, onLightReady }) {
  const { scene } = useLoader(RoomGLTFLoader, '/models/ceiling-light/optimized.gltf');
  const { invalidate } = useThree();
  const { model, lightPosition, materials, bulbMaterials, geometries } = useMemo(() => {
    const model = scene.clone(true), materials = [], bulbMaterials = [], geometries = [];
    const bounds = new Box3().setFromObject(model), center = bounds.getCenter(new Vector3());
    const scale = 4 / bounds.getSize(new Vector3()).y;
    const bulbBounds = new Box3();
    model.traverse(node => {
      if (!node.isMesh) return;
      const isBulb = node.name.includes('LightBulb');
      if (isBulb) bulbBounds.union(new Box3().setFromObject(node));
      if (!isBulb) {
        // Replace the asset's baked-in straight cable with the simulated wire.
        const geometry = node.geometry.clone(), positions = geometry.attributes.position;
        const cutoff = bounds.max.y - NECK_OFFSET / scale, vertex = new Vector3();
        const indices = [], index = geometry.index, count = index ? index.count : positions.count;
        for (let i = 0; i < count; i += 3) {
          const a = index ? index.getX(i) : i, b = index ? index.getX(i + 1) : i + 1, c = index ? index.getX(i + 2) : i + 2;
          if (vertex.fromBufferAttribute(positions, a).applyMatrix4(node.matrixWorld).y <= cutoff + .00001 &&
             vertex.fromBufferAttribute(positions, b).applyMatrix4(node.matrixWorld).y <= cutoff + .00001 &&
             vertex.fromBufferAttribute(positions, c).applyMatrix4(node.matrixWorld).y <= cutoff + .00001) {
            indices.push(a, b, c);
          }
        }
        geometry.setIndex(indices);
        geometry.computeBoundingBox(); geometry.computeBoundingSphere();
        node.geometry = geometry; geometries.push(geometry);
      }
      // Avoid magnifying the shade into wall-sized silhouettes from nearby lights.
      node.castShadow = false; node.receiveShadow = !isBulb;
      const copy = source => {
        const material = source.clone(); materials.push(material);
        if (isBulb) {
          material.emissive.set('#ffd29a');
          // Keep the bulb luminous without triggering Three.js's extra full-scene transmission pass.
          material.transmission = 0; material.transparent = true; material.opacity = .92; material.roughness = .3;
          bulbMaterials.push(material);
        }
        return material;
      };
      node.material = Array.isArray(node.material) ? node.material.map(copy) : copy(node.material);
    });
    const offset = new Vector3(-center.x, -bounds.max.y, -center.z);
    const bulb = bulbBounds.getCenter(new Vector3()).add(offset).multiplyScalar(scale);
    const lightPosition = bulb.clone();
    lightPosition.y = (bulbBounds.min.y + offset.y) * scale - .08;
    model.scale.multiplyScalar(scale); model.position.copy(offset.multiplyScalar(scale));
    return { model, lightPosition, materials, bulbMaterials, geometries };
  }, [scene]);
  useEffect(() => { onLightReady?.(lightPosition); }, [lightPosition, onLightReady]);
  useEffect(() => {
    bulbMaterials.forEach(material => { material.emissiveIntensity = on ? 2.75 : 0; }); invalidate();
  }, [on, bulbMaterials, invalidate]);
  useEffect(() => () => materials.forEach(material => material.dispose()), [materials]);
  useEffect(() => () => geometries.forEach(geometry => geometry.dispose()), [geometries]);
  useBasketPulse(basketScore, reduced, gain => {
    const intensity = gain === null ? (on ? 1 : 0) : gain;
    bulbMaterials.forEach(material => { material.emissiveIntensity = 2.75 * intensity; });
  });
  useFrame(() => {
    const hitTime = fireflyFlicker.current;
    if (hitTime === null) return;
    const t = (performance.now() - hitTime) / 1000;
    const gain = t < .1 ? 1 : t < .42 ? .06 : t < .65 ? .86 : t < 1.3 ? .025 : t < 1.65 ? .64 + (t - 1.3) / .35 * .36 : 1;
    const intensity = on ? gain : 0;
    bulbMaterials.forEach(material => { material.emissiveIntensity = 2.75 * intensity; });
  });
  return <primitive object={model} />;
}

export default function CeilingLight({ optimised = false, basketScore, fireflyHit, keyboardFocused, registerRoomAction, onHover, reduced, interactive=true, onDragging, onPowerChange, onReady, spotLightRef, fillLightRef, lightTarget: hoistedLightTarget }) {
  const [on,setOn]=useState(true);
  useEffect(()=>{onPowerChange?.(on);},[on,onPowerChange]);
  const playSwitch=useSwitchSound();
  const {invalidate,camera}=useThree();
  const fixture=useRef(null),wire=useRef(null),gesture=useRef(null),suppressClick=useRef(false);
  const rope=useRef(null);
  const fireflyFlicker=useRef(null);
  const pixelDrag=useRef(null);
  useEffect(()=>{
    const end=()=>{pixelDrag.current=null;onDragging?.(false);invalidate();};
    const api={
      start(){if(!rope.current||gesture.current)return false;pixelDrag.current={origin:rope.current.points[32].clone(),destination:rope.current.points[32].clone()};onDragging?.(true);return true;},
      move(dx,dy){const drag=pixelDrag.current;if(!drag)return;drag.destination.copy(drag.origin);drag.destination.x=Math.max(-4,Math.min(4,drag.origin.x+dx/25));drag.destination.y=Math.max(-ROPE_LENGTH,Math.min(-ROPE_LENGTH+6,drag.origin.y-dy/25));if(drag.destination.length()>ROPE_LENGTH)drag.destination.setLength(ROPE_LENGTH);rope.current.asleep=false;rope.current.quiet=0;invalidate();},
      kick(impulseX = .026, impulseZ = .011){if(reduced||gesture.current||!rope.current)return false;wireSettled.current=false;kickLightRope(rope.current,impulseX,impulseZ);invalidate();return true;},
      end,
    };
    ceilingLightBridge.api=api;window.addEventListener('blur',end);
    return ()=>{window.removeEventListener('blur',end);end();if(ceilingLightBridge.api===api){ceilingLightBridge.api=null;ceilingLightBridge.x=ceilingLightBridge.y=0;}};
  },[invalidate,onDragging,reduced]);
  const localSpot=useRef(null), localFill=useRef(null);
  const spot=spotLightRef||localSpot;
  const fill=fillLightRef||localFill;
  const lightAnchor=useRef(null);
  const bulbLocalOffset=useRef(new Vector3(0,-3.5,0));
  const worldLightPos=useMemo(()=>new Vector3(),[]);
  const segment=useMemo(()=>new Object3D(),[]);
  const direction=useMemo(()=>new Vector3(),[]);
  const up=useMemo(()=>new Vector3(0,1,0),[]);
  const hit=useMemo(()=>new Vector3(),[]);
  const wireSettled=useRef(false);
  useEffect(()=>{
    rope.current=createLightRope(ROPE_LENGTH,!reduced);
    if(reduced){rope.current.points.forEach((p,i)=>p.set(0,-ROPE_LENGTH*i/32,0));rope.current.previous.forEach((p,i)=>p.copy(rope.current.points[i]));rope.current.asleep=true;}
    wireSettled.current=false;
    invalidate();
  },[reduced,invalidate]);
  useEffect(()=>{
    if (!basketScore || reduced || gesture.current) return;
    wireSettled.current=false;
    kickLightRope(rope.current); invalidate();
  },[basketScore,reduced,invalidate]);
  useEffect(()=>{
    if(!fireflyHit)return;
    fireflyFlicker.current=performance.now();
    if(!reduced&&!gesture.current){wireSettled.current=false;kickLightRope(rope.current);}
    invalidate();
  },[fireflyHit,reduced,invalidate]);
  const release=useCallback(()=>{
    const drag=gesture.current;if(!drag)return;
    gesture.current=null;suppressClick.current=drag.moved;
    if(drag.target.hasPointerCapture(drag.id))drag.target.releasePointerCapture(drag.id);
    onDragging?.(false);invalidate();
  },[onDragging,invalidate]);
  useEffect(()=>{
    window.addEventListener('blur',release);
    return ()=>{window.removeEventListener('blur',release);release();};
  },[release]);
  useEffect(()=>{if(!interactive)release();},[interactive,release]);
  useFrame((_,delta)=>{
    if(!fixture.current||!wire.current||!rope.current)return;
    const state=rope.current;
    const dragTarget=pixelDrag.current?.destination || (gesture.current?.moved?gesture.current.destination:null);
    if(state.asleep&&!dragTarget&&!gesture.current&&wireSettled.current)return;
    wireSettled.current=false;
    stepLightRope(state,delta,dragTarget,optimised);
    const points=state.points,end=points[32];
    fixture.current.position.copy(end);
    ceilingLightBridge.x=end.x*25;
    ceilingLightBridge.y=-(end.y+ROPE_LENGTH)*25;
    direction.subVectors(end,points[31]);
    const blend=1-Math.exp(-8*Math.min(delta,.05));
    const tiltX=state.asleep?0:Math.max(-.3,Math.min(.3,-direction.z));
    const tiltZ=state.asleep?0:Math.max(-.3,Math.min(.3,direction.x));
    fixture.current.rotation.x+=(tiltX-fixture.current.rotation.x)*blend;
    fixture.current.rotation.z+=(tiltZ-fixture.current.rotation.z)*blend;
    for(let i=0;i<32;i++){
      direction.subVectors(points[i+1],points[i]);
      segment.position.copy(points[i]).add(points[i+1]).multiplyScalar(.5);
      segment.scale.set(1,direction.length(),1);
      segment.quaternion.setFromUnitVectors(up,direction.normalize());segment.updateMatrix();
      wire.current.setMatrixAt(i,segment.matrix);
    }
    wire.current.instanceMatrix.needsUpdate=true;
    if(spotLightRef && lightAnchor.current){
      lightAnchor.current.updateWorldMatrix(true,false);
      worldLightPos.copy(bulbLocalOffset.current).applyMatrix4(lightAnchor.current.matrixWorld);
      if(spot.current)spot.current.position.copy(worldLightPos);
      if(fill.current)fill.current.position.set(worldLightPos.x,worldLightPos.y+.08,worldLightPos.z);
      lightTarget.position.set(worldLightPos.x,worldLightPos.y-8,worldLightPos.z);
    }
    const rotating=Math.abs(fixture.current.rotation.x)+Math.abs(fixture.current.rotation.z)>.0001;
    if(!state.asleep||gesture.current||rotating)invalidate();
    else wireSettled.current=true;
  });
  const startDrag=event=>{
    if(!interactive||event.button!==0||gesture.current)return;
    event.stopPropagation();event.nativeEvent.stopImmediatePropagation();
    const normal=camera.getWorldDirection(new Vector3());
    const origin=rope.current.points[32].clone();
    gesture.current={id:event.pointerId,target:event.target,plane:new Plane().setFromNormalAndCoplanarPoint(normal,event.point),start:event.point.clone(),origin,destination:origin.clone(),screenX:event.clientX,screenY:event.clientY,moved:false};
    suppressClick.current=false;event.target.setPointerCapture(event.pointerId);onDragging?.(true);
  };
  const moveDrag=event=>{
    const drag=gesture.current;if(!drag||drag.id!==event.pointerId)return;
    event.stopPropagation();
    if(Math.hypot(event.clientX-drag.screenX,event.clientY-drag.screenY)>5)drag.moved=true;
    if(!drag.moved||!event.ray.intersectPlane(drag.plane,hit))return;
    // World-space pointer delta maps directly to translation, including lifting up.
    drag.destination.copy(hit).sub(drag.start).add(drag.origin);
    drag.destination.x=Math.max(-4,Math.min(4,drag.destination.x));
    drag.destination.z=Math.max(-3,Math.min(3,drag.destination.z));
    drag.destination.y=Math.max(-ROPE_LENGTH,Math.min(-ROPE_LENGTH+6,drag.destination.y));
    if(drag.destination.length()>ROPE_LENGTH)drag.destination.setLength(ROPE_LENGTH);
    rope.current.asleep=false;rope.current.quiet=0;invalidate();
  };
  const localLightTarget=useMemo(()=>{
    const target=new Object3D();
    target.position.set(0,-11.5,0);
    return target;
  },[]);
  const lightTarget=hoistedLightTarget||localLightTarget;
  const syncLightPosition=useCallback(lightPosition=>{
    bulbLocalOffset.current.copy(lightPosition);
    if(spotLightRef && lightAnchor.current){
      lightAnchor.current.updateWorldMatrix(true,false);
      worldLightPos.copy(lightPosition).applyMatrix4(lightAnchor.current.matrixWorld);
      if(spot.current)spot.current.position.copy(worldLightPos);
      if(fill.current)fill.current.position.set(worldLightPos.x,worldLightPos.y+.08,worldLightPos.z);
      lightTarget.position.set(worldLightPos.x,worldLightPos.y-8,worldLightPos.z);
    }else{
      if(spot.current)spot.current.position.copy(lightPosition);
      if(fill.current)fill.current.position.set(lightPosition.x,lightPosition.y+.08,lightPosition.z);
      lightTarget.position.set(lightPosition.x,lightPosition.y-8,lightPosition.z);
    }
    invalidate();
  },[spotLightRef,spot,fill,lightTarget,worldLightPos,invalidate]);
  useEffect(()=>{
    const spotNode=spot.current,fillNode=fill.current;
    if(spotLightRef)syncLightPosition(bulbLocalOffset.current);
    if(spotNode)spotNode.intensity=on?53:0;
    if(fillNode)fillNode.intensity=on?3.25:0;
    invalidate();
    return ()=>{
      if(spotLightRef){
        if(spotNode)spotNode.intensity=0;
        if(fillNode)fillNode.intensity=0;
      }
    };
  },[spotLightRef,spot,fill,on,syncLightPosition,invalidate]);
  useBasketPulse(basketScore, reduced, gain => {
    const intensity = gain === null ? (on ? 1 : 0) : gain;
    if (spot.current) spot.current.intensity = 53 * intensity;
    if (fill.current) fill.current.intensity = 3.25 * intensity;
  });
  useFrame(()=>{
    if(fireflyFlicker.current===null)return;
    const elapsed=(performance.now()-fireflyFlicker.current)/1000;
    let gain;
    if(elapsed<.1)gain=1;
    else if(elapsed<.42)gain=.06;
    else if(elapsed<.65)gain=.86;
    else if(elapsed<1.3)gain=.025;
    else if(elapsed<1.65)gain=.64+(elapsed-1.3)/.35*.36;
    else{fireflyFlicker.current=null;gain=1;}
    const intensity=on?gain:0;
    if(spot.current)spot.current.intensity=53*intensity;
    if(fill.current)fill.current.intensity=3.25*intensity;
    if(fireflyFlicker.current!==null)invalidate();
  });
  const toggle=useCallback(()=>{
    playSwitch(!on);
    setOn(value=>!value);
    onHover(on?'Ceiling light · turn on':'Ceiling light · turn off');
    if(!reduced&&!gesture.current&&rope.current){wireSettled.current=false;kickLightRope(rope.current,.02,.008);invalidate();}
  },[invalidate,on,onHover,playSwitch,reduced]);
  useEffect(()=>registerRoomAction?.('ceiling-light',toggle),[registerRoomAction,toggle]);
  useTrackedState({ceilingLight:on});
  return <group position={[6.8,CEILING_HEIGHT,-.45]}>
    <mesh position={[0,-.04,0]} castShadow receiveShadow>
      <cylinderGeometry args={[.18,.18,.08,24]}/><meshStandardMaterial color="#34332e" metalness={.35} roughness={.6}/>
    </mesh>
    <instancedMesh ref={wire} args={[null,null,32]} frustumCulled={false} raycast={()=>null}>
      <cylinderGeometry args={[.025,.025,1,8]}/><meshStandardMaterial color="#34332e" roughness={.8}/>
    </instancedMesh>
    <group ref={fixture} position={[0,-ROPE_LENGTH,0]}><group ref={lightAnchor} position={[0,NECK_OFFSET,0]}>
    <InteractiveObject moving focused={keyboardFocused} label="Ceiling light · drag to swing, click to toggle" onHover={onHover}>
      <group onPointerDown={startDrag} onPointerMove={moveDrag}
        onPointerUp={event=>{if(gesture.current?.id===event.pointerId){event.stopPropagation();release();}}}
        onPointerCancel={release} onLostPointerCapture={release}
        onClick={event=>{event.stopPropagation();if(interactive&&!suppressClick.current&&event.delta<=5)toggle();}}>
        <Suspense fallback={<ModelBoundaryBox position={[0, .4, 0]} size={[2.2, 2.0, 2.2]} reduced={reduced} />}><CeilingFixtureModel on={on} basketScore={basketScore} fireflyFlicker={fireflyFlicker} reduced={reduced} onLightReady={syncLightPosition}/><ModelLoadSignal id="ceiling-light" onReady={onReady} /></Suspense>
      </group>
    </InteractiveObject>
    {!spotLightRef && <>
      <primitive object={lightTarget}/>
      <spotLight userData={{cacheStationaryShadow:true}} ref={localSpot} position={[0,-3.5,0]} target={lightTarget} color="#ffd09a" intensity={on?53:0} distance={14} decay={2}
        angle={Math.PI* .42} penumbra={1} castShadow shadow-mapSize={[512,512]}
        shadow-camera-near={.1} shadow-camera-far={14} shadow-normalBias={.025} shadow-bias={-.0001}/>
      <pointLight ref={localFill} position={[0,-3.42,0]} color="#ffd09a" intensity={on?3.25:0} distance={5} decay={2}/>
    </>}
    </group></group>
  </group>;
}
