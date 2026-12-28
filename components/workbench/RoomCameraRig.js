// Manages the 3D room OrbitControls, object-targeted wheel zoom focus, exterior window look/zoom, focus transitions, and guided-tour camera API.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { Box3, Euler, Quaternion, Spherical, TOUCH, Vector3 } from 'three';
import { PHOTO_TARGET } from './PhotoFrame';
import { NOTEBOOK_TARGET } from './Notebook';
import { WORK_BOARD_TARGET } from './WorkBuildBoard';
import { monitorFocusDistance } from './MonitorProjection';
import { NOTE_EDITOR_Z, NOTE_WALL_Z, noteBoundsForWidth, notePlacementRect } from './notePlacement.mjs';
import {
  distanceForZoomProgress,
  roomZoomBridge,
  ROOM_FOCUS_PROGRESS,
  ROOM_FOCUS_ZOOM_DELTA,
  ROOM_MAX_DISTANCE,
  ROOM_MIN_DISTANCE,
  stepWindowZoom,
  WINDOW_DEFAULT_ZOOM,
  windowZoomFov,
  zoomMultiplier,
  zoomProgressForDistance,
} from './cameraZoom.mjs';

// Original desk-centred viewing target.
const ROOM_TARGET = [0, .2128, -.51];
// Keep both orbit extremes inside the room at the 24-unit zoom-out limit.
const ROOM_MIN_AZIMUTH = -22 * Math.PI / 180;
const ROOM_MAX_AZIMUTH = 1.2;
const MOBILE_WORK_BOARD_FRAME_OFFSET = 2.65;
const MOBILE_WORK_BOARD_LOOK_DOWN = 3;

