// Renders crisp 3D wireframe bounding boxes at model placements while room assets load.
// ModelSlot coordinates Suspense fallbacks and progressive waves so the room reveals smoothly without a long blackout.
import { Suspense, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, EdgesGeometry } from 'three';

const noopRaycast = () => {};

export function ModelBoundaryBox({ position = [0, 0, 0], size = [1, 1, 1], rotation = [0, 0, 0], reduced = false }) {
  const edgeMat = useRef(null);
  const fillMat = useRef(null);

  const { boxGeometry, edgesGeometry } = useMemo(() => {
    const box = new BoxGeometry(size[0], size[1], size[2]);
    const edges = new EdgesGeometry(box);
    return { boxGeometry: box, edgesGeometry: edges };
  }, [size]);

  useEffect(() => () => {
    boxGeometry.dispose();
    edgesGeometry.dispose();
  }, [boxGeometry, edgesGeometry]);

  useFrame((state) => {
    if (reduced) return;
    const pulse = 0.78 + 0.22 * Math.sin(state.clock.elapsedTime * 3.4);
    if (edgeMat.current) edgeMat.current.opacity = pulse;
    if (fillMat.current) fillMat.current.opacity = 0.065 + 0.05 * pulse;
    state.invalidate();
  });

  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={boxGeometry} raycast={noopRaycast}>
        <meshBasicMaterial ref={fillMat} color="#72b5a6" transparent opacity={0.09} depthWrite={false} toneMapped={false} />
      </mesh>
      <lineSegments geometry={edgesGeometry} raycast={noopRaycast}>
        <lineBasicMaterial ref={edgeMat} color="#98dfd0" transparent opacity={0.9} toneMapped={false} />
      </lineSegments>
    </group>
  );
}

export function ModelLoadSignal({ id, onReady }) {
  useEffect(() => {
    onReady?.(id);
  }, [id, onReady]);
  return null;
}

export function ModelSlot({ id, active = true, mounted = true, position, size, rotation, reduced = false, onReady, children }) {
  if (!active) return null;
  if (!mounted) {
    return <ModelBoundaryBox position={position} size={size} rotation={rotation} reduced={reduced} />;
  }
  return (
    <Suspense fallback={<ModelBoundaryBox position={position} size={size} rotation={rotation} reduced={reduced} />}>
      {children}
      <ModelLoadSignal id={id} onReady={onReady} />
    </Suspense>
  );
}
