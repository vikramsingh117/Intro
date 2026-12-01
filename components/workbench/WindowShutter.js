// Renders an interior roller shutter on the cozy room window while the exterior city and trains sideload.
// The slatted curtain smoothly lifts into its top cassette in proportion to downloaded asset bytes.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BoxGeometry, MeshStandardMaterial } from 'three';
import { useCityLoadProgress } from './cityLoader';
import {
  SHUTTER_DIMENSIONS,
  computeShutterBottomRail,
  computeShutterSlatLayout,
  stepShutterOpen,
} from './cityLoadProgress.mjs';

const SLAT_INDICES = Array.from({ length: SHUTTER_DIMENSIONS.slatCount }, (_, index) => index);

export default function WindowShutter({ reduced = false }) {
  const { progress, ready } = useCityLoadProgress();
  const target = ready ? 1 : progress;
  const openRef = useRef(target);
  const slatRefs = useRef([]);
  const railRef = useRef(null);
  const { invalidate } = useThree();

  const resources = useMemo(() => {
    const slatGeometry = new BoxGeometry(
      SHUTTER_DIMENSIONS.width,
      SHUTTER_DIMENSIONS.slatHeight,
      0.028,
    );
    const evenMaterial = new MeshStandardMaterial({
      color: '#5d6860',
      roughness: 0.78,
      metalness: 0.12,
    });
    const oddMaterial = new MeshStandardMaterial({
      color: '#535f57',
      roughness: 0.8,
      metalness: 0.12,
    });
    return { slatGeometry, evenMaterial, oddMaterial };
  }, []);

  useEffect(() => () => {
    resources.slatGeometry.dispose();
    resources.evenMaterial.dispose();
    resources.oddMaterial.dispose();
  }, [resources]);

  const applyShutterPose = open => {
    for (let index = 0; index < SLAT_INDICES.length; index += 1) {
      const mesh = slatRefs.current[index];
      if (!mesh) continue;
      const layout = computeShutterSlatLayout(open, index);
      mesh.visible = layout.visible;
      mesh.position.y = layout.y;
      mesh.scale.y = Math.max(0.001, layout.scaleY);
    }
    const rail = railRef.current;
    if (rail) {
      const railLayout = computeShutterBottomRail(open);
      rail.visible = railLayout.visible;
      rail.position.y = railLayout.y;
    }
  };

  useLayoutEffect(() => {
    if (reduced) openRef.current = target;
    applyShutterPose(openRef.current);
    invalidate();
  }, [target, reduced, invalidate]);

  useFrame((state, delta) => {
    const next = stepShutterOpen(openRef.current, target, delta, reduced);
    if (next === openRef.current) return;
    openRef.current = next;
    applyShutterPose(next);
    if (Math.abs(target - next) > 0.0005) state.invalidate();
    else {
      openRef.current = target;
      applyShutterPose(target);
    }
  });

  const { centerX, z, width, cassetteCenterY, cassetteHeight, railHeight } = SHUTTER_DIMENSIONS;
  return (
    <group name="window-shutter">
      {/* Top roller cassette tucked beneath the upper window frame */}
      <mesh position={[centerX, cassetteCenterY, z + 0.02]} receiveShadow>
        <boxGeometry args={[width + 0.02, cassetteHeight, 0.14]} />
        <meshStandardMaterial color="#46514b" roughness={0.72} metalness={0.14} />
      </mesh>
      <mesh position={[centerX, cassetteCenterY - cassetteHeight * 0.5 + 0.01, z + 0.04]} receiveShadow>
        <boxGeometry args={[width + 0.04, 0.025, 0.15]} />
        <meshStandardMaterial color="#6b776f" roughness={0.62} metalness={0.18} />
      </mesh>

      {/* Slatted roller curtain */}
      {SLAT_INDICES.map(index => (
        <mesh
          key={index}
          ref={node => { slatRefs.current[index] = node; }}
          geometry={resources.slatGeometry}
          material={index % 2 === 0 ? resources.evenMaterial : resources.oddMaterial}
          position={[centerX, SHUTTER_DIMENSIONS.bottomY, z]}
          rotation={[0.06, 0, 0]}
          receiveShadow
        />
      ))}

      {/* Weighted bottom rail and center pull handle */}
      <group ref={railRef} position={[centerX, SHUTTER_DIMENSIONS.bottomY + railHeight * 0.5, z + 0.012]}>
        <mesh receiveShadow>
          <boxGeometry args={[width + 0.02, railHeight, 0.048]} />
          <meshStandardMaterial color="#38433d" roughness={0.68} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0, 0.03]} receiveShadow>
          <boxGeometry args={[0.38, 0.026, 0.022]} />
          <meshStandardMaterial color="#9aa695" roughness={0.42} metalness={0.35} />
        </mesh>
      </group>
    </group>
  );
}
