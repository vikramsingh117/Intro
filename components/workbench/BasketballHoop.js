// Loads the hoop model and combines it with a custom backboard aligned to shared scoring geometry.
// Responsive placement comes from basketball.mjs so rendering, paper collision, and mobile adjustments use one source of truth.
import { useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import { RoomGLTFLoader } from './gltfLoader';
import { HOOP, hoopForWidth } from './basketball.mjs';

export default function BasketballHoop() {
  const width = useThree(state => state.size.width);
  const hoop = hoopForWidth(width);
  const projected = useRef(new Vector3());
  const lastProjected = useRef({ x: null, y: null });
  useFrame(({ camera, size, gl }) => {
    projected.current.set(hoop.x, hoop.y, hoop.z).project(camera);
    const x = Math.round((projected.current.x * .5 + .5) * size.width);
    const y = Math.round((-projected.current.y * .5 + .5) * size.height);
    if (lastProjected.current.x !== x) { lastProjected.current.x = x; gl.domElement.dataset.hoopX = String(x); }
    if (lastProjected.current.y !== y) { lastProjected.current.y = y; gl.domElement.dataset.hoopY = String(y); }
  });
  const { scene } = useLoader(RoomGLTFLoader, '/models/basketball-hoop/scene.gltf');
  const model = useMemo(() => {
    const copy = scene.clone(true);
    // Keep rim shadows crisp while skipping castShadow on the thin double-sided woven net (Material.001) to avoid blocky self-shadow acne.
    copy.traverse(node => { if (node.isMesh) { node.castShadow = node.material?.name !== 'Material.001'; node.receiveShadow = true; } });
    return copy;
  }, [scene]);
  return <group position={[hoop.x, hoop.y, hoop.z]} rotation={[0, hoop.rotation * Math.PI / 180, 0]} scale={hoop.size}>
    <group position={[-HOOP.x, -HOOP.y, -HOOP.z]}>
    <mesh position={[HOOP.boardX, HOOP.boardY, HOOP.z]} castShadow receiveShadow>
      <boxGeometry args={[hoop.boardDepth / hoop.size, hoop.boardHeight / hoop.size, hoop.boardWidth / hoop.size]} />
      <meshStandardMaterial color="#d6d2bb" roughness={.8} />
    </mesh>
    {/* Inset red target rectangle faces into the room (+X). */}
    <group position={[HOOP.boardX + .065, HOOP.boardY, HOOP.z]} scale={[1, hoop.boardHeight / hoop.size / 2.65, hoop.boardWidth / hoop.size / 3.25]}>
      {[-.53, .53].map(z => <mesh key={`v${z}`} position={[0, 0, z]}><boxGeometry args={[.012, .87, .055]}/><meshStandardMaterial color="#a5392b"/></mesh>)}
      {[-.435, .435].map(y => <mesh key={`h${y}`} position={[0, y, 0]}><boxGeometry args={[.012, .055, 1.11]}/><meshStandardMaterial color="#a5392b"/></mesh>)}
    </group>
    <primitive object={model} position={[HOOP.x, HOOP.y - HOOP.assetRimY * HOOP.scale, HOOP.z]} rotation={[0, Math.PI, 0]} scale={HOOP.scale}/>
    </group>
  </group>;
}
