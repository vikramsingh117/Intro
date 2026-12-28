// Composes the interactive Three.js room and coordinates its camera, objects, and readiness stages.
// It connects physical objects with ProductWorkbench state and exposes OrbitControls zoom through roomZoomBridge.
import { preloadAboutJourney } from './loadAboutJourney';
import { useAfterHoursTransition } from '../AfterHoursTransition';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, events as createPointerEvents, useLoader, useThree } from '@react-three/fiber';
import { AdaptivePerformanceDpr, DynamicMotionDpr, FirstRoomFrame, FpsMeter } from './PerformanceDpr';
import MonitorProjection from './MonitorProjection';
import RoomCameraRig from './RoomCameraRig';
import CityExterior from './CityExterior';
import NightEffects from './NightEffects';
import { CityGLTFLoader, preloadCityBundle, TRAIN_MODEL_URL } from './cityLoader';
import PhotoFrame from './PhotoFrame';
import Notebook from './Notebook';
import PaperBalls from './PaperBalls';
import PaperPile from './PaperPile.js';
import BasketballHoop from './BasketballHoop';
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
import WorkBuildBoard from './WorkBuildBoard';
import { DEFAULT_ROOM_YEAR, roomHasObject } from './roomYears.mjs';
import { ACESFilmicToneMapping } from 'three';

const ROOM_ATMOSPHERE={
  '2021':{background:'#8faea8',sky:'#dce9dc',ground:'#76644e',ambient:.84,directional:1.2,directionalColor:'#fff0cd',windowLight:2.8,windowColor:'#d8eff0',exposure:1},
  '2025':{background:'#354e54',sky:'#aabfc0',ground:'#4c5048',ambient:.6,directional:.78,directionalColor:'#c5d6d8',windowLight:3.5,windowColor:'#9ec7cf',exposure:.88},
  '2026':{background:'#091321',sky:'#c8d4d0',ground:'#494237',ambient:.54,directional:.92,directionalColor:'#c7d5df',windowLight:4.2,windowColor:'#8abbd9',exposure:.85},
};

