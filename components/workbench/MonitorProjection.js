// Renders the 3D monitor mesh and synchronizes the CSS matrix3d transform and mobile sizing vars for the projected HTML desktop.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import { Matrix4, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import { RoomGLTFLoader } from './gltfLoader';
import MonitorConfetti from './MonitorConfetti';

export function monitorFocusDistance(size) {
  const aspect = size.width / Math.max(1, size.height);
  const scale = size.width <= 760 && aspect < 1 ? 1.56 : 1.3;
  return Math.min(1.16, 1.88 / aspect) / Math.tan(21 * Math.PI / 180) * scale;
}

export default function MonitorProjection({ basketScore, reduced, onEnter, desktopRef, desktop, onReady }) {
  const screen = useRef(null);
  const { camera, size, invalidate } = useThree();
  const projection = useMemo(() => new Matrix4(), []);
  const lastProjection = useRef({ element: null, matrix: new Matrix4(), width: 0, height: 0 });
  const pixelsToScreen = useMemo(() => new Matrix4().set(
    .376 / 1280, 0, 0, -.188,
    0, -.232 / 780, 0, .116,
    0, 0, 1, .0001,
    0, 0, 0, 1
  ), []);
  const viewport = useMemo(() => new Matrix4(), []);
  const edgePoints = useMemo(() => [new Vector3(), new Vector3(), new Vector3()], []);
  useEffect(() => { invalidate(); }, [desktop, invalidate]);
  useFrame(() => {
    if (!screen.current || !desktopRef.current) return;
    screen.current.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    // Project the HTML desktop onto the exact monitor plane, including perspective.
    viewport.set(
      size.width / 2, 0, 0, size.width / 2,
      0, -size.height / 2, 0, size.height / 2,
      0, 0, 0, 0,
      0, 0, 0, 1
    );
    projection.copy(viewport).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(screen.current.matrixWorld).multiply(pixelsToScreen);
    // Keep the CSS matrix invertible so browser hit-testing reaches desktop controls.
    projection.elements[10] = 1;
    const previous = lastProjection.current;
    if (previous.element === desktopRef.current && previous.width === size.width && previous.height === size.height && previous.matrix.equals(projection)) return;
    previous.element = desktopRef.current;
    previous.width = size.width; previous.height = size.height;
    previous.matrix.copy(projection);
    desktopRef.current.style.transform = `matrix3d(${projection.elements.join(',')})`;
    desktopRef.current.style.visibility = 'visible';
    // The HTML screen sits above WebGL, so SMAA cannot smooth its outer boundary.
    // Feather only that boundary by about one display pixel, including during zoom.
    edgePoints[0].set(0, 0, 0).applyMatrix4(projection);
    edgePoints[1].set(1280, 0, 0).applyMatrix4(projection);
    edgePoints[2].set(0, 780, 0).applyMatrix4(projection);
    const edgeX = Math.min(12, Math.max(.5, 1280 / Math.max(1, edgePoints[0].distanceTo(edgePoints[1]))));
    const edgeY = Math.min(12, Math.max(.5, 780 / Math.max(1, edgePoints[0].distanceTo(edgePoints[2]))));
    edgePoints[0].set(640, 390, 0).applyMatrix4(projection);
    desktopRef.current.dataset.screenX = String(Math.round(edgePoints[0].x));
    desktopRef.current.dataset.screenY = String(Math.round(edgePoints[0].y));
    desktopRef.current.style.setProperty('--screen-edge-x', `${edgeX}px`);
    desktopRef.current.style.setProperty('--screen-edge-y', `${edgeY}px`);
    // Keep touch UI inside the visible part of the physical monitor in portrait.
    const focusDistance = monitorFocusDistance(size);
    const pixelScale = size.height * 3.76 / (2 * focusDistance * Math.tan(21 * Math.PI / 180) * 1280);
    desktopRef.current.style.setProperty('--mobile-desktop-width', `${Math.min(1280, size.width / pixelScale - 20)}px`);
    desktopRef.current.style.setProperty('--mobile-touch', `${Math.max(44, 42 / pixelScale)}px`);
    desktopRef.current.style.setProperty('--mobile-font', `${Math.max(17, 13.5 / pixelScale)}px`);
  });
  const { scene } = useLoader(RoomGLTFLoader, '/models/monitor.glb');
  useEffect(() => { scene.traverse(object => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } }); }, [scene]);
  const preview = useLoader(TextureLoader, '/images/workbench-about-pixel.svg');
  useEffect(() => { onReady(); }, [onReady]);
  preview.colorSpace = SRGBColorSpace;
  const wallpaper = preview;
  return <group position={[1.5, 0, 0]} rotation={[0, Math.PI, 0]} scale={10} onClick={event => { event.stopPropagation(); if (event.delta <= 5) onEnter(); }}>
    <group position={[.196344, -.15, 0]}>
      <primitive object={scene} />
      <mesh ref={screen} position={[-.196344, .17128, .051]} rotation={[Math.PI + .139626, 0, Math.PI]}>
        <planeGeometry args={[.376, .232]} /><meshBasicMaterial map={wallpaper} toneMapped={false} />
        <MonitorConfetti score={basketScore} reduced={reduced}/>
      </mesh>
    </group>
  </group>;
}
