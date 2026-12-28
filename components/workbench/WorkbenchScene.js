// Composes the interactive Three.js room and coordinates its camera, objects, and readiness stages.
// It connects physical objects with ProductWorkbench state and exposes OrbitControls zoom through roomZoomBridge.
import { preloadAboutJourney } from './loadAboutJourney';
import { useAfterHoursTransition } from '../AfterHoursTransition';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, events as createPointerEvents, useFrame, useLoader, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { RoomGLTFLoader } from './gltfLoader';
import CityExterior, { NightEffects } from './CityExterior';
import { CityGLTFLoader, preloadCityBundle, TRAIN_MODEL_URL } from './cityLoader';
import PhotoFrame, { PHOTO_TARGET } from './PhotoFrame';
import Notebook, { NOTEBOOK_TARGET } from './Notebook';
import PaperBalls from './PaperBalls';
import PaperPile from './PaperPile.js';
import BasketballHoop from './BasketballHoop';
import MonitorConfetti from './MonitorConfetti';
import PreloadAssets from './PreloadAssets';
import { ModelBoundaryBox, ModelSlot } from './ModelLoadingBoundary';
import DustMotes from './DustMotes';
import Fireflies from './Fireflies';
import AmbientSoundscape from './AmbientSoundscape';
import { isRoomHover } from './roomHover.mjs';
import StationaryShadows from './StationaryShadows';
import InteractiveObject from './InteractiveObject';
import NoteProjection from './NoteProjection';
import StickyNotes from './StickyNotes';
import { NOTE_EDITOR_Z, NOTE_WALL_Z, noteBoundsForWidth, notePlacementRect } from './notePlacement.mjs';
import CozyRoom from './CozyRoom';
import DeskLamp from './DeskLamp';
import Radio from './Radio';
import CeilingLight from './CeilingLight';
import Plant from './Plant';
import Pascal from './Pascal';
import DeskCat from './DeskCat';
import Stool from './Stool';
import Upliance from './Upliance';
import Chair from './Chair';
import Keyboard from './Keyboard';
import WorkBuildBoard, { WORK_BOARD_TARGET } from './WorkBuildBoard';
import { DEFAULT_ROOM_YEAR, roomHasObject } from './roomYears.mjs';
import { distanceForZoomProgress, roomZoomBridge, ROOM_FOCUS_PROGRESS, ROOM_FOCUS_ZOOM_DELTA, ROOM_MAX_DISTANCE, ROOM_MIN_DISTANCE, stepWindowZoom, WINDOW_DEFAULT_ZOOM, windowZoomFov, zoomMultiplier, zoomProgressForDistance } from './cameraZoom.mjs';
import { ACESFilmicToneMapping, Box3, Euler, Quaternion, Matrix4, Spherical, SRGBColorSpace, TextureLoader, TOUCH, Vector3 } from 'three';

const ROOM_ATMOSPHERE={
  '2021':{background:'#8faea8',sky:'#dce9dc',ground:'#76644e',ambient:.84,directional:1.2,directionalColor:'#fff0cd',windowLight:2.8,windowColor:'#d8eff0',exposure:1},
  '2025':{background:'#354e54',sky:'#aabfc0',ground:'#4c5048',ambient:.6,directional:.78,directionalColor:'#c5d6d8',windowLight:3.5,windowColor:'#9ec7cf',exposure:.88},
  '2026':{background:'#091321',sky:'#c8d4d0',ground:'#494237',ambient:.54,directional:.92,directionalColor:'#c7d5df',windowLight:4.2,windowColor:'#8abbd9',exposure:.85},
};

// Reports a rolling render rate twice per second without adding another render loop.
function FpsMeter() {
  const sample = useRef({ frames:0, startedAt:0 });
  const slowStartDetected = useRef(false);
  useFrame(state => {
    const now = state.clock.elapsedTime;
    if (!sample.current.startedAt) sample.current.startedAt = now;
    sample.current.frames += 1;
    const elapsed = now - sample.current.startedAt;
    if (elapsed < .5) return;
    const fps = Math.round(sample.current.frames / elapsed);
    if (now <= 4 && fps < 20 && !slowStartDetected.current) {
      slowStartDetected.current = true;
      window.dispatchEvent(new CustomEvent('workbench:slow-start'));
    }
    const label = document.getElementById('fps-meter');
    const performanceWarning = slowStartDetected.current || label?.dataset.performanceWarning === 'true';
    if (label) {
      label.textContent = `${fps} FPS`;
      label.setAttribute('aria-label', `Frame rate ${fps} frames per second`);
      label.dataset.performanceWarning = String(performanceWarning);
    }
    sample.current = { frames:0, startedAt:now };
  }, -2);
  return null;
}

// Performance mode stays uncapped: it trades visual quality for available frame time,
// then adjusts render resolution only while consecutive active frames show sustained load.
function AdaptivePerformanceDpr({ enabled }) {
  const { setDpr, invalidate } = useThree();
  const sample = useRef({ dpr:1, elapsed:0, frames:0 });
  useEffect(() => {
    sample.current = { dpr:1, elapsed:0, frames:0 };
    if (!enabled) return;
    setDpr(1);
    invalidate();
  }, [enabled, setDpr, invalidate]);
  useFrame((_, delta) => {
    if (!enabled) return;
    // Demand rendering leaves long gaps between idle frames; those are not slow frames.
    if (delta > .1) { sample.current.elapsed=0; sample.current.frames=0; return; }
    const current = sample.current;
    current.elapsed += delta;
    current.frames += 1;
    if (current.elapsed < 1) return;
    const fps = current.frames / current.elapsed;
    const next = fps < 42 ? Math.max(.6, current.dpr-.1) : fps > 57 ? Math.min(1, current.dpr+.1) : current.dpr;
    if (next !== current.dpr) { current.dpr=next; setDpr(next); invalidate(); }
    current.elapsed=0;
    current.frames=0;
  }, -3);
  return null;
}

const MOTION_UPSCALE_DPR = .75;
const MOTION_SETTLE_MS = 140;
const MOTION_FPS_THRESHOLD = 25;
const MOTION_FPS_WINDOW_SEC = .5;
const MOTION_FPS_REQUIRED_WINDOWS = 2;

// Spatial upscaling: lowers DPR briefly while the camera actively moves, then restores native DPR on rest,
// unless active rendering is already consistently above 25 FPS.
function DynamicMotionDpr({ enabled, optimised, highDetail }) {
  const { setDpr, invalidate } = useThree();
  const prevPos = useRef(new Vector3());
  const prevQuat = useRef(new Quaternion());
  const initialized = useRef(false);
  const activeDpr = useRef(null);
  const settleTimer = useRef(null);
  const fpsState = useRef({ elapsed: 0, frames: 0, goodWindows: 0, consistentAboveThreshold: false });
  const targetDpr = highDetail ? Math.min(1.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1) : 1;

  useEffect(() => {
    window.clearTimeout(settleTimer.current);
    initialized.current = false;
    activeDpr.current = targetDpr;
    fpsState.current = { elapsed: 0, frames: 0, goodWindows: 0, consistentAboveThreshold: false };
    if (!optimised) {
      setDpr(targetDpr);
      invalidate();
    }
    return () => window.clearTimeout(settleTimer.current);
  }, [enabled, optimised, targetDpr, setDpr, invalidate]);

  useFrame(({ camera }, delta) => {
    if (!enabled) return;
    if (delta > 0 && delta <= .1) {
      const stats = fpsState.current;
      stats.elapsed += delta;
      stats.frames += 1;
      if (stats.elapsed >= MOTION_FPS_WINDOW_SEC && stats.frames >= 4) {
        const fps = stats.frames / stats.elapsed;
        if (fps > MOTION_FPS_THRESHOLD) {
          stats.goodWindows = Math.min(MOTION_FPS_REQUIRED_WINDOWS, stats.goodWindows + 1);
          if (stats.goodWindows >= MOTION_FPS_REQUIRED_WINDOWS) {
            stats.consistentAboveThreshold = true;
          }
        } else {
          stats.goodWindows = 0;
          stats.consistentAboveThreshold = false;
        }
        stats.elapsed = 0;
        stats.frames = 0;
      }
    }
    if (!initialized.current) {
      prevPos.current.copy(camera.position);
      prevQuat.current.copy(camera.quaternion);
      initialized.current = true;
      return;
    }
    const moved =
      prevPos.current.distanceToSquared(camera.position) > 1e-6 ||
      Math.abs(prevQuat.current.dot(camera.quaternion)) < .9999995;
    prevPos.current.copy(camera.position);
    prevQuat.current.copy(camera.quaternion);
    if (fpsState.current.consistentAboveThreshold) {
      window.clearTimeout(settleTimer.current);
      if (activeDpr.current !== targetDpr) {
        activeDpr.current = targetDpr;
        setDpr(targetDpr);
        invalidate();
      }
      return;
    }
    if (!moved) return;

    window.clearTimeout(settleTimer.current);
    if (activeDpr.current !== MOTION_UPSCALE_DPR) {
      activeDpr.current = MOTION_UPSCALE_DPR;
      setDpr(MOTION_UPSCALE_DPR);
      invalidate();
    }
    settleTimer.current = window.setTimeout(() => {
      if (activeDpr.current !== targetDpr) {
        activeDpr.current = targetDpr;
        setDpr(targetDpr);
        invalidate();
      }
    }, MOTION_SETTLE_MS);
  }, .2);

  return null;
}