export default function RoomCameraRig({
  paperOrbit, photo, workBoard, projectorState, pauseCamera, tourCameraRef,
  tourActive = false, tourPaused = false, upliance, onUplianceArrive, entered,
  outside, onOutsideArrive, windowZoomControls, notebook, citySettings,
  reduced, onArrive, interactionBlocked, noteMode, noteX, noteY, notePlacement,
  roomResetKey,
}) {
  const { camera, gl, scene, size, invalidate } = useThree();
  const { width: viewWidth, height: viewHeight } = size;
  const { cameraX, cameraY, cameraZ, targetX, targetY, targetZ, fov } = citySettings;
  const roomCameraZ = viewWidth <= 760 ? Math.max(18.5, 11.2 / (viewWidth / viewHeight)) : 14.8;
  const roomHome = useMemo(() => {
    const target = new Vector3(...ROOM_TARGET);
    const offset = new Vector3(6, 3.5, roomCameraZ).sub(target);
    // Keep the responsive starting view inside the chosen zoom-out limit.
    return target.add(offset.clampLength(0, 22));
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
  const windowLook = useRef({ center: null, yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0, drag: null });
  const windowZoom = useRef({ target: 0, progress: 0, exitReadyAt: 0 });
  const tourWindowRate = useRef(null);
  const windowBaseFov = useRef(fov);
  windowBaseFov.current = fov;
  const initialRoomCamera = useRef(false);

  useLayoutEffect(() => {
    if (initialRoomCamera.current) return;
    initialRoomCamera.current = true;
    const target = new Vector3(...ROOM_TARGET);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    camera.position.copy(reducedMotion ? roomHome : roomHome.clone().sub(target).setLength(24).add(target));
    camera.lookAt(...ROOM_TARGET);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, roomHome, invalidate]);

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
      roomPosition.current = camera.position.clone();
      controls.enabled = true;
      controls.update();
      invalidate();
      return true;
    };
    const setCenteredCursor = (active, progress = 0) => {
      const bounds = gl.domElement.getBoundingClientRect();
      window.dispatchEvent(new CustomEvent('room-zoom-cursor', { detail: { active, progress, x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 } }));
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
        fromPosition: camera.position.clone(),
        toPosition: start.position,
        fromTarget: controls.target.clone(),
        toTarget: defaultTarget.clone(),
        elapsed: 0,
        duration: 3,
      };
      invalidate();
    };
    const scheduleAimRestore = () => {
      window.clearTimeout(aimResetTimer);
      aimResetTimer = window.setTimeout(restoreUncommittedAim, 110);
    };
    const retargetZoom = inward => {
      if (!inward) {
        if (controls.target.distanceToSquared(defaultTarget) > .0001) {
          zoomSightReturn.current = { from: controls.target.clone(), to: defaultTarget.clone(), elapsed: 0, duration: 1.35 };
          invalidate();
        }
        return;
      }
      zoomSightReturn.current = null;
      let nextTarget = defaultTarget;
      if (inward) {
        const hovered = scene.getObjectByProperty('uuid', gl.domElement.dataset.cursorObject || '');
        if (typeof hovered?.userData?.roomZoomFocus === 'function') {
          if (zoomFocusTarget.current && zoomFocusTarget.current !== hovered) restoreUncommittedAim();
          if (!zoomAimStart.current) {
            const position = camera.position.clone(), target = controls.target.clone();
            zoomAimStart.current = { position, target, multiplier: zoomMultiplier(homeDistance, position.distanceTo(target)) };
            setCenteredCursor(true, 0);
          }
          zoomFocusTarget.current = hovered;
          scheduleAimRestore();
        }
        const object = zoomFocusTarget.current;
        if (typeof object?.userData?.roomZoomFocus !== 'function') return;
        object.updateWorldMatrix(true, true);
        focusBounds.setFromObject(object);
        if (focusBounds.isEmpty()) return;
        nextTarget = focusBounds.getCenter(focusCenter);
      }
      controls.target.lerp(nextTarget, .55);
      camera.lookAt(controls.target);
      camera.updateMatrixWorld();
    };
    const aimWheel = event => {
      interruptZoomReturn();
      if (!controls.enabled || !event.deltaY) return;
      retargetZoom(event.deltaY < 0);
    };
    const interruptPointer = () => { zoomSightReturn.current = null; interruptZoomReturn(); };
    const cancelAimWhenPointerLeaves = () => {
      const hoveredId = gl.domElement.dataset.cursorObject;
      if (zoomFocusTarget.current && zoomFocusTarget.current.uuid !== hoveredId) restoreUncommittedAim();
    };
    gl.domElement.addEventListener('wheel', aimWheel, { capture: true, passive: true });
    gl.domElement.addEventListener('pointerdown', interruptPointer, { capture: true, passive: true });
    gl.domElement.addEventListener('cursor-object-change', cancelAimWhenPointerLeaves);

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
      if (snapshot.progress < ROOM_FOCUS_PROGRESS) zoomFocusArmed.current = true;
      const aimedZoomDelta = zoomAimStart.current ? snapshot.multiplier - zoomAimStart.current.multiplier : 0;
      if (zoomFocusTarget.current && zoomAimStart.current) {
        setCenteredCursor(true, 1 - Math.exp(-Math.max(0, aimedZoomDelta) / .5));
      }
      const decisiveObjectZoom = !!zoomFocusTarget.current && aimedZoomDelta >= ROOM_FOCUS_ZOOM_DELTA;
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
          gl.domElement.dispatchEvent(new CustomEvent('cursor-object-change', { bubbles: true }));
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
    orbit.current = controls;
    paperOrbit.current = controls;
    emitZoom.current = notifyZoom;
    roomZoomBridge.setApi(zoomApi);
    return () => {
      window.clearTimeout(aimResetTimer);
      setCenteredCursor(false);
      gl.domElement.removeEventListener('wheel', aimWheel, { capture: true });
      gl.domElement.removeEventListener('pointerdown', interruptPointer, { capture: true });
      gl.domElement.removeEventListener('cursor-object-change', cancelAimWhenPointerLeaves);
      controls.removeEventListener('change', onChange);
      controls.dispose();
      emitZoom.current = () => {};
      roomZoomBridge.setApi(null);
      orbit.current = null;
      paperOrbit.current = null;
    };
  }, [camera, gl, scene, invalidate, paperOrbit, roomHome]);

  const focused = !!(photo || workBoard || entered || outside || notebook || upliance || noteMode);
  useEffect(() => {
    if (focused) {
      zoomAimStart.current = null;
      zoomFocusTarget.current = null;
      zoomReturn.current = null;
      zoomSightReturn.current = null;
      zoomFocusArmed.current = true;
      if (gl.domElement.dataset.cursorObject) {
        delete gl.domElement.dataset.cursorObject;
        gl.domElement.dispatchEvent(new CustomEvent('cursor-object-change', { bubbles: true }));
      }
      window.dispatchEvent(new CustomEvent('room-zoom-cursor', { detail: { active: false } }));
    }
    if (orbit.current) {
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
      orbitBy({ deltaAzimuth = 0, deltaPolar = 0, distance, zoomMultiplier: zoomMul, duration = 2.2, target = ROOM_TARGET }) {
        const targetVec = new Vector3(...target);
        offset.copy(camera.position).sub(targetVec);
        spherical.setFromVector3(offset);
        spherical.theta = Math.max(ROOM_MIN_AZIMUTH, Math.min(ROOM_MAX_AZIMUTH, spherical.theta + deltaAzimuth));
        spherical.phi = Math.max(0.75, Math.min(1.55, spherical.phi + deltaPolar));
        const resolvedDistance = Number.isFinite(zoomMul) && zoomMul > 0
          ? homeDistance / zoomMul
          : distance;
        if (Number.isFinite(resolvedDistance)) {
          spherical.radius = Math.max(ROOM_MIN_DISTANCE, Math.min(ROOM_MAX_DISTANCE, resolvedDistance));
        }
        offset.setFromSpherical(spherical).add(targetVec);
        glideCamera({ position: offset.toArray(), target, duration, fov: 42 });
      },
      resetToHome({ zoomMultiplier: zoomMul = 1.0, azimuth, duration = 1.6, target = ROOM_TARGET } = {}) {
        const targetVec = new Vector3(...target);
        offset.copy(roomHome).sub(targetVec);
        spherical.setFromVector3(offset);
        if (Number.isFinite(azimuth)) {
          spherical.theta = Math.max(ROOM_MIN_AZIMUTH, Math.min(ROOM_MAX_AZIMUTH, azimuth));
        }
        if (Number.isFinite(zoomMul) && zoomMul > 0) {
          spherical.radius = Math.max(ROOM_MIN_DISTANCE, Math.min(ROOM_MAX_DISTANCE, homeDistance / zoomMul));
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
    const element = gl.domElement, look = windowLook.current, zoom = windowZoom.current;
    look.center = null; look.drag = null; look.yaw = 0; look.pitch = 0; look.targetYaw = 0; look.targetPitch = 0;
    zoom.target = outside ? WINDOW_DEFAULT_ZOOM : 0; zoom.progress = outside ? WINDOW_DEFAULT_ZOOM : 0; zoom.exitReadyAt = 0;
    if (!outside) {
      if (windowZoomControls) windowZoomControls.current = null;
      return;
    }
    const rotation = new Quaternion(), angles = new Euler(0, 0, 0, 'YXZ');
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
    if (windowZoomControls) {
      windowZoomControls.current = {
        handleWheel(delta, wheelEvent) {
          if (!transition.current?.done) return delta < 0 ? 'zoom' : false;
          if (delta < 0) {
            const prevTarget = zoom.target;
            const step = Math.min(.35, Math.abs(delta) / 400);
            zoom.target = Math.min(1, zoom.target + step);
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
            zoom.exitReadyAt = performance.now() + 450;
            window.dispatchEvent(new CustomEvent('cursor-zoom', { detail: { delta } }));
            invalidate();
            return 'zoom';
          }
          if (zoom.target > WINDOW_DEFAULT_ZOOM) {
            const step = Math.min(.35, delta / 400);
            const prevSpan = zoom.target - WINDOW_DEFAULT_ZOOM;
            zoom.target = Math.max(WINDOW_DEFAULT_ZOOM, zoom.target - step);
            if (look.center && prevSpan > 0) {
              const ratio = (zoom.target - WINDOW_DEFAULT_ZOOM) / prevSpan;
              look.targetYaw *= ratio;
              look.targetPitch *= ratio;
            }
            zoom.exitReadyAt = performance.now() + 450;
            window.dispatchEvent(new CustomEvent('cursor-zoom', { detail: { delta } }));
            invalidate();
            return 'zoom';
          }
          if (zoom.progress > WINDOW_DEFAULT_ZOOM + .02 || performance.now() < zoom.exitReadyAt) return 'cooldown';
          return false;
        },
      };
    }
    const down = event => {
      if (look.drag || event.button !== 0 || !transition.current?.done || !look.center) return;
      look.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, yaw: look.yaw, pitch: look.pitch, touch: event.pointerType === 'touch' };
      element.setPointerCapture(event.pointerId);
    };
    const move = event => {
      if (!look.drag || look.drag.id !== event.pointerId) return;
      const sign = -1;
      const { minYaw, maxYaw, minPitch, maxPitch } = windowBounds();
      look.yaw = Math.max(minYaw, Math.min(maxYaw, look.drag.yaw + sign * (event.clientX - look.drag.x) * .002));
      look.pitch = Math.max(minPitch, Math.min(maxPitch, look.drag.pitch + sign * (event.clientY - look.drag.y) * .002));
      look.targetYaw = look.yaw;
      look.targetPitch = look.pitch;
      applyWindowLook();
      invalidate();
    };
    const up = event => {
      if (look.drag?.id !== event.pointerId) return;
      look.drag = null;
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    };
    element.addEventListener('pointerdown', down);
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerup', up);
    element.addEventListener('pointercancel', up);
    return () => {
      if (look.drag && element.hasPointerCapture(look.drag.id)) element.releasePointerCapture(look.drag.id);
      look.drag = null;
      zoom.target = 0; zoom.progress = 0; zoom.exitReadyAt = 0;
      if (windowZoomControls) windowZoomControls.current = null;
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', up);
    };
  }, [outside, camera, gl, invalidate, windowZoomControls]);

  const callback = useRef(onArrive);
  callback.current = onArrive;
  const applianceCallback = useRef(onUplianceArrive);
  applianceCallback.current = onUplianceArrive;
  const outsideCallback = useRef(onOutsideArrive);
  outsideCallback.current = onOutsideArrive;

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
    const distance = monitorFocusDistance({ width: viewWidth, height: viewHeight });
    const notebookDistance = Math.max(.82, 1.15 / (viewWidth / viewHeight)) / Math.tan(21 * Math.PI / 180) * 1.2;
    const notebookCamera = new Vector3(...NOTEBOOK_TARGET).add(new Vector3(0, .96, .28).multiplyScalar(notebookDistance));
    const noteDistance = Math.max(.36, .36 / (viewWidth / viewHeight)) / Math.tan(21 * Math.PI / 180) * 1.25;
    const noteArea = notePlacementRect(noteBoundsForWidth(viewWidth));
    const noteTarget = noteMode === 'wall' ? new Vector3(noteArea.x, noteArea.y, NOTE_WALL_Z) : noteMode === 'read' ? new Vector3(noteX, noteY, NOTE_EDITOR_Z) : new Vector3(notePlacement.x, notePlacement.y + .053, notePlacement.z);
    const noteCamera = noteMode === 'wall'
      ? noteTarget.clone().add(new Vector3(0, 0, Math.max(2.5, (noteArea.width / 2 + .415) / (viewWidth / viewHeight)) / Math.tan(21 * Math.PI / 180)))
      : noteTarget.clone().add(noteMode === 'read' ? new Vector3(0, 0, noteDistance) : new Vector3(0, .995, .1).multiplyScalar(noteDistance));
    const applianceTarget = upliance ? new Vector3(...upliance.target) : null;
    const applianceDistance = upliance ? Math.max(upliance.height / 2, upliance.width / 2 / (viewWidth / viewHeight)) / Math.tan(21 * Math.PI / 180) * 1.35 : 0;
    const applianceCamera = upliance ? applianceTarget.clone().add(new Vector3(...upliance.normal).multiplyScalar(applianceDistance)) : null;
    const photoTarget = new Vector3(...PHOTO_TARGET);
    const photoDistance = Math.max(.68, .68 / (viewWidth / viewHeight)) / Math.tan(21 * Math.PI / 180) * 1.3;
    const photoCamera = photoTarget.clone().add(new Vector3(0, 0, photoDistance));
    const projectorPull = projectorState?.pull || { x: 0, y: 0 };
    const workBoardTarget = new Vector3(
      WORK_BOARD_TARGET[0] + projectorPull.x * 2.4 * 1.18,
      WORK_BOARD_TARGET[1] + projectorPull.y * 1.35 * .82,
      WORK_BOARD_TARGET[2]
    );
    const mobileWorkBoard = viewWidth <= 760;
    const workBoardFocusTarget = mobileWorkBoard ? workBoardTarget.clone().add(new Vector3(0, MOBILE_WORK_BOARD_FRAME_OFFSET, 0)) : workBoardTarget;
    const workBoardLookTarget = mobileWorkBoard ? workBoardFocusTarget.clone().add(new Vector3(0, -MOBILE_WORK_BOARD_LOOK_DOWN, 0)) : workBoardFocusTarget;
    const workBoardDistance = Math.max(1.575, 2.6 / (viewWidth / viewHeight)) / Math.tan(21 * Math.PI / 180) * 1.24;
    const workBoardCamera = workBoardFocusTarget.clone().add(new Vector3(0, mobileWorkBoard ? -.55 : .05, workBoardDistance));
    windowZoom.current.target = outside ? WINDOW_DEFAULT_ZOOM : 0;
    windowZoom.current.progress = outside ? WINDOW_DEFAULT_ZOOM : 0;
    windowZoom.current.exitReadyAt = 0;
    tourWindowRate.current = null;
    tourTween.current = null;
    transition.current = {
      from: camera.position.clone(),
      fovFrom: camera.fov,
      fovTo: outside ? windowZoomFov(fov, WINDOW_DEFAULT_ZOOM) : 42,
      lookFrom: lookTarget.current.clone(),
      lookTo: photo ? photoTarget : workBoard ? workBoardLookTarget : upliance ? applianceTarget : noteMode ? noteTarget : notebook ? new Vector3(...NOTEBOOK_TARGET) : outside ? new Vector3(targetX, targetY, targetZ) : (entered ? new Vector3(1.5, .2128, -.51) : new Vector3(...ROOM_TARGET)),
      to: photo ? photoCamera : workBoard ? workBoardCamera : upliance ? applianceCamera : noteMode ? noteCamera : notebook ? notebookCamera : outside ? new Vector3(cameraX, cameraY, cameraZ) : entered ? new Vector3(1.5, .2128 + .139173 * distance, -.51 + .990268 * distance) : ((resetRoom || returningToRoom) ? roomHome.clone() : roomPosition.current?.clone() || roomHome.clone()),
      duration: entrance ? 2.4 : tourActiveRef.current ? 2.1 : 1.45,
      elapsed: entrance && !reduced ? -.35 : noteMode === 'wall' && !reduced ? -.65 : 0,
      done: false,
    };
    invalidate();
  }, [focused, photo, workBoard, projectorState, upliance, noteMode, noteX, noteY, notePlacement, entered, outside, notebook, cameraX, cameraY, cameraZ, targetX, targetY, targetZ, fov, reduced, camera, viewWidth, viewHeight, roomHome, roomResetKey, invalidate]);

  useFrame((state, dt) => {
    const returning = zoomReturn.current;
    if (returning && !focused) {
      returning.elapsed += Math.min(dt, .05);
      const progress = Math.min(1, returning.elapsed / returning.duration);
      const ease = .1 * progress + .9 * progress * progress;
      camera.position.lerpVectors(returning.fromPosition, returning.toPosition, ease);
      orbit.current?.target.lerpVectors(returning.fromTarget, returning.toTarget, ease);
      camera.lookAt(orbit.current?.target || returning.toTarget);
      camera.updateMatrixWorld();
      if (progress < 1) state.invalidate();
      else {
        zoomReturn.current = null;
        if (orbit.current) {
          orbit.current.target.copy(returning.toTarget);
          orbit.current.enabled = !interactionBlocked;
          orbit.current.update();
          emitZoom.current();
        }
      }
      return;
    }
    const sightReturn = zoomSightReturn.current;
    if (sightReturn && !focused) {
      sightReturn.elapsed += Math.min(dt, .05);
      const progress = Math.min(1, sightReturn.elapsed / sightReturn.duration);
      const ease = progress * progress * (3 - 2 * progress);
      orbit.current?.target.lerpVectors(sightReturn.from, sightReturn.to, ease);
      camera.lookAt(orbit.current?.target || sightReturn.to);
      camera.updateMatrixWorld();
      if (progress < 1) state.invalidate();
      else {
        zoomSightReturn.current = null;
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
      if (upliance) applianceCallback.current?.();
      if (outside) {
        windowLook.current.center = camera.quaternion.clone();
        windowLook.current.yaw = 0; windowLook.current.pitch = 0;
        windowLook.current.targetYaw = 0; windowLook.current.targetPitch = 0;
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
