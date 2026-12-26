// Loads the interactive desk lamp, synchronizing its bulb material and real light with room state.
// It registers a shared room action, plays switch feedback, and briefly pulses from basketball scores.
import { Suspense, useCallback, useEffect, useMemo, useRef } from 'react';
import useBasketPulse from './useBasketPulse';
import useSwitchSound from './useSwitchSound';
import { useLoader, useThree } from '@react-three/fiber';
import { RoomGLTFLoader } from './gltfLoader';
import { Box3, Object3D, Vector3 } from 'three';
import { ModelBoundaryBox, ModelLoadSignal } from './ModelLoadingBoundary';

function DeskLampModel({ on, basketScore, reduced, toggle, bulbRef, onBulbReady }) {
  const { scene } = useLoader(RoomGLTFLoader, '/models/desk-lamp.glb');
  const { invalidate, gl } = useThree();
  const { model, scale, offset, bulb, materials } = useMemo(() => {
    const model = scene.clone(true);
    const materials = [];
    model.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = true; object.receiveShadow = true;
      const clone = material => { const copy = material.clone(); materials.push(copy); return copy; };
      object.material = Array.isArray(object.material) ? object.material.map(clone) : clone(object.material);
    });
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model);
    const center = box.getCenter(new Vector3());
    const scale = 2.8 / box.getSize(new Vector3()).y;
    const offset = new Vector3(-center.x, -box.min.y, -center.z);
    const bulbNode = model.getObjectByName('desk-lamp_bulb_glow');
    const bulb = new Box3().setFromObject(bulbNode).getCenter(new Vector3()).add(offset).multiplyScalar(scale);
    return { model, scale, offset, bulb, materials };
  }, [scene]);
  useEffect(() => {
    bulbRef.current = bulb;
    onBulbReady?.(bulb);
  }, [bulb, bulbRef, onBulbReady]);
  useEffect(() => {
    materials.forEach(material => { if (material.name.includes('bulb_glow')) material.emissiveIntensity = on ? 0.6 : 0; });
    invalidate();
  }, [on, materials, invalidate]);
  useEffect(() => () => { materials.forEach(material => material.dispose()); gl.domElement.style.cursor = ''; }, [materials, gl]);
  useBasketPulse(basketScore, reduced, gain => {
    const intensity = gain === null ? (on ? 1 : 0) : gain;
    materials.forEach(material => { if (material.name.includes('bulb_glow')) material.emissiveIntensity = 0.6 * intensity; });
  });
  return <group onClick={event => { event.stopPropagation(); if (event.delta <= 5) toggle(); }}>
    <group scale={scale}><primitive object={model} position={offset} /></group>
  </group>;
}

export default function DeskLamp({ basketScore, reduced, on, onToggle, registerRoomAction, onReady }) {
  const light = useRef(null);
  const fillLight = useRef(null);
  const bulbRef = useRef(new Vector3(0, 2.35, 0));
  const lightTarget = useMemo(() => {
    const target = new Object3D();
    target.position.set(0, -4, 0);
    return target;
  }, []);
  const { invalidate } = useThree();
  const playSwitch=useSwitchSound();
  const toggle=useCallback(()=>{playSwitch(!on);onToggle();},[on,onToggle,playSwitch]);
  useEffect(()=>registerRoomAction?.('desk-lamp',toggle),[registerRoomAction,toggle]);
  const syncBulb = useCallback(bulb => {
    if (light.current) light.current.position.copy(bulb);
    if (fillLight.current) fillLight.current.position.copy(bulb);
    lightTarget.position.set(bulb.x, bulb.y - 6, bulb.z);
    invalidate();
  }, [lightTarget, invalidate]);
  useBasketPulse(basketScore, reduced, gain => {
    const intensity = gain === null ? (on ? 1 : 0) : gain;
    if (light.current) light.current.intensity = 0 * intensity;
    if (fillLight.current) fillLight.current.intensity = 4 * intensity;
  });
  return <group position={[-3.35, -1.49, -.45]}>
    <Suspense fallback={<ModelBoundaryBox position={[0, 1.4, 0]} size={[1.35, 2.8, 1.35]} reduced={reduced} />}>
      <DeskLampModel on={on} basketScore={basketScore} reduced={reduced} toggle={toggle} bulbRef={bulbRef} onBulbReady={syncBulb} />
      <ModelLoadSignal id="desk-lamp" onReady={onReady} />
    </Suspense>
    <primitive object={lightTarget} />
    <spotLight ref={light} userData={{cacheStationaryShadow:true}} position={[0, 2.35, 0]} target={lightTarget} color="#ffc276" intensity={0} distance={9} angle={Math.PI * .48} penumbra={.92} decay={2} castShadow shadow-mapSize={[512,512]} shadow-bias={-.0004} shadow-normalBias={.03} />
    {/* Non-shadow omnidirectional fill restores warm wall bounce and window-glass reflection without cube-map shadow passes. */}
    <pointLight ref={fillLight} position={[0, 2.35, 0]} color="#ffc276" intensity={on ? 4 : 0} distance={8} decay={2} />
  </group>;
}