function roomEvents(store) {
  const events = createPointerEvents(store);
  return { ...events, compute(event, state, previous) {
    state.raycaster.roomHoverOnly = isRoomHover(event, state.internal.capturedMap.size > 0);
    events.compute(event, state, previous);
  } };
}

function FirstRoomFrame({ onReady }) {
  const frames = useRef(0);
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    if (typeof gl.compileAsync === 'function') {
      gl.compileAsync(scene, camera).then(() => invalidate()).catch(() => {});
    }
  }, [gl, scene, camera, invalidate]);
  useFrame(() => {
    if (frames.current >= 4) return;
    frames.current += 1;
    if (frames.current === 4) onReady?.();
    else invalidate();
  });
  return null;
}

function monitorFocusDistance(size) {
  const aspect = size.width / Math.max(1, size.height);
  const scale = size.width <= 760 && aspect < 1 ? 1.56 : 1.3;
  return Math.min(1.16, 1.88 / aspect) / Math.tan(21 * Math.PI / 180) * scale;
}

function Monitor({ basketScore, reduced, onEnter, desktopRef, desktop, onReady }) {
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
  // Lens passes can only filter the WebGL texture, so use the static About Me preview for either radio state.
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
// Original desk-centred viewing target.
const ROOM_TARGET = [0, .2128, -.51];
// Keep both orbit extremes inside the room at the 24-unit zoom-out limit.
const ROOM_MIN_AZIMUTH = -22 * Math.PI / 180;
const ROOM_MAX_AZIMUTH = 1.2;
const MOBILE_WORK_BOARD_FRAME_OFFSET = 2.65;
const MOBILE_WORK_BOARD_LOOK_DOWN = 3;

function Camera({ paperOrbit, photo, workBoard, projectorState, pauseCamera, tourCameraRef, tourActive = false, tourPaused = false, upliance, onUplianceArrive, entered, outside, onOutsideArrive, windowZoomControls, notebook, citySettings, reduced, onArrive, interactionBlocked, noteMode, noteX, noteY, notePlacement, roomResetKey }) {
  const { camera, gl, scene, size, invalidate } = useThree();
  const { cameraX, cameraY, cameraZ, targetX, targetY, targetZ, fov } = citySettings;
  const roomCameraZ=size.width<=760?Math.max(18.5,11.2/(size.width/size.height)):14.8;
  const roomHome = useMemo(() => {
    const target = new Vector3(...ROOM_TARGET);
    const offset = new Vector3(6,3.5,roomCameraZ).sub(target);
    // Keep the responsive starting view inside the chosen zoom-out limit.
    return target.add(offset.clampLength(0,22));
  }, [roomCameraZ]);
  const transition = useRef(null);
  const tourTween = useRef(null);
  const tourActiveRef = useRef(tourActive);
  tourActiveRef.current = tourActive;
  const orbit = useRef(null);
  const emitZoom = useRef(() => {});
  const roomPosition = useRef(null);
  const appliedRoomReset = useRef(roomResetKey);
  const wasFocused = useRef(false);
  const zoomFocusArmed = useRef(true);
  const zoomFocusTarget = useRef(null);
  const zoomAimStart = useRef(null);
  const zoomReturn = useRef(null);
  const zoomSightReturn = useRef(null);
  const windowLook = useRef({center:null,yaw:0,pitch:0,targetYaw:0,targetPitch:0,drag:null});
  const windowZoom = useRef({target:0,progress:0,exitReadyAt:0});
  const tourWindowRate = useRef(null);
  const windowBaseFov = useRef(fov);
  windowBaseFov.current = fov;
  const initialRoomCamera=useRef(false);
  useLayoutEffect(()=>{
    if(initialRoomCamera.current)return;
    initialRoomCamera.current=true;
    const target = new Vector3(...ROOM_TARGET);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    camera.position.copy(reducedMotion ? roomHome : roomHome.clone().sub(target).setLength(24).add(target));
    camera.lookAt(...ROOM_TARGET);
    camera.updateProjectionMatrix();
    invalidate();
  },[camera,roomHome,invalidate]);
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    controls.target.set(...ROOM_TARGET);
    controls.enablePan = false;
    controls.touches.ONE = TOUCH.ROTATE;
    controls.touches.TWO = TOUCH.DOLLY_PAN;
    gl.domElement.style.touchAction = 'none';
    controls.enableDamping = false;
    controls.dampingFactor = .12;
    controls.minDistance = ROOM_MIN_DISTANCE;
    controls.maxDistance = ROOM_MAX_DISTANCE;
    controls.minAzimuthAngle = ROOM_MIN_AZIMUTH;
    controls.maxAzimuthAngle = ROOM_MAX_AZIMUTH;
    controls.minPolarAngle = .75;
    controls.maxPolarAngle = 1.55;
    controls.rotateSpeed = .55;
    controls.zoomSpeed = .7;
    // Preserve the pointer ray while the object itself is pulled toward the
    // view centre, so trackpad zoom does not feel detached from the cursor.
    controls.zoomToCursor = true;
    controls.screenSpacePanning = true;
    controls.enabled = false;
    const homeDistance = roomHome.distanceTo(controls.target);
    const defaultTarget = new Vector3(...ROOM_TARGET);
    const focusBounds = new Box3();
    const focusCenter = new Vector3();
    let aimResetTimer = null;
    const interruptZoomReturn = () => {
      if (!zoomReturn.current) return false;
      zoomReturn.current = null;
      zoomAimStart.current = null;
      zoomFocusTarget.current = null;
      zoomFocusArmed.current = true;
      // The partially returned camera becomes the baseline for the next
      // gesture instead of forcing the visitor to wait for the old one.
      roomPosition.current = camera.position.clone();
      controls.enabled = true;
      controls.update();
      invalidate();
      return true;
    };
    const setCenteredCursor = (active, progress=0) => {
      const bounds = gl.domElement.getBoundingClientRect();
      window.dispatchEvent(new CustomEvent('room-zoom-cursor',{detail:{active,progress,x:bounds.left+bounds.width/2,y:bounds.top+bounds.height/2}}));
    };
    const restoreUncommittedAim = () => {
      const start = zoomAimStart.current;
      if (!start || !zoomFocusArmed.current) return;
      window.clearTimeout(aimResetTimer);
      aimResetTimer = null;
      zoomAimStart.current = null;
      zoomFocusTarget.current = null;
      zoomSightReturn.current = null;
      setCenteredCursor(false);
      controls.enabled = false;
      zoomReturn.current = {
        fromPosition:camera.position.clone(),
        toPosition:start.position,
        fromTarget:controls.target.clone(),
        toTarget:defaultTarget.clone(),
        elapsed:0,
        duration:3,
      };
      invalidate();
    };
    const scheduleAimRestore = () => {
      window.clearTimeout(aimResetTimer);
      aimResetTimer = window.setTimeout(restoreUncommittedAim,110);
    };
    const retargetZoom = inward => {
      if (!inward) {
        if (controls.target.distanceToSquared(defaultTarget) > .0001) {
          zoomSightReturn.current={from:controls.target.clone(),to:defaultTarget.clone(),elapsed:0,duration:1.35};
          invalidate();
        }
        return;
      }
      zoomSightReturn.current=null;
      let nextTarget = defaultTarget;
      if (inward) {
        const hovered = scene.getObjectByProperty('uuid', gl.domElement.dataset.cursorObject || '');
        if (typeof hovered?.userData?.roomZoomFocus === 'function') {
          if (zoomFocusTarget.current && zoomFocusTarget.current !== hovered) restoreUncommittedAim();
          if (!zoomAimStart.current) {
            const position=camera.position.clone(),target=controls.target.clone();
            zoomAimStart.current = {position,target,multiplier:zoomMultiplier(homeDistance,position.distanceTo(target))};
            setCenteredCursor(true,0);
          }
          zoomFocusTarget.current = hovered;
          scheduleAimRestore();
        }
        const object = zoomFocusTarget.current;
        if (typeof object?.userData?.roomZoomFocus !== 'function') return;
        object.updateWorldMatrix(true,true);
        focusBounds.setFromObject(object);
        if (focusBounds.isEmpty()) return;
        nextTarget = focusBounds.getCenter(focusCenter);
      }
      controls.target.lerp(nextTarget,.55);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    };
    // Run before OrbitControls' bubble listener so its dolly follows the newly
    // aimed line of sight instead of always moving toward the middle of the desk.
    const aimWheel = event => {
      interruptZoomReturn();
      if (!controls.enabled || !event.deltaY) return;
      retargetZoom(event.deltaY < 0);
    };
    const interruptPointer = () => { zoomSightReturn.current=null;interruptZoomReturn(); };
    const cancelAimWhenPointerLeaves = () => {
      const hoveredId = gl.domElement.dataset.cursorObject;
      if (zoomFocusTarget.current && zoomFocusTarget.current.uuid !== hoveredId) restoreUncommittedAim();
    };
    gl.domElement.addEventListener('wheel',aimWheel,{capture:true,passive:true});
    gl.domElement.addEventListener('pointerdown',interruptPointer,{capture:true,passive:true});
    gl.domElement.addEventListener('cursor-object-change',cancelAimWhenPointerLeaves);
    const listeners = new Set();
    let lastZoomDistance = null;
    const getSnapshot = () => {
      const distance = camera.position.distanceTo(controls.target);
      return {
        distance,
        progress: zoomProgressForDistance(distance, controls.minDistance, controls.maxDistance),
        multiplier: zoomMultiplier(homeDistance, distance),
        enabled: controls.enabled,
      };
    };
    const notifyZoom = () => {
      const snapshot = getSnapshot();
      if (controls.enabled && lastZoomDistance !== null && Math.abs(snapshot.distance - lastZoomDistance) > .01) {
        window.dispatchEvent(new CustomEvent('cursor-zoom', { detail: { delta: (snapshot.distance - lastZoomDistance) * 80 } }));
      }
      lastZoomDistance = controls.enabled ? snapshot.distance : null;
      listeners.forEach(listener => listener(snapshot));
      // There is no lower buffer zone: object-directed aiming starts at any
      // room zoom and remains tentative until it focuses or rolls back.
      if (snapshot.progress < ROOM_FOCUS_PROGRESS) zoomFocusArmed.current = true;
      const aimedZoomDelta=zoomAimStart.current ? snapshot.multiplier-zoomAimStart.current.multiplier : 0;
      if(zoomFocusTarget.current&&zoomAimStart.current){
        // Advance the custom cursor with zoom intent instead of sending it to
        // the centre on the first wheel event. A .15x focus gesture moves it
        // roughly a quarter of the way; larger bursts continue the approach.
        setCenteredCursor(true,1-Math.exp(-Math.max(0,aimedZoomDelta)/.5));
      }
      const decisiveObjectZoom=!!zoomFocusTarget.current&&aimedZoomDelta>=ROOM_FOCUS_ZOOM_DELTA;
      if ((snapshot.progress >= ROOM_FOCUS_PROGRESS || decisiveObjectZoom) && zoomFocusArmed.current) {
        const hovered = scene.getObjectByProperty('uuid', gl.domElement.dataset.cursorObject || '');
        const object = typeof hovered?.userData?.roomZoomFocus === 'function' ? hovered : zoomFocusTarget.current;
        const focus = object?.userData?.roomZoomFocus;
        if (typeof focus === 'function') {
          zoomFocusArmed.current = false;
          zoomAimStart.current = null;
          zoomFocusTarget.current = null;
          zoomReturn.current = null;
          zoomSightReturn.current = null;
          delete gl.domElement.dataset.cursorObject;
          gl.domElement.dispatchEvent(new CustomEvent('cursor-object-change',{bubbles:true}));
          setCenteredCursor(false);
          window.clearTimeout(aimResetTimer);
          focus();
        }
      }
    };
    const zoomApi = {
      getSnapshot,
      subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
      setProgress(progress) {
        interruptZoomReturn();
        if (!controls.enabled) return;
        const distance = distanceForZoomProgress(progress, controls.minDistance, controls.maxDistance);
        retargetZoom(distance < camera.position.distanceTo(controls.target));
        camera.position.sub(controls.target).setLength(distance).add(controls.target);
        controls.update();
        invalidate();
      },
    };
    const onChange = () => { invalidate(); notifyZoom(); };
    controls.addEventListener('change', onChange);
    orbit.current = controls; paperOrbit.current = controls;
    emitZoom.current = notifyZoom;
    roomZoomBridge.setApi(zoomApi);
    return () => { window.clearTimeout(aimResetTimer); setCenteredCursor(false); gl.domElement.removeEventListener('wheel',aimWheel,{capture:true}); gl.domElement.removeEventListener('pointerdown',interruptPointer,{capture:true}); gl.domElement.removeEventListener('cursor-object-change',cancelAimWhenPointerLeaves); controls.removeEventListener('change', onChange); controls.dispose(); emitZoom.current = () => {}; roomZoomBridge.setApi(null); orbit.current = null; paperOrbit.current = null; };
  }, [camera, gl, scene, invalidate, paperOrbit, roomHome]);
  const focused = !!(photo || workBoard || entered || outside || notebook || upliance || noteMode);
  useEffect(() => {
    if(focused){
      // A focused view disables room hit testing. Clear both the latched aim
      // and its DOM hover marker so the first wheel after returning uses
      // OrbitControls' pointer-relative dolly instead of the previous object.
      zoomAimStart.current=null;
      zoomFocusTarget.current=null;
      zoomReturn.current=null;
      zoomSightReturn.current=null;
      zoomFocusArmed.current=true;
      if(gl.domElement.dataset.cursorObject){
        delete gl.domElement.dataset.cursorObject;
        gl.domElement.dispatchEvent(new CustomEvent('cursor-object-change',{bubbles:true}));
      }
      window.dispatchEvent(new CustomEvent('room-zoom-cursor',{detail:{active:false}}));
    }
    if(orbit.current) {
      orbit.current.enabled = !tourActive && !interactionBlocked && !photo && !workBoard && !entered && !outside && !notebook && !upliance && !!transition.current?.done;
      emitZoom.current();
    }
  }, [tourActive, focused, interactionBlocked, entered, outside, notebook, upliance, photo, workBoard, noteMode, gl]);
  useEffect(() => {
    if (!tourCameraRef) return;
    const spherical = new Spherical();
    const offset = new Vector3();
    const projVec = new Vector3();
    const homeDistance = roomHome.distanceTo(new Vector3(...ROOM_TARGET));
    const glideCamera = ({ position, target = ROOM_TARGET, duration = 1.6, fov: nextFov = 42 }) => {
      tourTween.current = {
        fromPos: camera.position.clone(),
        toPos: new Vector3(...position),
        fromTarget: lookTarget.current.clone(),
        toTarget: new Vector3(...target),
        fromFov: camera.fov,
        toFov: nextFov,
        elapsed: 0,
        duration: Math.max(0.1, duration),
        done: false,
      };
      invalidate();
    };
    tourCameraRef.current = {
      glideCamera,
      orbitBy({ deltaAzimuth = 0, deltaPolar = 0, distance, zoomMultiplier, duration = 2.2, target = ROOM_TARGET }) {
        const targetVec = new Vector3(...target);
        offset.copy(camera.position).sub(targetVec);
        spherical.setFromVector3(offset);
        spherical.theta = Math.max(ROOM_MIN_AZIMUTH, Math.min(ROOM_MAX_AZIMUTH, spherical.theta + deltaAzimuth));
        spherical.phi = Math.max(0.75, Math.min(1.55, spherical.phi + deltaPolar));
        const resolvedDistance = Number.isFinite(zoomMultiplier) && zoomMultiplier > 0
          ? homeDistance / zoomMultiplier
          : distance;
        if (Number.isFinite(resolvedDistance)) {
          spherical.radius = Math.max(ROOM_MIN_DISTANCE, Math.min(ROOM_MAX_DISTANCE, resolvedDistance));
        }
        offset.setFromSpherical(spherical).add(targetVec);
        glideCamera({ position: offset.toArray(), target, duration, fov: 42 });
      },
      resetToHome({ zoomMultiplier = 1.0, azimuth, duration = 1.6, target = ROOM_TARGET } = {}) {
        const targetVec = new Vector3(...target);
        offset.copy(roomHome).sub(targetVec);
        spherical.setFromVector3(offset);
        if (Number.isFinite(azimuth)) {
          spherical.theta = Math.max(ROOM_MIN_AZIMUTH, Math.min(ROOM_MAX_AZIMUTH, azimuth));
        }
        if (Number.isFinite(zoomMultiplier) && zoomMultiplier > 0) {
          spherical.radius = Math.max(ROOM_MIN_DISTANCE, Math.min(ROOM_MAX_DISTANCE, homeDistance / zoomMultiplier));
        }
        offset.setFromSpherical(spherical).add(targetVec);
        glideCamera({ position: offset.toArray(), target, duration, fov: 42 });
      },
      lookOutside({ yaw = 0, pitch = 0, zoom = WINDOW_DEFAULT_ZOOM, rate = 2.6 }) {
        if (!windowLook.current.center) return false;
        tourWindowRate.current = rate;
        windowLook.current.targetYaw = yaw;
        windowLook.current.targetPitch = pitch;
        windowZoom.current.target = Math.max(WINDOW_DEFAULT_ZOOM, Math.min(1, zoom));
        invalidate();
        return true;
      },
      projectPoint(worldPoint) {
        if (!worldPoint || worldPoint.length < 3) return null;
        camera.updateMatrixWorld();
        projVec.set(worldPoint[0], worldPoint[1], worldPoint[2]).project(camera);
        const rect = gl.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        const visible = projVec.z >= -1 && projVec.z <= 1;
        return {
          x: rect.left + ((projVec.x + 1) * 0.5) * rect.width,
          y: rect.top + ((1 - projVec.y) * 0.5) * rect.height,
          visible,
        };
      },
      cancelTourMotion() {
        tourTween.current = null;
      },
      isSettled() {
        return (!transition.current || transition.current.done) && (!tourTween.current || tourTween.current.done);
      },
    };
    return () => {
      if (tourCameraRef.current) tourCameraRef.current = null;
    };
  }, [tourCameraRef, camera, gl, invalidate, roomHome]);
  useEffect(() => { if (orbit.current) orbit.current.enableDamping = !reduced; }, [reduced]);
  useEffect(() => { if (!tourPaused) invalidate(); }, [tourPaused, invalidate]);
  const lookTarget = useRef(new Vector3(...ROOM_TARGET));
  useEffect(() => {
    const element=gl.domElement, look=windowLook.current, zoom=windowZoom.current;
    look.center=null;look.drag=null;look.yaw=0;look.pitch=0;look.targetYaw=0;look.targetPitch=0;
    zoom.target=outside ? WINDOW_DEFAULT_ZOOM : 0;zoom.progress=outside ? WINDOW_DEFAULT_ZOOM : 0;zoom.exitReadyAt=0;
    if(!outside){
      if(windowZoomControls)windowZoomControls.current=null;
      return;
    }
    const rotation=new Quaternion(), angles=new Euler(0,0,0,'YXZ');
    const applyWindowLook = () => {
      if (!look.center) return;
      rotation.setFromEuler(angles.set(look.pitch, look.yaw, 0, 'YXZ'));
      camera.quaternion.copy(look.center).multiply(rotation);
      camera.getWorldDirection(lookTarget.current).multiplyScalar(12).add(camera.position);
    };
    const windowBounds = () => {
      const wide = (camera.aspect || 1) > 1.1;
      return {
        minYaw: wide ? -.22 : -.56,
        maxYaw: wide ? .22 : .56,
        minPitch: wide ? -.10 : -.14,
        maxPitch: wide ? .18 : .20,
      };
    };
    if(windowZoomControls){
      windowZoomControls.current={
        handleWheel(delta, wheelEvent){
          if(!transition.current?.done)return delta<0?'zoom':false;
          if(delta<0){
            const prevTarget = zoom.target;
            const step = Math.min(.35, Math.abs(delta)/400);
            zoom.target=Math.min(1,zoom.target+step);
            if (wheelEvent && look.center && typeof wheelEvent.clientX === 'number' && zoom.target > prevTarget) {
              const rect = element.getBoundingClientRect();
              if (rect.width > 0 && rect.height > 0) {
                const nx = ((wheelEvent.clientX - rect.left) / rect.width) * 2 - 1;
                const ny = ((wheelEvent.clientY - rect.top) / rect.height) * 2 - 1;
                const fov1 = windowZoomFov(windowBaseFov.current, prevTarget) * Math.PI / 180;
                const fov2 = windowZoomFov(windowBaseFov.current, zoom.target) * Math.PI / 180;
                const dTanY = Math.tan(fov1 * .5) - Math.tan(fov2 * .5);
                const dTanX = dTanY * (camera.aspect || 1);
                const { minYaw, maxYaw, minPitch, maxPitch } = windowBounds();
                look.targetYaw = Math.max(minYaw, Math.min(maxYaw, look.targetYaw - nx * dTanX * 1.4));
                look.targetPitch = Math.max(minPitch, Math.min(maxPitch, look.targetPitch - ny * dTanY * 1.4));
              }
            }
            zoom.exitReadyAt=performance.now()+450;
            window.dispatchEvent(new CustomEvent('cursor-zoom',{detail:{delta}}));
            invalidate();
            return 'zoom';
          }
          if(zoom.target>WINDOW_DEFAULT_ZOOM){
            const step = Math.min(.35, delta/400);
            const prevSpan = zoom.target - WINDOW_DEFAULT_ZOOM;
            zoom.target=Math.max(WINDOW_DEFAULT_ZOOM,zoom.target-step);
            if (look.center && prevSpan > 0) {
              const ratio = (zoom.target - WINDOW_DEFAULT_ZOOM) / prevSpan;
              look.targetYaw *= ratio;
              look.targetPitch *= ratio;
            }
            zoom.exitReadyAt=performance.now()+450;
            window.dispatchEvent(new CustomEvent('cursor-zoom',{detail:{delta}}));
            invalidate();
            return 'zoom';
          }
          if(zoom.progress>WINDOW_DEFAULT_ZOOM+.02||performance.now()<zoom.exitReadyAt)return 'cooldown';
          return false;
        },
      };
    }
    const down=event=>{
      if(look.drag || event.button!==0 || !transition.current?.done || !look.center)return;
      look.drag={id:event.pointerId,x:event.clientX,y:event.clientY,yaw:look.yaw,pitch:look.pitch,touch:event.pointerType==='touch'};
      element.setPointerCapture(event.pointerId);
    };
    const move=event=>{
      if(!look.drag || look.drag.id!==event.pointerId)return;
      const sign = -1;
      const { minYaw, maxYaw, minPitch, maxPitch } = windowBounds();
      look.yaw=Math.max(minYaw,Math.min(maxYaw,look.drag.yaw+sign*(event.clientX-look.drag.x)*.002));
      look.pitch=Math.max(minPitch,Math.min(maxPitch,look.drag.pitch+sign*(event.clientY-look.drag.y)*.002));
      look.targetYaw = look.yaw;
      look.targetPitch = look.pitch;
      applyWindowLook();
      invalidate();
    };
    const up=event=>{
      if(look.drag?.id!==event.pointerId)return;
      look.drag=null;
      if(element.hasPointerCapture(event.pointerId))element.releasePointerCapture(event.pointerId);
    };
    element.addEventListener('pointerdown',down);element.addEventListener('pointermove',move);
    element.addEventListener('pointerup',up);element.addEventListener('pointercancel',up);
    return ()=>{
      if(look.drag && element.hasPointerCapture(look.drag.id))element.releasePointerCapture(look.drag.id);
      look.drag=null;
      zoom.target=0;zoom.progress=0;zoom.exitReadyAt=0;
      if(windowZoomControls)windowZoomControls.current=null;
      element.removeEventListener('pointerdown',down);element.removeEventListener('pointermove',move);
      element.removeEventListener('pointerup',up);element.removeEventListener('pointercancel',up);
    };
  }, [outside,camera,gl,invalidate,windowZoomControls]);
  const callback = useRef(onArrive);
  callback.current = onArrive;
  const applianceCallback=useRef(onUplianceArrive);
  applianceCallback.current=onUplianceArrive;
  const outsideCallback=useRef(onOutsideArrive);
  outsideCallback.current=onOutsideArrive;
  useEffect(() => {
    const returningToRoom = !focused && wasFocused.current;
    const resetRoom = !focused && appliedRoomReset.current !== roomResetKey;
    if (resetRoom || returningToRoom) {
      appliedRoomReset.current = roomResetKey;
      roomPosition.current = roomHome.clone();
    }
    const entrance = !transition.current && !focused;
    if (focused && !wasFocused.current) roomPosition.current = camera.position.clone();
    wasFocused.current = focused;
    if (orbit.current) {
      orbit.current.enabled = false;
      orbit.current.maxDistance = ROOM_MAX_DISTANCE;
      orbit.current.minAzimuthAngle = ROOM_MIN_AZIMUTH;
      orbit.current.maxAzimuthAngle = ROOM_MAX_AZIMUTH;
    }
    // Approach perpendicular to the screen until its surface covers the viewport.
    const distance = monitorFocusDistance(size);
    // Fill the viewport with the open spread, seen almost straight down.
    const notebookDistance = Math.max(.82, 1.15 / (size.width / size.height)) / Math.tan(21 * Math.PI / 180) * 1.2;
    const notebookCamera = new Vector3(...NOTEBOOK_TARGET).add(new Vector3(0, .96, .28).multiplyScalar(notebookDistance));
    // Fit the full square sheet vertically; the previous width-only calculation cropped and offset the note.
    const noteDistance = Math.max(.36,.36/(size.width/size.height))/Math.tan(21*Math.PI/180)*1.25;
    const noteArea = notePlacementRect(noteBoundsForWidth(size.width));
    const noteTarget = noteMode==='wall' ? new Vector3(noteArea.x,noteArea.y,NOTE_WALL_Z) : noteMode==='read' ? new Vector3(noteX,noteY,NOTE_EDITOR_Z) : new Vector3(notePlacement.x,notePlacement.y+.053,notePlacement.z);
    const noteCamera = noteMode==='wall'
      ? noteTarget.clone().add(new Vector3(0,0,Math.max(2.5,(noteArea.width/2+.415)/(size.width/size.height))/Math.tan(21*Math.PI/180)))
      : noteTarget.clone().add(noteMode==='read'?new Vector3(0,0,noteDistance):new Vector3(0,.995,.1).multiplyScalar(noteDistance));
    const applianceTarget=upliance ? new Vector3(...upliance.target) : null;
    const applianceDistance=upliance ? Math.max(upliance.height/2,upliance.width/2/(size.width/size.height))/Math.tan(21*Math.PI/180)*1.35 : 0;
    const applianceCamera=upliance ? applianceTarget.clone().add(new Vector3(...upliance.normal).multiplyScalar(applianceDistance)) : null;
    const photoTarget = new Vector3(...PHOTO_TARGET);
    const photoDistance = Math.max(.68, .68 / (size.width / size.height)) / Math.tan(21 * Math.PI / 180) * 1.3;
    const photoCamera = photoTarget.clone().add(new Vector3(0, 0, photoDistance));
    const projectorPull=projectorState?.pull||{x:0,y:0};
    const workBoardTarget = new Vector3(
      WORK_BOARD_TARGET[0]+projectorPull.x*2.4*1.18,
      WORK_BOARD_TARGET[1]+projectorPull.y*1.35*.82,
      WORK_BOARD_TARGET[2]
    );
    const mobileWorkBoard=size.width<=760;
    const workBoardFocusTarget = mobileWorkBoard ? workBoardTarget.clone().add(new Vector3(0,MOBILE_WORK_BOARD_FRAME_OFFSET,0)) : workBoardTarget;
    const workBoardLookTarget = mobileWorkBoard ? workBoardFocusTarget.clone().add(new Vector3(0,-MOBILE_WORK_BOARD_LOOK_DOWN,0)) : workBoardFocusTarget;
    const workBoardDistance = Math.max(1.575,2.6/(size.width/size.height))/Math.tan(21*Math.PI/180)*1.24;
    const workBoardCamera = workBoardFocusTarget.clone().add(new Vector3(0,mobileWorkBoard ? -.55 : .05,workBoardDistance));
    windowZoom.current.target = outside ? WINDOW_DEFAULT_ZOOM : 0;
    windowZoom.current.progress = outside ? WINDOW_DEFAULT_ZOOM : 0;
    windowZoom.current.exitReadyAt = 0;
    tourWindowRate.current = null;
    tourTween.current = null;
    transition.current = { from:camera.position.clone(), fovFrom:camera.fov, fovTo:outside ? windowZoomFov(fov, WINDOW_DEFAULT_ZOOM) : 42, lookFrom:lookTarget.current.clone(), lookTo:photo ? photoTarget : workBoard ? workBoardLookTarget : upliance ? applianceTarget : noteMode ? noteTarget : notebook ? new Vector3(...NOTEBOOK_TARGET) : outside ? new Vector3(targetX,targetY,targetZ) : (entered ? new Vector3(1.5, .2128, -.51) : new Vector3(...ROOM_TARGET)), to:photo ? photoCamera : workBoard ? workBoardCamera : upliance ? applianceCamera : noteMode ? noteCamera : notebook ? notebookCamera : outside ? new Vector3(cameraX,cameraY,cameraZ) : entered ? new Vector3(1.5, .2128 + .139173 * distance, -.51 + .990268 * distance)  : ((resetRoom||returningToRoom) ? roomHome.clone() : roomPosition.current?.clone() || roomHome.clone()), duration:entrance ? 2.4 : tourActiveRef.current ? 2.1 : 1.45, elapsed:entrance && !reduced ? -.35 : noteMode==='wall' && !reduced ? -.65 : 0, done:false };
    invalidate();
  }, [focused, photo, workBoard, projectorState, upliance, noteMode, noteX, noteY, notePlacement, entered, outside, notebook, cameraX, cameraY, cameraZ, targetX, targetY, targetZ, fov, reduced, camera, size.width, size.height, roomHome, roomResetKey, invalidate]);
  useFrame((state, dt) => {
    const returning = zoomReturn.current;
    if (returning && !focused) {
      returning.elapsed += Math.min(dt,.05);
      const progress = Math.min(1,returning.elapsed/returning.duration);
      // A non-zero initial slope gives the requested 0.1x start; the quadratic
      // term continuously accelerates the camera through the three-second return.
      const ease = .1*progress+.9*progress*progress;
      camera.position.lerpVectors(returning.fromPosition,returning.toPosition,ease);
      orbit.current?.target.lerpVectors(returning.fromTarget,returning.toTarget,ease);
      camera.lookAt(orbit.current?.target || returning.toTarget);
      camera.updateMatrixWorld();
      if(progress<1)state.invalidate();
      else {
        zoomReturn.current=null;
        if(orbit.current){
          orbit.current.target.copy(returning.toTarget);
          orbit.current.enabled=!interactionBlocked;
          orbit.current.update();
          emitZoom.current();
        }
      }
      return;
    }
    const sightReturn=zoomSightReturn.current;
    if(sightReturn&&!focused){
      sightReturn.elapsed+=Math.min(dt,.05);
      const progress=Math.min(1,sightReturn.elapsed/sightReturn.duration);
      const ease=progress*progress*(3-2*progress);
      orbit.current?.target.lerpVectors(sightReturn.from,sightReturn.to,ease);
      camera.lookAt(orbit.current?.target||sightReturn.to);
      camera.updateMatrixWorld();
      if(progress<1)state.invalidate();
      else {
        zoomSightReturn.current=null;
        orbit.current?.target.copy(sightReturn.to);
        orbit.current?.update();
      }
      return;
    }
    const t = transition.current;
    if (pauseCamera || tourPaused) return;
    if (!t || t.done) {
      const tween = tourTween.current;
      if (tween && !tween.done) {
        tween.elapsed += Math.min(dt, .05);
        const progress = reduced ? 1 : Math.max(0, Math.min(1, tween.elapsed / tween.duration));
        const ease = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
        camera.position.lerpVectors(tween.fromPos, tween.toPos, ease);
        lookTarget.current.lerpVectors(tween.fromTarget, tween.toTarget, ease);
        if (orbit.current) orbit.current.target.copy(lookTarget.current);
        camera.lookAt(lookTarget.current);
        camera.fov = tween.fromFov + (tween.toFov - tween.fromFov) * ease;
        camera.updateProjectionMatrix();
        if (progress < 1) state.invalidate();
        else {
          tween.done = true;
          orbit.current?.update();
        }
        return;
      }
      // OrbitControls emits change only while damping is still moving the camera.
      if (orbit.current?.enabled) orbit.current.update();
      if (outside && t?.done) {
        const zoom = windowZoom.current;
        const look = windowLook.current;
        const tourRate = tourActive ? tourWindowRate.current : null;
        let dirty = false;
        if (zoom.progress !== zoom.target) {
          if (tourRate) {
            const factor = reduced ? 1 : (1 - Math.exp(-tourRate * Math.max(0, Math.min(dt, .05))));
            zoom.progress = Math.abs(zoom.target - zoom.progress) <= .0005 ? zoom.target : zoom.progress + (zoom.target - zoom.progress) * factor;
          } else {
            zoom.progress = stepWindowZoom(zoom.progress, zoom.target, dt, reduced);
          }
          const nextFov = windowZoomFov(windowBaseFov.current, zoom.progress);
          if (Math.abs(camera.fov - nextFov) > .001) {
            camera.fov = nextFov;
            camera.updateProjectionMatrix();
          }
          dirty = true;
        }
        if (look.center && !look.drag && (Math.abs(look.targetYaw - look.yaw) > .0002 || Math.abs(look.targetPitch - look.pitch) > .0002)) {
          const factor = reduced ? 1 : (1 - Math.exp(-(tourRate || 14) * Math.max(0, Math.min(dt, .05))));
          look.yaw += (look.targetYaw - look.yaw) * factor;
          look.pitch += (look.targetPitch - look.pitch) * factor;
          const rot = new Quaternion().setFromEuler(new Euler(look.pitch, look.yaw, 0, 'YXZ'));
          camera.quaternion.copy(look.center).multiply(rot);
          camera.getWorldDirection(lookTarget.current).multiplyScalar(12).add(camera.position);
          dirty = true;
        }
        if (dirty) state.invalidate();
      }
      return;
    }
    t.elapsed += Math.min(dt, .05);
    const progress = reduced ? 1 : Math.max(0, Math.min(1, t.elapsed / t.duration));
    const ease = progress < .5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
    camera.position.lerpVectors(t.from, t.to, ease);
    lookTarget.current.lerpVectors(t.lookFrom, t.lookTo, ease);
    camera.lookAt(lookTarget.current);
    camera.fov = t.fovFrom + (t.fovTo - t.fovFrom) * ease;
    camera.updateProjectionMatrix();
    if (progress < 1) state.invalidate();
    else {
      t.done = true;
      if(upliance)applianceCallback.current?.();
      if(outside) {
        windowLook.current.center=camera.quaternion.clone();
        windowLook.current.yaw=0;windowLook.current.pitch=0;
        windowLook.current.targetYaw=0;windowLook.current.targetPitch=0;
        outsideCallback.current?.();
      }
      if (!photo && !workBoard && !entered && !outside && !notebook && !upliance && !noteMode && orbit.current) {
        orbit.current.target.copy(lookTarget.current);
        orbit.current.enabled = !tourActive && !interactionBlocked;
        orbit.current.update();
        emitZoom.current();
      }
      if (entered && !outside) callback.current();
    }
  }, -1);
  return null;
}
function MonitorBounceLight({ desktop, roomYear, optimised }) {
  const { invalidate } = useThree();
  useEffect(() => { invalidate(); }, [desktop, roomYear, optimised, invalidate]);
  return (
    <pointLight
      position={[1.4, -1.05, 1.5]}
      intensity={optimised ? 1.2 : desktop ? 2.85 : roomYear === '2021' ? .95 : 2.45}
      distance={12}
      decay={2}
      color="#5e61b0"
    />
  );
}
export default function MonitorScene({ roomYear=DEFAULT_ROOM_YEAR, optimised = false, onRestartReady, onRoomLoadProgress, paperInventory, onPickUpPaper, basketScore, celebrating, onBasket, photo, onPhotoOpen, workBoard, workBoardTile, workBoardOpenDetail=null, onWorkBoardOpen, onWorkBoardTileSelect, onOpenUplianceFromWorkBoard, projectorState, onProjectorChange, onPlaybackChange, onCeilingPowerChange, onNotebookTear, onPaperMotionChange, aimingPaper, heldPaper, paperControls, onPaperThrown, tornPages, keyboardTarget, registerRoomAction, upliance, upliancePage, uplianceArrived, uplianceControlsRef, onUplianceArrive, onUplianceSelect, propPlacement, glassesPlacement, stickyNotePlacement, lensSettings, entered, reduced, onEnter, onArrive, lampOn, onLampToggle, onWindowSelect, windowZoomControls, outside, cityReady=false, onCityReady, onOutsideArrivedChange, onSceneScreensReady, tourCameraRef, tourActive=false, tourPaused=false, tourCatWakeToken=0, tourHoldCatOnUpliance=false, tourHoldCatBeforeMonitor=false, tourUplianceHovered=false, onCatStateChange, desktopRef, desktop, notebook, notebookPage, onNotebookOpen, onHover, notebookOpen, onNotebookPageChange, onNotebookExit, citySettings, bridgeSettings, wearingGlasses, glassesLens, glassesLeaving, onWearGlasses, stickyNotes, noteEditorRef, roomResetKey }) {
  const { sceneReady } = useAfterHoursTransition();
  const effectiveYear = tourActive ? '2026' : roomYear;
  const initialRevealTriggered = useRef(false);
  const onInitialCanvasFrame = useCallback(() => {
    if (initialRevealTriggered.current) return;
    initialRevealTriggered.current = true;
    sceneReady();
  }, [sceneReady]);
  const paperOrbit = useRef(null);
  const [lightDragging,setLightDragging]=useState(false);
  const [fireflyLightHit,setFireflyLightHit]=useState(0);
  const trainTelemetryRef = useRef(null);
  const [projectorDragging,setProjectorDragging]=useState(false);
  const [monitorReady,setMonitorReady]=useState(false);
  const [uplianceReady,setUplianceReady]=useState(false);
  const [outsideArrived,setOutsideArrived]=useState(false);
  const [loadedModels, setLoadedModels] = useState({});
  const [mountWave, setMountWave] = useState(reduced ? 3 : 0);
  const [cityLoadAllowed, setCityLoadAllowed] = useState(false);
  useEffect(()=>{if(!outside){setOutsideArrived(false);onOutsideArrivedChange?.(false);}},[outside,onOutsideArrivedChange]);
  const markModelLoaded = useCallback(id => {
    setLoadedModels(prev => (prev[id] ? prev : { ...prev, [id]: true }));
  }, []);
  const markMonitorReady=useCallback(()=>{setMonitorReady(true);markModelLoaded('monitor');},[markModelLoaded]);
  const markUplianceReady=useCallback(()=>{setUplianceReady(true);markModelLoaded('upliance');},[markModelLoaded]);
  const markOutsideArrived=useCallback(()=>{setOutsideArrived(true);onOutsideArrivedChange?.(true);},[onOutsideArrivedChange]);
  const currentRoom=effectiveYear==='2026';
  const graduationRoom=effectiveYear==='2025';
  const atmosphere=ROOM_ATMOSPHERE[effectiveYear]||ROOM_ATMOSPHERE['2026'];
  const showObject=useCallback(id=>roomHasObject(effectiveYear,id),[effectiveYear]);
  const exteriorSettled=outside&&outsideArrived;

  const expectedModels = useMemo(() => {
    const ids = ['monitor', 'keyboard', 'desk-lamp', 'chair'];
    if (currentRoom) ids.push('desk-cat', 'paper-pile', 'basketball-hoop', 'stool', 'pascal', 'upliance');
    if (showObject('photo')) ids.push('photo');
    if (showObject('radio')) ids.push('radio');
    if (effectiveYear !== '2021') ids.push('plant');
    if (showObject('ceiling-light')) ids.push('ceiling-light');
    return ids;
  }, [currentRoom, effectiveYear, showObject]);

  const loadedModelCount = useMemo(
    () => expectedModels.filter(id => loadedModels[id]).length,
    [expectedModels, loadedModels],
  );
  const allModelsReady = loadedModelCount === expectedModels.length;

  useEffect(() => {
    onRoomLoadProgress?.({ loaded: loadedModelCount, total: expectedModels.length, ready: allModelsReady });
  }, [loadedModelCount, expectedModels.length, allModelsReady, onRoomLoadProgress]);

  useEffect(() => {
    if (reduced) {
      setMountWave(3);
      return undefined;
    }
    if (mountWave >= 3) return undefined;
    const waveGates = [
      ['monitor', 'keyboard', 'desk-lamp', 'chair'],
      ['desk-cat', 'paper-pile', 'photo'],
      ['radio', 'plant', 'pascal', 'basketball-hoop'],
    ];
    const activeGate = (waveGates[mountWave] || []).filter(id => expectedModels.includes(id));
    if (!activeGate.every(id => loadedModels[id])) return undefined;
    const timer = window.setTimeout(() => {
      setMountWave(w => Math.min(3, w + 1));
    }, 55);
    return () => window.clearTimeout(timer);
  }, [reduced, mountWave, loadedModels, expectedModels]);

  const screensReady = monitorReady && (!currentRoom || uplianceReady) && allModelsReady;
  useEffect(() => {
    if (!screensReady) return undefined;
    onSceneScreensReady?.(true);
    if (!tourActive) preloadAboutJourney();
    // Yield after room completion and wait for idle before streaming exterior city assets.
    let idleId = 0;
    const timer = window.setTimeout(() => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        idleId = window.requestIdleCallback(() => setCityLoadAllowed(true), { timeout: 400 });
      } else {
        setCityLoadAllowed(true);
      }
    }, 180);
    return () => {
      window.clearTimeout(timer);
      if (idleId && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
    };
  }, [screensReady, onSceneScreensReady, tourActive]);

  const roomFocused=!!(photo||workBoard||entered||desktop||outside||notebook||upliance||stickyNotes.editor||stickyNotes.placing);
  useEffect(() => {
    if (cityLoadAllowed) {
      preloadCityBundle();
      useLoader.preload(CityGLTFLoader, TRAIN_MODEL_URL);
    }
  }, [cityLoadAllowed]);
  const [roomAssetsReady,setRoomAssetsReady]=useState(false);
  const [roomVisualsReady,setRoomVisualsReady]=useState(false);
  const [notebookImagesReady,setNotebookImagesReady]=useState(false);
  const markRoomAssetsReady=useCallback(()=>setRoomAssetsReady(true),[]);
  const markRoomVisualsReady=useCallback(()=>setRoomVisualsReady(true),[]);
  const markRoomVisualsFailed=useCallback(()=>{setRoomVisualsReady(true);setRoomAssetsReady(true);},[]);
  const markNotebookImagesReady=useCallback(()=>setNotebookImagesReady(true),[]);
  const markFireflyLightHit=useCallback(()=>setFireflyLightHit(value=>value+1),[]);
  const stoolPos = propPlacement?.stool || { x: 6.53, y: -4.8, z: 0.13, scale: 1.12 };
  const pascalPos = propPlacement?.pascal || { x: -4.02, y: -1.53, z: -1.11, rotation: -31 };
  const upliancePos = propPlacement?.upliance || { x: 6.61, y: -1.36, z: -0.17 };
  return <Canvas events={roomEvents} onPointerMissed={()=>{if(notebook)onNotebookExit();}} shadows={!optimised} camera={{ position:[6, 3.5, 14.8], fov:42 }} dpr={optimised ? 1 : notebook || upliance || workBoard ? [1, 1.5] : 1} frameloop="demand" gl={{alpha:false, antialias:false, powerPreference:'high-performance', toneMapping:ACESFilmicToneMapping, toneMappingExposure:.85}} onCreated={({ gl }) => { if (process.env.NODE_ENV === 'production') gl.debug.checkShaderErrors = false; }}>
    <FpsMeter/>
    <AdaptivePerformanceDpr enabled={optimised}/>
    <DynamicMotionDpr enabled={!optimised && !(wearingGlasses && glassesLens && glassesLens !== 'blur')} optimised={optimised} highDetail={notebook || upliance || workBoard}/>
    <FirstRoomFrame onReady={onInitialCanvasFrame}/>
    {screensReady && (!currentRoom||roomVisualsReady) && notebookImagesReady && <FirstRoomFrame onReady={onRestartReady}/>}
    {cityLoadAllowed && currentRoom && <PreloadAssets onVisualReady={markRoomVisualsReady} onVisualError={markRoomVisualsFailed} onReady={markRoomAssetsReady} onError={markRoomAssetsReady}/>}
    {!optimised && <StationaryShadows/>}
    <color attach="background" args={[atmosphere.background]} />
    <group onClick={event=>{if(notebook && event.delta<=5){event.stopPropagation();onNotebookExit();}}}>
    {screensReady && <NightEffects optimised={optimised} exposure={outside ? citySettings.exposure : atmosphere.exposure} glow={outside ? citySettings.glow : .55} pixelLens={wearingGlasses && glassesLens === 'pixel'} crayonLens={wearingGlasses && glassesLens === 'crayon'} sketchLens={wearingGlasses && glassesLens === 'sketch'} glassesLeaving={glassesLeaving} lensSettings={lensSettings} />}
    <CityExterior ready={cityLoadAllowed} onReady={onCityReady} settings={citySettings} bridgeSettings={bridgeSettings} year={effectiveYear} outside={exteriorSettled} rain={graduationRoom&&exteriorSettled} reduced={reduced} optimised={optimised} trainTelemetryRef={trainTelemetryRef}/>
    <AmbientSoundscape ready={cityReady} enabled={!reduced} outside={outside} citySettings={citySettings} trainTelemetryRef={trainTelemetryRef}/>
    <hemisphereLight args={[atmosphere.sky,atmosphere.ground,outside?citySettings.ambient:atmosphere.ambient]} />
    <directionalLight userData={{cacheStationaryShadow:true}} position={[3,5,4]} intensity={atmosphere.directional} color={atmosphere.directionalColor} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-7.6} shadow-camera-right={7.6} shadow-camera-top={7.6} shadow-camera-bottom={-5.2} shadow-bias={-.0004} shadow-normalBias={.03} />
    <pointLight position={[-3.3,2,-2.5]} intensity={atmosphere.windowLight} distance={12} decay={2} color={atmosphere.windowColor} />
    <MonitorBounceLight desktop={desktop} roomYear={effectiveYear} optimised={optimised} />
    <ModelSlot id="monitor" mounted={true} position={[1.5, -0.05, 0]} size={[4.2, 2.9, 1.4]} reduced={reduced} onReady={markMonitorReady}>
      <InteractiveObject focused={keyboardTarget==='monitor'} label="Monitor · explore my work" onHover={onHover} onFocus={notebook ? onNotebookExit : onEnter}><Monitor basketScore={basketScore} reduced={reduced} onReady={markMonitorReady} onEnter={notebook ? onNotebookExit : onEnter} desktopRef={desktopRef} desktop={desktop} /></InteractiveObject>
    </ModelSlot>
    <ModelSlot id="radio" active={showObject('radio')} mounted={mountWave >= 2} position={[-3.65, -1.06, 1.05]} rotation={[0, 0.12, 0]} size={[1.3, 0.86, 0.65]} reduced={reduced} onReady={markModelLoaded}>
      <Radio visible={showObject('radio')} deferAutoplay={tourActive || !screensReady} onPlaybackChange={onPlaybackChange} keyboardFocused={keyboardTarget==='radio'} registerRoomAction={registerRoomAction} onHover={onHover} musicVolume={1.7}/>
    </ModelSlot>
    {showObject('photo') && (mountWave >= 1 ? <PhotoFrame reduced={reduced} focused={photo} keyboardFocused={keyboardTarget==='photo'} onSelect={onPhotoOpen} onHover={onHover} onReady={() => markModelLoaded('photo')}/> : <ModelBoundaryBox position={[4.25, -0.92, -0.65]} size={[0.95, 1.1, 0.25]} reduced={reduced}/>)}
    <Camera paperOrbit={paperOrbit} photo={photo} workBoard={workBoard} projectorState={projectorState} pauseCamera={aimingPaper} tourCameraRef={tourCameraRef} tourActive={tourActive} tourPaused={tourPaused} {...{upliance,onUplianceArrive,entered,outside,windowZoomControls,notebook,citySettings,reduced,onArrive,roomResetKey}} onOutsideArrive={markOutsideArrived} noteMode={stickyNotes.editor ? (stickyNotes.editor.id?'read':'write') : stickyNotes.placing?'wall':null} noteX={stickyNotes.editor?.x} noteY={stickyNotes.editor?.y} notePlacement={stickyNotePlacement} interactionBlocked={tourActive || aimingPaper || lightDragging || projectorDragging || stickyNotes.dragging || !!stickyNotes.editor || !!stickyNotes.placing}/>
    {mountWave >= 1 && currentRoom && <Suspense fallback={null}><PaperBalls reduced={reduced} orbitControls={paperOrbit} onScore={onBasket} onMotionChange={onPaperMotionChange} aiming={aimingPaper} heldPaper={heldPaper} controls={paperControls} onThrown={onPaperThrown} canThrow={!photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing}/></Suspense>}
    <ModelSlot id="basketball-hoop" active={currentRoom} mounted={mountWave >= 2} position={[-7.85, 2.55, -2.02]} rotation={[0, -92 * Math.PI / 180, 0]} size={[2.25, 1.85, 0.9]} reduced={reduced} onReady={markModelLoaded}>
      <BasketballHoop/>
    </ModelSlot>
    <ModelSlot id="paper-pile" active={showObject('paper-pile')} mounted={mountWave >= 1} position={[-1.15, -1.26, -0.62]} size={[1.4, 0.55, 0.95]} reduced={reduced} onReady={markModelLoaded}>
      <PaperPile inventory={paperInventory} aiming={aimingPaper} onPickUp={onPickUpPaper} keyboardFocused={keyboardTarget==='paper-pile'} registerRoomAction={registerRoomAction} onHover={onHover} interactive={!aimingPaper&&!photo&&!entered&&!outside&&!notebook&&!upliance&&!stickyNotes.editor&&!stickyNotes.placing}/>
    </ModelSlot>
    {graduationRoom && <StickyNotes api={stickyNotes} onHover={onHover} reduced={reduced} placement={stickyNotePlacement}/>}
    {graduationRoom && stickyNotes.editor && <NoteProjection editor={stickyNotes.editor} elementRef={noteEditorRef} placement={stickyNotePlacement}/>}
    <ModelSlot id="chair" mounted={true} position={[1.5, -2.7, 3.65]} size={[2.6, 4.2, 2.6]} reduced={reduced} onReady={markModelLoaded}>
      <Chair/>
    </ModelSlot>
    <ModelSlot id="plant" active={effectiveYear !== '2021'} mounted={mountWave >= 2} position={[-6.65, -2.7, 0.2]} size={[2.4, 4.2, 2.4]} reduced={reduced} onReady={markModelLoaded}>
      <Plant/>
    </ModelSlot>
    {screensReady && currentRoom && <Fireflies optimised={optimised} paused={roomFocused} reduced={reduced} onLightHit={markFireflyLightHit}/>}
    {screensReady && currentRoom && <DustMotes visible={effectiveYear!=='2021'} paused={roomFocused} reduced={reduced} optimised={optimised}/>}
    <ModelSlot id="stool" active={currentRoom} mounted={mountWave >= 3} position={[stoolPos.x, stoolPos.y + 1.5, stoolPos.z]} size={[1.8, 3.0, 1.8]} reduced={reduced} onReady={markModelLoaded}>
      <Stool placement={propPlacement?.stool}/>
    </ModelSlot>
    <ModelSlot id="pascal" active={currentRoom} mounted={mountWave >= 2} position={[pascalPos.x, pascalPos.y + 0.55, pascalPos.z]} rotation={[0, pascalPos.rotation * Math.PI / 180, 0]} size={[1.2, 1.1, 1.2]} reduced={reduced} onReady={markModelLoaded}>
      <Pascal placement={propPlacement?.pascal}/>
    </ModelSlot>
    {currentRoom && (mountWave >= 1 ? <DeskCat interactive={!aimingPaper && !photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing} outside={outside} optimised={optimised} reduced={reduced} onHover={onHover} tourPaused={tourPaused} tourWakeToken={tourCatWakeToken} holdOnUpliance={tourHoldCatOnUpliance} holdBeforeMonitor={tourHoldCatBeforeMonitor} onStateChange={onCatStateChange} onReady={() => markModelLoaded('desk-cat')}/> : <ModelBoundaryBox position={[3.15, -0.96, 1.18]} size={[1.05, 1.05, 0.25]} reduced={reduced}/>)}
    <ModelSlot id="upliance" active={currentRoom} mounted={mountWave >= 3} position={[upliancePos.x, upliancePos.y + 0.75, upliancePos.z]} size={[1.45, 1.5, 1.45]} reduced={reduced} onReady={markUplianceReady}>
      <Upliance celebrating={celebrating} preloadArtwork={uplianceReady && cityLoadAllowed} onReady={markUplianceReady} keyboardFocused={keyboardTarget==='upliance'} tourHovered={tourUplianceHovered} registerRoomAction={registerRoomAction} controlsRef={uplianceControlsRef} focused={!!upliance} zoomComplete={uplianceArrived} workPage={upliancePage} onSelect={onUplianceSelect} placement={propPlacement?.upliance} reduced={reduced} interactive={!photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing} onHover={onHover}/>
    </ModelSlot>
    {showObject('ceiling-light') && (mountWave >= 3 ? <CeilingLight optimised={optimised} fireflyHit={fireflyLightHit} onPowerChange={onCeilingPowerChange} basketScore={basketScore} reduced={reduced} onDragging={setLightDragging} interactive={!photo&&!entered&&!outside&&!notebook&&!upliance&&!stickyNotes.editor&&!stickyNotes.placing} keyboardFocused={keyboardTarget==='ceiling-light'} registerRoomAction={registerRoomAction} onHover={onHover} onReady={() => markModelLoaded('ceiling-light')}/> : <ModelBoundaryBox position={[6.8, 7.6, -0.45]} size={[2.2, 2.0, 2.2]} reduced={reduced}/>)}
    <CozyRoom roomYear={effectiveYear} cityReady={cityReady} outside={outside} keyboardTarget={keyboardTarget} registerRoomAction={registerRoomAction} reduced={reduced} optimised={optimised} wearingGlasses={wearingGlasses} glassesPlacement={glassesPlacement} glassesLens={glassesLens} onWearGlasses={onWearGlasses} onWindowSelect={notebook ? onNotebookExit : onWindowSelect} onHover={onHover} />
    {showObject('work-board') && <WorkBuildBoard focused={workBoard} selectedTile={workBoardTile} openDetailTile={workBoardOpenDetail} keyboardFocused={keyboardTarget==='work-board'} registerRoomAction={registerRoomAction} onSelect={onWorkBoardOpen} onTileSelect={onWorkBoardTileSelect} onOpenUpliance={onOpenUplianceFromWorkBoard} onHover={onHover} onDragging={setProjectorDragging} projectorState={projectorState} onProjectorChange={onProjectorChange}/>}
    {screensReady && <InteractiveObject moving focused={keyboardTarget==='notebook'} label="Notebook · ideas & sketches" onHover={onHover} onFocus={onNotebookOpen}><Notebook roomYear={effectiveYear} deferDoodles={tourActive} onImagesReady={markNotebookImagesReady} onTear={onNotebookTear} canTear={true} tornPages={tornPages} focused={notebook} open={notebookOpen} onPageChange={onNotebookPageChange} page={notebookPage} reduced={reduced} onOpen={onNotebookOpen} /></InteractiveObject>}
    <ModelSlot id="keyboard" mounted={true} position={[1.5, -1.37, 1.12]} size={[2.45, 0.24, 0.95]} reduced={reduced} onReady={markModelLoaded}>
      <Keyboard/>
    </ModelSlot>
    <InteractiveObject focused={keyboardTarget==='desk-lamp'} label={lampOn ? "Lamp · turn off" : "Lamp · turn on"} onHover={onHover}><DeskLamp basketScore={basketScore} reduced={reduced} on={lampOn} registerRoomAction={registerRoomAction} onToggle={notebook ? onNotebookExit : onLampToggle} onReady={() => markModelLoaded('desk-lamp')} /></InteractiveObject>
    <pointLight position={[1.5,.15,.1]} color="#9cc8df" intensity={3} distance={5} />
    </group>
  </Canvas>;
}
