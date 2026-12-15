// Temporary vehicle inspection studio at /cars for close-up OrbitControls review of the procedural cars.
import { useEffect, useMemo, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { buildVehicleGeometries, VEHICLE_PALETTE } from '../components/workbench/bridgeVehicles';
import { DEFAULT_BRIDGE_SETTINGS, getHeadlightBeamTexture, getPoleGlowTexture } from '../components/workbench/DistantBridge';

function OrbitSetup() {
  const { camera, gl, invalidate } = useThree();
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.enableDamping = true;
    controls.minDistance = 0.8;
    controls.maxDistance = 12;
    controls.target.set(0, 0.35, 0);
    controls.addEventListener('change', invalidate);
    controls.update();
    return () => {
      controls.removeEventListener('change', invalidate);
      controls.dispose();
    };
  }, [camera, gl, invalidate]);
  return null;
}

function CarLights({ spec, enabled }) {
  const glowMap = useMemo(() => (typeof document !== 'undefined' ? getPoleGlowTexture() : null), []);
  const beamMap = useMemo(() => (typeof document !== 'undefined' ? getHeadlightBeamTexture() : null), []);

  const headGeom = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array([
      spec.halfLen, spec.lightY, -spec.spreadZ,
      spec.halfLen, spec.lightY, spec.spreadZ,
    ]);
    g.setAttribute('position', new BufferAttribute(pos, 3));
    return g;
  }, [spec]);

  const tailGeom = useMemo(() => {
    const g = new BufferGeometry();
    const pos = new Float32Array([
      -spec.halfLen, spec.lightY + 0.002, -spec.spreadZ,
      -spec.halfLen, spec.lightY + 0.002, spec.spreadZ,
    ]);
    g.setAttribute('position', new BufferAttribute(pos, 3));
    return g;
  }, [spec]);

  useEffect(() => () => {
    headGeom.dispose();
    tailGeom.dispose();
  }, [headGeom, tailGeom]);

  const headColor = useMemo(() => new Color(DEFAULT_BRIDGE_SETTINGS.carColor).multiplyScalar(1.8), []);
  const tailColor = useMemo(() => new Color(DEFAULT_BRIDGE_SETTINGS.tailColor).multiplyScalar(1.4), []);
  const beamColor = useMemo(() => new Color(DEFAULT_BRIDGE_SETTINGS.carColor).multiplyScalar(0.85), []);

  if (!enabled || !glowMap || !beamMap) return null;

  return (
    <>
      <pointLight
        position={[spec.halfLen + 0.06, spec.lightY + 0.015, 0]}
        color={DEFAULT_BRIDGE_SETTINGS.carColor}
        intensity={0.45}
        distance={1.1}
        decay={2}
      />
      <pointLight
        position={[-spec.halfLen - 0.05, spec.lightY + 0.015, 0]}
        color={DEFAULT_BRIDGE_SETTINGS.tailColor}
        intensity={0.18}
        distance={0.7}
        decay={2}
      />
      <mesh position={[spec.halfLen + 0.29, 0.008, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.58, 0.14]} />
        <meshBasicMaterial
          map={beamMap}
          color={beamColor}
          transparent
          opacity={0.75}
          blending={AdditiveBlending}
          depthWrite={false}
          side={DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <points geometry={headGeom}>
        <pointsMaterial
          map={glowMap}
          color={headColor}
          size={0.42}
          sizeAttenuation
          transparent
          opacity={0.95}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
      <points geometry={tailGeom}>
        <pointsMaterial
          map={glowMap}
          color={tailColor}
          size={0.36}
          sizeAttenuation
          transparent
          opacity={0.9}
          blending={AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </points>
    </>
  );
}

function CarShowroom({ selectedIndex, paintColor, studioLight, lightsOn }) {
  const specs = useMemo(() => buildVehicleGeometries(), []);

  useEffect(() => () => {
    specs.forEach((s) => {
      s.bodyGeom.dispose();
      s.trimGeom.dispose();
      s.glassGeom.dispose();
    });
  }, [specs]);

  const list = selectedIndex === -1 ? specs : [specs[selectedIndex]];
  const spacing = 1.9;

  return (
    <>
      <color attach="background" args={[studioLight ? '#18202c' : '#090e17']} />
      <ambientLight intensity={studioLight ? 1.2 : 0.45} />
      <directionalLight position={[4, 7, 5]} intensity={studioLight ? 2.4 : 1.1} color="#fff6e6" />
      <directionalLight position={[-4, 3, -4]} intensity={studioLight ? 1.0 : 0.6} color="#9bc0eb" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
        <planeGeometry args={[28, 12]} />
        <meshStandardMaterial color={studioLight ? '#232a36' : '#121721'} roughness={0.85} metalness={0.1} />
      </mesh>
      {list.map((spec, idx) => {
        const x = list.length === 1 ? 0 : (idx - (list.length - 1) / 2) * spacing;
        return (
          <group key={spec.name} position={[x, 0, 0]} scale={[7, 7, 7]}>
            <mesh geometry={spec.bodyGeom}>
              <meshStandardMaterial color={paintColor} vertexColors roughness={0.28} metalness={0.48} />
            </mesh>
            <mesh geometry={spec.trimGeom}>
              <meshStandardMaterial color="#ffffff" vertexColors roughness={0.45} metalness={0.35} />
            </mesh>
            <mesh geometry={spec.glassGeom}>
              <meshStandardMaterial color="#334d6e" emissive="#152438" emissiveIntensity={0.25} transparent opacity={0.72} roughness={0.12} metalness={0.4} depthWrite={false} />
            </mesh>
            <CarLights spec={spec} enabled={lightsOn} />
          </group>
        );
      })}
      <OrbitSetup />
    </>
  );
}

const NAMES = ['All (6)', 'Sedan', 'SUV', 'Box Truck', 'Sports Coupe', 'Hatchback', 'City Bus'];

export default function CarsInspectorPage() {
  const [selected, setSelected] = useState(-1);
  const [paint, setPaint] = useState(VEHICLE_PALETTE[0]);
  const [studioLight, setStudioLight] = useState(false);
  const [lightsOn, setLightsOn] = useState(true);

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative', background: '#090e17', color: '#e6edf6' }}>
      <Canvas
        camera={{ position: [0, 2.2, 6.2], fov: 38 }}
        dpr={[1, 2]}
        gl={{ antialias: true, toneMapping: ACESFilmicToneMapping }}
      >
        <CarShowroom selectedIndex={selected} paintColor={paint} studioLight={studioLight} lightsOn={lightsOn} />
      </Canvas>
      <div
        style={{
          position: 'fixed',
          top: '16px',
          left: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          alignItems: 'center',
          background: 'rgba(10, 14, 22, 0.86)',
          padding: '10px 12px',
          borderRadius: '10px',
          border: '1px solid rgba(255,255,255,0.14)',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: '12px',
        }}
      >
        <strong>Vehicles Inspector</strong>
        {NAMES.map((label, i) => {
          const idx = i - 1;
          const active = selected === idx;
          return (
            <button
              key={label}
              type="button"
              onClick={() => setSelected(idx)}
              style={{
                padding: '4px 8px',
                borderRadius: '5px',
                border: '1px solid rgba(255,255,255,0.2)',
                background: active ? '#ffd28a' : 'rgba(255,255,255,0.08)',
                color: active ? '#111' : '#e6edf6',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setStudioLight((v) => !v)}
          style={{
            padding: '4px 8px',
            borderRadius: '5px',
            border: '1px solid rgba(255,255,255,0.2)',
            background: 'rgba(255,255,255,0.08)',
            color: '#e6edf6',
            cursor: 'pointer',
          }}
        >
          {studioLight ? 'Studio Light' : 'Night Light'}
        </button>
        <button
          type="button"
          onClick={() => setLightsOn((v) => !v)}
          style={{
            padding: '4px 8px',
            borderRadius: '5px',
            border: '1px solid rgba(255,255,255,0.2)',
            background: lightsOn ? '#ffd28a' : 'rgba(255,255,255,0.08)',
            color: lightsOn ? '#111' : '#e6edf6',
            cursor: 'pointer',
          }}
        >
          {lightsOn ? 'Lights On' : 'Lights Off'}
        </button>
        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
          {VEHICLE_PALETTE.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`Color ${hex}`}
              onClick={() => setPaint(hex)}
              style={{
                width: '18px',
                height: '18px',
                borderRadius: '50%',
                background: hex,
                border: paint === hex ? '2px solid #ffd28a' : '1px solid rgba(255,255,255,0.35)',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