function roomEvents(store) {
  const events = createPointerEvents(store);
  return { ...events, compute(event, state, previous) {
    state.raycaster.roomHoverOnly = isRoomHover(event, state.internal.capturedMap.size > 0);
    events.compute(event, state, previous);
  } };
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
export default function MonitorScene({
  roomYear = DEFAULT_ROOM_YEAR,
  optimised = false,
  onRestartReady,
  onRoomLoadProgress,
  paperInventory,
  onPickUpPaper,
  basketScore,
  celebrating,
  onBasket,
  photo,
  onPhotoOpen,
  workBoard,
  workBoardTile,
  workBoardOpenDetail = null,
  onWorkBoardOpen,
  onWorkBoardTileSelect,
  onOpenUplianceFromWorkBoard,
  projectorState,
  onProjectorChange,
  onPlaybackChange,
  onCeilingPowerChange,
  onNotebookTear,
  onPaperMotionChange,
  aimingPaper,
  heldPaper,
  paperControls,
  onPaperThrown,
  tornPages,
  keyboardTarget,
  registerRoomAction,
  upliance,
  upliancePage,
  uplianceArrived,
  uplianceControlsRef,
  onUplianceArrive,
  onUplianceSelect,
  propPlacement,
  glassesPlacement,
  stickyNotePlacement,
  lensSettings,
  entered,
  reduced,
  onEnter,
  onArrive,
  lampOn,
  onLampToggle,
  onWindowSelect,
  windowZoomControls,
  outside,
  cityReady = false,
  onCityReady,
  onOutsideArrivedChange,
  onSceneScreensReady,
  tourCameraRef,
  tourActive = false,
  tourPaused = false,
  tourCatWakeToken = 0,
  tourHoldCatOnUpliance = false,
  tourHoldCatBeforeMonitor = false,
  tourUplianceHovered = false,
  onCatStateChange,
  desktopRef,
  desktop,
  notebook,
  notebookPage,
  onNotebookOpen,
  onHover,
  notebookOpen,
  onNotebookPageChange,
  onNotebookExit,
  citySettings,
  bridgeSettings,
  wearingGlasses,
  glassesLens,
  glassesLeaving,
  onWearGlasses,
  stickyNotes,
  noteEditorRef,
  roomResetKey,
}) {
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
  const [firstFramePainted, setFirstFramePainted] = useState(false);
  const [mountWave, setMountWave] = useState(reduced ? 3 : 0);
  const [cityLoadAllowed, setCityLoadAllowed] = useState(false);
  const handleFirstPaint = useCallback(() => setFirstFramePainted(true), []);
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
    if (!firstFramePainted || mountWave >= 3) return undefined;
    const waveGates = [
      ['monitor', 'keyboard', 'desk-lamp', 'chair'],
      ['desk-cat', 'paper-pile', 'photo'],
      ['radio', 'plant', 'pascal', 'basketball-hoop'],
    ];
    const activeGate = (waveGates[mountWave] || []).filter(id => expectedModels.includes(id));
    if (!activeGate.every(id => loadedModels[id])) return undefined;
    const timer = window.setTimeout(() => {
      setMountWave(w => Math.min(3, w + 1));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [reduced, firstFramePainted, mountWave, loadedModels, expectedModels]);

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
    <FirstRoomFrame onReady={onInitialCanvasFrame} onFirstPaint={handleFirstPaint}/>
    {screensReady && (!currentRoom||roomVisualsReady) && notebookImagesReady && <FirstRoomFrame onReady={onRestartReady}/>}
    {cityLoadAllowed && currentRoom && <PreloadAssets onVisualReady={markRoomVisualsReady} onVisualError={markRoomVisualsFailed} onReady={markRoomAssetsReady} onError={markRoomAssetsReady}/>}
    {!optimised && <StationaryShadows/>}
    <color attach="background" args={[atmosphere.background]} />
    <group onClick={event=>{if(notebook && event.delta<=5){event.stopPropagation();onNotebookExit();}}}>
    <NightEffects enabled={screensReady} optimised={optimised} exposure={outside ? citySettings.exposure : atmosphere.exposure} glow={outside ? citySettings.glow : .55} pixelLens={wearingGlasses && glassesLens === 'pixel'} crayonLens={wearingGlasses && glassesLens === 'crayon'} sketchLens={wearingGlasses && glassesLens === 'sketch'} glassesLeaving={glassesLeaving} lensSettings={lensSettings} />
    <CityExterior ready={cityLoadAllowed} onReady={onCityReady} settings={citySettings} bridgeSettings={bridgeSettings} year={effectiveYear} outside={exteriorSettled} rain={graduationRoom&&exteriorSettled} reduced={reduced} optimised={optimised} trainTelemetryRef={trainTelemetryRef}/>
    <AmbientSoundscape ready={cityReady} enabled={!reduced} outside={outside} citySettings={citySettings} trainTelemetryRef={trainTelemetryRef}/>
    <hemisphereLight args={[atmosphere.sky,atmosphere.ground,outside?citySettings.ambient:atmosphere.ambient]} />
    <directionalLight userData={{cacheStationaryShadow:true}} position={[3,5,4]} intensity={atmosphere.directional} color={atmosphere.directionalColor} castShadow shadow-mapSize={[1024,1024]} shadow-camera-left={-7.6} shadow-camera-right={7.6} shadow-camera-top={7.6} shadow-camera-bottom={-5.2} shadow-bias={-.0004} shadow-normalBias={.03} />
    <pointLight position={[-3.3,2,-2.5]} intensity={atmosphere.windowLight} distance={12} decay={2} color={atmosphere.windowColor} />
    <MonitorBounceLight desktop={desktop} roomYear={effectiveYear} optimised={optimised} />
    <ModelSlot id="monitor" mounted={true} position={[1.5, -0.05, 0]} size={[4.2, 2.9, 1.4]} reduced={reduced} onReady={markMonitorReady}>
      <InteractiveObject focused={keyboardTarget==='monitor'} label="Monitor · explore my work" onHover={onHover} onFocus={notebook ? onNotebookExit : onEnter}><MonitorProjection basketScore={basketScore} reduced={reduced} onReady={markMonitorReady} onEnter={notebook ? onNotebookExit : onEnter} desktopRef={desktopRef} desktop={desktop} /></InteractiveObject>
    </ModelSlot>
    <ModelSlot id="radio" active={showObject('radio')} mounted={mountWave >= 2} position={[-3.65, -1.06, 1.05]} rotation={[0, 0.12, 0]} size={[1.3, 0.86, 0.65]} reduced={reduced} onReady={markModelLoaded}>
      <Radio visible={showObject('radio')} deferAutoplay={tourActive || !screensReady} onPlaybackChange={onPlaybackChange} keyboardFocused={keyboardTarget==='radio'} registerRoomAction={registerRoomAction} onHover={onHover} musicVolume={1.7}/>
    </ModelSlot>
    {showObject('photo') && (mountWave >= 1 ? <PhotoFrame reduced={reduced} focused={photo} keyboardFocused={keyboardTarget==='photo'} onSelect={onPhotoOpen} onHover={onHover} onReady={() => markModelLoaded('photo')}/> : <ModelBoundaryBox position={[4.25, -0.92, -0.65]} size={[0.95, 1.1, 0.25]} reduced={reduced}/>)}
    <RoomCameraRig
      paperOrbit={paperOrbit}
      photo={photo}
      workBoard={workBoard}
      projectorState={projectorState}
      pauseCamera={aimingPaper}
      tourCameraRef={tourCameraRef}
      tourActive={tourActive}
      tourPaused={tourPaused}
      upliance={upliance}
      onUplianceArrive={onUplianceArrive}
      entered={entered}
      outside={outside}
      windowZoomControls={windowZoomControls}
      notebook={notebook}
      citySettings={citySettings}
      reduced={reduced}
      onArrive={onArrive}
      roomResetKey={roomResetKey}
      onOutsideArrive={markOutsideArrived}
      noteMode={stickyNotes.editor ? (stickyNotes.editor.id ? 'read' : 'write') : stickyNotes.placing ? 'wall' : null}
      noteX={stickyNotes.editor?.x}
      noteY={stickyNotes.editor?.y}
      notePlacement={stickyNotePlacement}
      interactionBlocked={tourActive || aimingPaper || lightDragging || projectorDragging || stickyNotes.dragging || !!stickyNotes.editor || !!stickyNotes.placing}
    />
    {mountWave >= 1 && currentRoom && (
      <Suspense fallback={null}>
        <PaperBalls
          reduced={reduced}
          orbitControls={paperOrbit}
          onScore={onBasket}
          onMotionChange={onPaperMotionChange}
          aiming={aimingPaper}
          heldPaper={heldPaper}
          controls={paperControls}
          onThrown={onPaperThrown}
          canThrow={!photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing}
        />
      </Suspense>
    )}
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
    {currentRoom && (mountWave >= 1 ? (
      <DeskCat
        interactive={!aimingPaper && !photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing}
        outside={outside}
        optimised={optimised}
        reduced={reduced}
        onHover={onHover}
        tourPaused={tourPaused}
        tourWakeToken={tourCatWakeToken}
        holdOnUpliance={tourHoldCatOnUpliance}
        holdBeforeMonitor={tourHoldCatBeforeMonitor}
        onStateChange={onCatStateChange}
        onReady={() => markModelLoaded('desk-cat')}
      />
    ) : (
      <ModelBoundaryBox position={[3.15, -0.96, 1.18]} size={[1.05, 1.05, 0.25]} reduced={reduced} />
    ))}
    <ModelSlot id="upliance" active={currentRoom} mounted={mountWave >= 3} position={[upliancePos.x, upliancePos.y + 0.75, upliancePos.z]} size={[1.45, 1.5, 1.45]} reduced={reduced} onReady={markUplianceReady}>
      <Upliance
        celebrating={celebrating}
        preloadArtwork={uplianceReady && cityLoadAllowed}
        onReady={markUplianceReady}
        keyboardFocused={keyboardTarget === 'upliance'}
        tourHovered={tourUplianceHovered}
        registerRoomAction={registerRoomAction}
        controlsRef={uplianceControlsRef}
        focused={!!upliance}
        zoomComplete={uplianceArrived}
        workPage={upliancePage}
        onSelect={onUplianceSelect}
        placement={propPlacement?.upliance}
        reduced={reduced}
        interactive={!photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing}
        onHover={onHover}
      />
    </ModelSlot>
    {showObject('ceiling-light') && (mountWave >= 3 ? (
      <CeilingLight
        optimised={optimised}
        fireflyHit={fireflyLightHit}
        onPowerChange={onCeilingPowerChange}
        basketScore={basketScore}
        reduced={reduced}
        onDragging={setLightDragging}
        interactive={!photo && !entered && !outside && !notebook && !upliance && !stickyNotes.editor && !stickyNotes.placing}
        keyboardFocused={keyboardTarget === 'ceiling-light'}
        registerRoomAction={registerRoomAction}
        onHover={onHover}
        onReady={() => markModelLoaded('ceiling-light')}
      />
    ) : (
      <ModelBoundaryBox position={[6.8, 7.6, -0.45]} size={[2.2, 2.0, 2.2]} reduced={reduced} />
    ))}
    <CozyRoom
      roomYear={effectiveYear}
      cityReady={cityReady}
      outside={outside}
      keyboardTarget={keyboardTarget}
      registerRoomAction={registerRoomAction}
      reduced={reduced}
      optimised={optimised}
      wearingGlasses={wearingGlasses}
      glassesPlacement={glassesPlacement}
      glassesLens={glassesLens}
      onWearGlasses={onWearGlasses}
      onWindowSelect={notebook ? onNotebookExit : onWindowSelect}
      onHover={onHover}
    />
    {showObject('work-board') && (
      <WorkBuildBoard
        focused={workBoard}
        selectedTile={workBoardTile}
        openDetailTile={workBoardOpenDetail}
        keyboardFocused={keyboardTarget === 'work-board'}
        registerRoomAction={registerRoomAction}
        onSelect={onWorkBoardOpen}
        onTileSelect={onWorkBoardTileSelect}
        onOpenUpliance={onOpenUplianceFromWorkBoard}
        onHover={onHover}
        onDragging={setProjectorDragging}
        projectorState={projectorState}
        onProjectorChange={onProjectorChange}
      />
    )}
    {screensReady && (
      <InteractiveObject moving focused={keyboardTarget === 'notebook'} label="Notebook · ideas & sketches" onHover={onHover} onFocus={onNotebookOpen}>
        <Notebook
          roomYear={effectiveYear}
          deferDoodles={tourActive}
          onImagesReady={markNotebookImagesReady}
          onTear={onNotebookTear}
          canTear={true}
          tornPages={tornPages}
          focused={notebook}
          open={notebookOpen}
          onPageChange={onNotebookPageChange}
          page={notebookPage}
          reduced={reduced}
          onOpen={onNotebookOpen}
        />
      </InteractiveObject>
    )}
    <ModelSlot id="keyboard" mounted={true} position={[1.5, -1.37, 1.12]} size={[2.45, 0.24, 0.95]} reduced={reduced} onReady={markModelLoaded}>
      <Keyboard/>
    </ModelSlot>
    <InteractiveObject focused={keyboardTarget==='desk-lamp'} label={lampOn ? "Lamp · turn off" : "Lamp · turn on"} onHover={onHover}><DeskLamp basketScore={basketScore} reduced={reduced} on={lampOn} registerRoomAction={registerRoomAction} onToggle={notebook ? onNotebookExit : onLampToggle} onReady={() => markModelLoaded('desk-lamp')} /></InteractiveObject>
    <pointLight position={[1.5,.15,.1]} color="#9cc8df" intensity={3} distance={5} />
    </group>
  </Canvas>;
}
