// Loads the superconductor train and viaduct model once, then renders independent configurable tracks,
// each with its own extendable arc length, bend, position, colors, building-illuminating glow, and headlights.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Vector3 } from 'three';
import { CityGLTFLoader, TRAIN_MODEL_URL } from './cityLoader';

const TRACK_SEGMENT_LENGTH = 36.04;
const TRAIN_LENGTH = 38.05;
const DECK_OFFSET_Y = -6.317;
const TRACK_CENTER_Z = 0.2037;

const BEAM_VERTEX = `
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
const BEAM_FRAGMENT = `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    float along = pow(clamp(vUv.y, 0.0, 1.0), 1.65);
    float edge = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.35);
    float alpha = along * edge * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(uColor, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function bakeTrackGeometry(sourceGeometry, matrix) {
  const geometry = sourceGeometry.clone();
  geometry.applyMatrix4(matrix);
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (position && index) {
    // Strip the wide ground shadow-catcher triangles while keeping the elevated viaduct and pillars.
    const kept = [];
    const arr = index.array;
    for (let i = 0; i < arr.length; i += 3) {
      const a = arr[i], b = arr[i + 1], c = arr[i + 2];
      if (
        Math.abs(position.getX(a)) > 4 ||
        Math.abs(position.getX(b)) > 4 ||
        Math.abs(position.getX(c)) > 4
      ) continue;
      kept.push(a, b, c);
    }
    geometry.setIndex(new BufferAttribute(new Uint32Array(kept), 1));
  }
  return geometry;
}

function mergeTrackSegments(trackBaseParts, segments) {
  if (segments <= 0) return [];
  return trackBaseParts.map(part => {
    const src = part.geometry;
    const srcPos = src.getAttribute('position');
    const srcNorm = src.getAttribute('normal');
    const srcUv = src.getAttribute('uv');
    const srcIndex = src.getIndex();
    const vCount = srcPos.count;
    const iCount = srcIndex ? srcIndex.count : 0;

    const positions = new Float32Array(vCount * 3 * segments);
    const normals = srcNorm ? new Float32Array(vCount * 3 * segments) : null;
    const uvs = srcUv ? new Float32Array(vCount * 2 * segments) : null;
    const indices = srcIndex ? new Uint32Array(iCount * segments) : null;

    for (let seg = 0; seg < segments; seg += 1) {
      const zOffset = (seg - (segments - 1) * .5) * TRACK_SEGMENT_LENGTH;
      const vBase = seg * vCount;
      for (let v = 0; v < vCount; v += 1) {
        const dst3 = (vBase + v) * 3;
        positions[dst3] = srcPos.getX(v);
        positions[dst3 + 1] = srcPos.getY(v);
        positions[dst3 + 2] = srcPos.getZ(v) + zOffset;
        if (normals) {
          normals[dst3] = srcNorm.getX(v);
          normals[dst3 + 1] = srcNorm.getY(v);
          normals[dst3 + 2] = srcNorm.getZ(v);
        }
        if (uvs) {
          const dst2 = (vBase + v) * 2;
          uvs[dst2] = srcUv.getX(v);
          uvs[dst2 + 1] = srcUv.getY(v);
        }
      }
      if (indices && srcIndex) {
        const iBase = seg * iCount;
        for (let idx = 0; idx < iCount; idx += 1) {
          indices[iBase + idx] = srcIndex.getX(idx) + vBase;
        }
      }
    }

    const merged = new BufferGeometry();
    merged.setAttribute('position', new BufferAttribute(positions, 3));
    if (normals) merged.setAttribute('normal', new BufferAttribute(normals, 3));
    if (uvs) merged.setAttribute('uv', new BufferAttribute(uvs, 2));
    if (indices) merged.setIndex(new BufferAttribute(indices, 1));
    return merged;
  });
}

function applyArcBendShader(material, curvatureUniform, pillarExtendUniform) {
  material.customProgramCacheKey = () => 'city-train-arc-bend';
  material.onBeforeCompile = shader => {
    shader.uniforms.uCurvature = curvatureUniform;
    shader.uniforms.uPillarExtend = pillarExtendUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uCurvature;\nuniform float uPillarExtend;',
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        if (abs(uCurvature) > 1e-5) {
          float bendAngle = position.z * uCurvature;
          float bendC = cos(bendAngle);
          float bendS = sin(bendAngle);
          objectNormal = normalize(vec3(
            objectNormal.x * bendC + objectNormal.z * bendS,
            objectNormal.y,
            -objectNormal.x * bendS + objectNormal.z * bendC
          ));
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (transformed.y < -7.5) {
          transformed.y -= uPillarExtend;
        }
        if (abs(uCurvature) > 1e-5) {
          float bendAngle = transformed.z * uCurvature;
          float bendC = cos(bendAngle);
          float bendS = sin(bendAngle);
          float halfS = sin(bendAngle * 0.5);
          float bendX = (2.0 * halfS * halfS) / uCurvature;
          float bendZ = bendS / uCurvature;
          transformed = vec3(
            bendX + transformed.x * bendC,
            transformed.y,
            bendZ - transformed.x * bendS
          );
        }`,
      );
  };
}

function placeOnArc(object, s, curvature, y = 0) {
  if (!object) return;
  if (Math.abs(curvature) > 1e-5) {
    const theta = s * curvature;
    const halfS = Math.sin(theta * .5);
    const x = (2 * halfS * halfS) / curvature;
    const z = Math.sin(theta) / curvature;
    object.position.set(x, y, z);
    object.rotation.set(0, theta, 0);
  } else {
    object.position.set(0, y, s);
    object.rotation.set(0, 0, 0);
  }
}

function placePooledArcLight(light, parentGroup, s, curvature, y, scratch) {
  if (!light || !parentGroup) return;
  parentGroup.updateWorldMatrix(true, false);
  if (Math.abs(curvature) > 1e-5) {
    const theta = s * curvature;
    const halfS = Math.sin(theta * .5);
    scratch.set((2 * halfS * halfS) / curvature, y, Math.sin(theta) / curvature);
  } else {
    scratch.set(0, y, s);
  }
  parentGroup.localToWorld(scratch);
  light.position.copy(scratch);
}

function TrackTrainItem({ config, fogTop, baseTrackParts, baseTrainParts, active, optimised, lightSlots, telemetrySlot }) {
  const { invalidate } = useThree();
  const systemGroup = useRef(null);
  const trainGroup = useRef(null);
  const frontNose = useRef(null);
  const backNose = useRef(null);
  const frontHeadlightMesh = useRef(null);
  const backHeadlightMesh = useRef(null);
  const frontTaillightMesh = useRef(null);
  const backTaillightMesh = useRef(null);
  const lightWorldPos = useMemo(() => new Vector3(), []);

  const curvatureUniform = useMemo(() => ({ value: 0 }), []);
  const pillarExtendUniform = useMemo(() => ({ value: 0 }), []);
  const zeroUniform = useMemo(() => ({ value: 0 }), []);
  const beamUniforms = useMemo(() => ({
    uColor: { value: new Color('#fff0cc') },
    uOpacity: { value: .28 },
  }), []);

  const segments = Math.max(0, Math.min(12, Math.round(config.trackSegments ?? 6)));
  const trainX = config.x ?? 7.9;
  const trainY = config.y ?? .65;
  const trainZ = config.z ?? 1.3;
  const trainRotation = ((config.rotation ?? -40) * Math.PI) / 180;
  const trainBend = config.bend ?? -132;
  const trainScale = config.scale ?? .155;
  const trackHeight = config.trackHeight ?? 1;
  const trainSpeed = config.speed ?? 6;
  const trainOffset = config.offset ?? 1;
  const trainEmissive = config.emissive ?? .8;
  const trainLight = config.light ?? 3;
  const trainLightDistance = config.lightDistance ?? 5;
  const trainHeadlight = config.headlight ?? 1.2;
  const trainColor = config.color ?? '#781717';
  const trainTrackColor = config.trackColor ?? '#717f8e';
  const trainGlowColor = config.glowColor ?? '#aea8ff';

  const { trackMaterials, trainMaterials } = useMemo(() => {
    const tMats = baseTrackParts.map(part => {
      const material = part.sourceMaterial.clone();
      applyArcBendShader(material, curvatureUniform, pillarExtendUniform);
      material.color = new Color('#717f8e');
      material.metalness = .45;
      material.roughness = .54;
      material.emissive = new Color('#26323d');
      material.emissiveIntensity = .24;
      return material;
    });
    const rMats = baseTrainParts.map(part => {
      const material = part.sourceMaterial.clone();
      applyArcBendShader(material, curvatureUniform, zeroUniform);
      if (part.role === 'glass') {
        material.color = new Color('#aea8ff');
        material.emissive = new Color('#aea8ff');
        material.emissiveIntensity = 1.3;
        material.opacity = .82;
        material.transparent = true;
        return { material, role: 'glass', baseEmissive: 1.3 };
      }
      if (part.role === 'connector') {
        material.color = new Color('#161d26');
        material.metalness = .25;
        material.roughness = .75;
        material.emissive = new Color('#0a1018');
        material.emissiveIntensity = .15;
        return { material, role: 'connector', baseEmissive: .15 };
      }
      material.color = new Color('#781717');
      material.metalness = .58;
      material.roughness = .34;
      material.emissive = new Color('#360a0a');
      material.emissiveIntensity = .34;
      return { material, role: 'body', baseEmissive: .34 };
    });
    return { trackMaterials: tMats, trainMaterials: rMats };
  }, [baseTrackParts, baseTrainParts, curvatureUniform, pillarExtendUniform, zeroUniform]);

  const mergedTrackGeometries = useMemo(
    () => mergeTrackSegments(baseTrackParts, segments),
    [baseTrackParts, segments],
  );

  useEffect(() => () => {
    mergedTrackGeometries.forEach(geometry => geometry.dispose());
  }, [mergedTrackGeometries]);

  useEffect(() => () => {
    trackMaterials.forEach(material => material.dispose());
    trainMaterials.forEach(entry => entry.material.dispose());
  }, [trackMaterials, trainMaterials]);

  useEffect(() => {
    trackMaterials.forEach(material => {
      material.color.set(trainTrackColor);
      material.emissive.set(trainTrackColor).multiplyScalar(.45);
      material.emissiveIntensity = .24 * trainEmissive;
    });
    trainMaterials.forEach(entry => {
      if (entry.role === 'body') {
        entry.material.color.set(trainColor);
        entry.material.emissive.set(trainColor).multiplyScalar(.45);
      } else if (entry.role === 'glass') {
        entry.material.color.set(trainGlowColor);
        entry.material.emissive.set(trainGlowColor);
      }
      entry.material.emissiveIntensity = entry.baseEmissive * trainEmissive;
    });
    beamUniforms.uColor.value.set('#fff3d6').lerp(new Color(trainGlowColor), .45);
    beamUniforms.uOpacity.value = .28 * trainHeadlight;
    invalidate();
  }, [trackMaterials, trainMaterials, trainColor, trainTrackColor, trainGlowColor, trainEmissive, trainHeadlight, beamUniforms, invalidate]);

  const totalLength = segments * TRACK_SEGMENT_LENGTH;
  const bendRad = (trainBend * Math.PI) / 180;
  const curvature = totalLength > 0 && Math.abs(bendRad) > 1e-4 ? bendRad / totalLength : 0;
  const maxTravel = Math.max(0, (totalLength - TRAIN_LENGTH) * .5);
  const phase = useRef(0);
  const currentS = useRef(0);
  const direction = useRef(1);

  const syncPooledLights = useCallback(() => {
    if (!lightSlots) return;
    const enabled = !optimised;
    const cabinIntensity = enabled && trainLight > 0 ? trainLight : 0;
    const headIntensity = enabled && trainHeadlight > 0 ? trainHeadlight * 3.5 : 0;
    const { cabinA, cabinB, headlight } = lightSlots;
    if (cabinA) {
      cabinA.color.set(trainGlowColor);
      cabinA.distance = trainLightDistance;
      cabinA.intensity = cabinIntensity;
      if (cabinIntensity > 0) placePooledArcLight(cabinA, trainGroup.current, -8.5, curvature, 2.7, lightWorldPos);
    }
    if (cabinB) {
      cabinB.color.set(trainGlowColor);
      cabinB.distance = trainLightDistance;
      cabinB.intensity = cabinIntensity;
      if (cabinIntensity > 0) placePooledArcLight(cabinB, trainGroup.current, 8.5, curvature, 2.7, lightWorldPos);
    }
    if (headlight) {
      headlight.color.set('#fff1d1');
      headlight.distance = trainLightDistance + 2.5;
      headlight.intensity = headIntensity;
      if (headIntensity > 0) placePooledArcLight(headlight, systemGroup.current, currentS.current + direction.current * 22.5, curvature, 2.2, lightWorldPos);
    }
  }, [lightSlots, optimised, trainLight, trainHeadlight, trainGlowColor, trainLightDistance, curvature, lightWorldPos]);

  useEffect(() => () => {
    if (!lightSlots) return;
    if (lightSlots.cabinA) lightSlots.cabinA.intensity = 0;
    if (lightSlots.cabinB) lightSlots.cabinB.intensity = 0;
    if (lightSlots.headlight) lightSlots.headlight.intensity = 0;
  }, [lightSlots]);

  const syncDirectionNodes = useCallback(() => {
    const forward = direction.current >= 0;
    if (frontHeadlightMesh.current) frontHeadlightMesh.current.visible = forward;
    if (backTaillightMesh.current) backTaillightMesh.current.visible = forward;
    if (backHeadlightMesh.current) backHeadlightMesh.current.visible = !forward;
    if (frontTaillightMesh.current) frontTaillightMesh.current.visible = !forward;
  }, []);

  useEffect(() => {
    curvatureUniform.value = curvature;
    pillarExtendUniform.value = trackHeight * 14;
    placeOnArc(trainGroup.current, currentS.current, curvature);
    placeOnArc(frontNose.current, 18.85, curvature, 2.05);
    placeOnArc(backNose.current, -18.85, curvature, 2.05);
    syncDirectionNodes();
    syncPooledLights();
    invalidate();
  }, [curvature, curvatureUniform, trackHeight, pillarExtendUniform, syncDirectionNodes, syncPooledLights, invalidate]);

  useEffect(() => {
    const clamped = Math.max(-.99, Math.min(.99, trainOffset));
    const sinTarget = Math.max(-1, Math.min(1, Math.atanh(clamped * Math.tanh(2.2)) / 2.2));
    phase.current = Math.asin(sinTarget);
    direction.current = clamped >= .98 ? -1 : 1;
    currentS.current = clamped * maxTravel;
    placeOnArc(trainGroup.current, currentS.current, curvature);
    syncDirectionNodes();
    syncPooledLights();
    if (telemetrySlot) {
      telemetrySlot.phase = phase.current;
      telemetrySlot.smooth = clamped;
      trainGroup.current.getWorldPosition(telemetrySlot.worldPos);
    }
    invalidate();
  }, [trainOffset, maxTravel, curvature, syncDirectionNodes, syncPooledLights, telemetrySlot, invalidate]);

  useEffect(() => {
    syncPooledLights();
    invalidate();
  }, [segments, trainX, trainY, trainZ, trainRotation, trainBend, trainScale, trackHeight, trainSpeed, trainLight, trainLightDistance, trainHeadlight, active, syncPooledLights, invalidate]);

  useFrame((state, delta) => {
    if (!trainGroup.current || maxTravel <= 0) return;
    if (active && trainSpeed > 0) {
      const dt = Math.min(delta, .05);
      const angularRate = trainSpeed / maxTravel;
      phase.current += dt * angularRate;
      const smooth = Math.tanh(2.2 * Math.sin(phase.current)) / Math.tanh(2.2);
      const nextS = smooth * maxTravel;
      const diff = nextS - currentS.current;
      if (Math.abs(diff) > 1e-5) direction.current = diff >= 0 ? 1 : -1;
      currentS.current = nextS;
      placeOnArc(trainGroup.current, currentS.current, curvature);
      syncDirectionNodes();
      syncPooledLights();
      if (telemetrySlot) {
        const rawV = dt > 0 ? Math.min(1, Math.abs(diff) / (trainSpeed * dt)) : 0;
        const prevV = telemetrySlot.vNorm || 0;
        const smoothV = prevV + (rawV - prevV) * 0.22;
        const rawA = (smoothV - prevV) / Math.max(0.016, dt);
        telemetrySlot.vNorm = smoothV;
        telemetrySlot.accel = (telemetrySlot.accel || 0) * 0.75 + rawA * 0.25;
        telemetrySlot.phase = phase.current;
        telemetrySlot.smooth = smooth;
        trainGroup.current.getWorldPosition(telemetrySlot.worldPos);
      }
      state.invalidate();
    } else if (telemetrySlot) {
      telemetrySlot.vNorm = 0;
      telemetrySlot.accel = 0;
      trainGroup.current.getWorldPosition(telemetrySlot.worldPos);
    }
  });

  if (segments <= 0) return null;
  const receiveShadow = !optimised;
  const coneLen = 13;

  return <group ref={systemGroup} name="city-train-system" position={[trainX, fogTop + trainY, trainZ]} rotation={[0, trainRotation, 0]} scale={trainScale}>
    {mergedTrackGeometries.map((geometry, partIndex) => <mesh key={partIndex} geometry={geometry} material={trackMaterials[partIndex]}
      receiveShadow={receiveShadow} frustumCulled={false} raycast={() => null} />)}
    <group ref={trainGroup}>
      {baseTrainParts.map((part, partIndex) => <mesh key={partIndex} geometry={part.geometry} material={trainMaterials[partIndex].material}
        receiveShadow={receiveShadow && part.role !== 'glass'} frustumCulled={false} raycast={() => null} />)}
      <group ref={frontNose}>
        <group ref={frontHeadlightMesh} visible={trainHeadlight > 0}>
          {[-1.1, 1.1].map(lx => <group key={lx} position={[lx, 0, 0]}>
            <mesh raycast={() => null}><sphereGeometry args={[.22, 8, 6]} /><meshBasicMaterial color={[1.6, 1.45, 1.15]} toneMapped={false} /></mesh>
            {trainHeadlight > 0 && <mesh position={[0, 0, coneLen * .5]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6} raycast={() => null}>
              <coneGeometry args={[2.1, coneLen, 16, 1, true]} />
              <shaderMaterial uniforms={beamUniforms} vertexShader={BEAM_VERTEX} fragmentShader={BEAM_FRAGMENT}
                transparent depthWrite={false} side={DoubleSide} blending={AdditiveBlending} />
            </mesh>}
          </group>)}
        </group>
        <group ref={frontTaillightMesh} visible={false}>
          {[-1.1, 1.1].map(lx => <mesh key={lx} position={[lx, 0, 0]} raycast={() => null}>
            <sphereGeometry args={[.16, 8, 6]} /><meshBasicMaterial color={[1.4, .22, .18]} toneMapped={false} />
          </mesh>)}
        </group>
      </group>
      <group ref={backNose}>
        <group ref={backHeadlightMesh} visible={false}>
          {[-.95, .95].map(lx => <group key={lx} position={[lx, 0, 0]}>
            <mesh raycast={() => null}><sphereGeometry args={[.22, 8, 6]} /><meshBasicMaterial color={[1.6, 1.45, 1.15]} toneMapped={false} /></mesh>
            {trainHeadlight > 0 && <mesh position={[0, 0, -coneLen * .5]} rotation={[Math.PI / 2, 0, 0]} renderOrder={6} raycast={() => null}>
              <coneGeometry args={[2.1, coneLen, 16, 1, true]} />
              <shaderMaterial uniforms={beamUniforms} vertexShader={BEAM_VERTEX} fragmentShader={BEAM_FRAGMENT}
                transparent depthWrite={false} side={DoubleSide} blending={AdditiveBlending} />
            </mesh>}
          </group>)}
        </group>
        <group ref={backTaillightMesh} visible={trainHeadlight > 0}>
          {[-.95, .95].map(lx => <mesh key={lx} position={[lx, 0, 0]} raycast={() => null}>
            <sphereGeometry args={[.16, 8, 6]} /><meshBasicMaterial color={[1.4, .22, .18]} toneMapped={false} />
          </mesh>)}
        </group>
      </group>
    </group>
  </group>;
}

export default function CityTrain({ base = 0, settings, year = '2026', active = false, optimised = false, onReady, lightPool, telemetryPool }) {
  const { scene } = useLoader(CityGLTFLoader, TRAIN_MODEL_URL);
  const { gl, invalidate } = useThree();
  const [visible, setVisible] = useState(true);
  useEffect(() => { onReady?.(true); }, [onReady]);

  const { baseTrackParts, baseTrainParts } = useMemo(() => {
    scene.updateMatrixWorld(true);
    const shift = new Matrix4().makeTranslation(0, DECK_OFFSET_Y, TRACK_CENTER_Z);
    const track = [];
    const train = [];
    let meshIndex = 0;
    scene.traverse(node => {
      if (!node.isMesh) return;
      const worldMatrix = new Matrix4().multiplyMatrices(shift, node.matrixWorld);
      const isTrack = node.name.includes('Plane.016_0') || meshIndex === 0;
      const isGlass = node.name.includes('Plane.016_2') || node.material?.transparent;
      const isConnector = node.name.includes('Plane.016_3') || meshIndex === 3;
      const geometry = isTrack
        ? bakeTrackGeometry(node.geometry, worldMatrix)
        : (() => {
            const g = node.geometry.clone();
            g.applyMatrix4(worldMatrix);
            return g;
          })();
      const sourceMaterial = Array.isArray(node.material) ? node.material[0] : node.material;
      if (isTrack) track.push({ geometry, sourceMaterial });
      else train.push({ geometry, sourceMaterial, role: isGlass ? 'glass' : isConnector ? 'connector' : 'body' });
      meshIndex += 1;
    });
    return { baseTrackParts: track, baseTrainParts: train };
  }, [scene]);

  useEffect(() => () => {
    baseTrackParts.forEach(part => part.geometry.dispose());
    baseTrainParts.forEach(part => part.geometry.dispose());
  }, [baseTrackParts, baseTrainParts]);

  useEffect(() => {
    let intersecting = true;
    const update = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(entries => {
      intersecting = entries[0].isIntersecting;
      update();
    });
    observer.observe(gl.domElement);
    document.addEventListener('visibilitychange', update);
    update();
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [gl]);

  const tracks = settings.tracks;
  useEffect(() => { invalidate(); }, [tracks, settings.fogHeight, invalidate]);

  if (year !== '2026' || !tracks?.length) return null;
  const fogTop = base + (settings.fogHeight ?? 2);
  return <group name="city-tracks">
    {tracks.map((config, index) => <TrackTrainItem key={index} config={config} fogTop={fogTop}
      baseTrackParts={baseTrackParts} baseTrainParts={baseTrainParts} active={active && visible} optimised={optimised}
      lightSlots={lightPool?.[index]} telemetrySlot={telemetryPool?.[index]} />)}
  </group>;
}
