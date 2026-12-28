// Owns the After Hours experience state and coordinates its HTML overlays with the 3D scene.
// It connects WorkbenchScene, DesktopWorkspace, focused objects, room actions, persistence, and the desktop zoom overlay.
import useTrackedState from './useTrackedState';
import { trackInteraction } from '../../lib/visitor-analytics';
import { useGuidedTour } from '../GuidedTourContext';
import GuidedTourOverlay from './GuidedTourOverlay';
import { UPLIANCE_WORK } from './uplianceWork';
import Link from 'next/link';
import useFocusHistory from './useFocusHistory';
import dynamic from 'next/dynamic';
import { preloadAboutJourney } from './loadAboutJourney';
import { Component, useCallback, useEffect, useRef, useState } from 'react';
import useStickyNotes from './useStickyNotes';
import StickyNotesUI from './StickyNotesUI';
import { DEFAULT_LENS_SETTINGS } from './lensSettings';
import { DEFAULT_PROP_PLACEMENT } from './propPlacement';
import DesktopWorkspace from './DesktopWorkspace';
import ShadowCursor from './ShadowCursor';
import { CELEBRATION_MS } from './basketball.mjs';
import { initialPaperInventory, consumePaper, refillPage, STARTING_PAPER_COUNT } from './paperInventoryState.mjs';
import RoomHoverLabel, { useRoomHoverStore } from './RoomHoverLabel';
import DesktopZoomControl from './DesktopZoomControl';
import { NOTEBOOK_PAGES, notebookPagesForYear } from './notebookPages';
import { nextNotebookPage } from './notebookPaper.mjs';
import { CITY_SETTINGS_BY_YEAR, DEFAULT_CITY_SETTINGS } from './citySettings';
import { DEFAULT_BRIDGE_SETTINGS } from './DistantBridge';
import { DEFAULT_ROOM_YEAR, roomYearFor } from './roomYears.mjs';
import styles from '../../styles/Workbench.module.css';
import transitionStyles from '../../styles/RoomYearTransition.module.css';
const Scene = dynamic(() => import('./WorkbenchScene'), { ssr:false });
const GlassesOverlay = dynamic(() => import('./GlassesOverlay'), { ssr:false });
const PaperFlick = dynamic(() => import('./PaperFlick'), { ssr:false });
class Boundary extends Component {
  state = { failed:false };
  static getDerivedStateFromError() { return {failed:true}; }
  render() { return this.state.failed ? <div className={styles.fallback}>Your workspace is ready.<br /><button onClick={this.props.onEnter}>Open workspace</button></div> : this.props.children; }
}
const ROOM_OBJECTS = [
  {id:'monitor',label:'Monitor · explore my work'},
  {id:'photo',label:'Photo frame · take a closer look'},
  {id:'window',label:'Window · city after dark'},
  {id:'notebook',label:'Notebook · ideas & sketches'},
  {id:'paper-pile',label:'Paper balls · pick up to throw'},
  {id:'upliance',label:'Upliance · explore my work'},
  {id:'desk-lamp',label:'Desk lamp · toggle light'},
  {id:'radio',label:'Radio · toggle music'},
  {id:'work-board',label:'Work / Build projector · inspect'},
  {id:'ceiling-light',label:'Ceiling light · toggle light'},
  {id:'drawer',label:'Top drawer · open or close'},
  {id:'glasses-blur',label:'Round glasses · wear blur lens'},
  {id:'glasses-pixel',label:'Pixel glasses · wear pixel lens'},
  {id:'glasses-crayon',label:'Pastel glasses · wear crayon lens'},
  {id:'glasses-sketch',label:'Monochrome glasses · wear sketch lens'},
];
const GLASSES_NUMBERS={blur:1,pixel:2,crayon:3,sketch:4};
const WINDOW_LABELS={
  '2021':'Window · daylight',
  '2025':'Window · rainy city',
  '2026':'Window · city after dark',
};
export default function ProductWorkbench() {
  const [roomYear,setRoomYear]=useState(DEFAULT_ROOM_YEAR);
  const [projectorState,setProjectorState]=useState({powered:true,pull:{x:0,y:0}});
  const [roomYearTransition,setRoomYearTransition]=useState('idle');
  const [roomYearTarget,setRoomYearTarget]=useState(DEFAULT_ROOM_YEAR);
  const roomYearTimers=useRef([]);
  const [optimised,setOptimised]=useState(false);
  const [optimiseRecommendPhase,setOptimiseRecommendPhase]=useState('idle');
  const [sceneRestartPhase,setSceneRestartPhase]=useState('idle');
  const [sceneRestartKey,setSceneRestartKey]=useState(0);
  const optimiseTimer=useRef(null);
  const optimiseWatchdog=useRef(null);
  const optimiseRecommendTimer=useRef(null);
  const optimiseRecommendFadeTimer=useRef(null);
  const optimiseTarget=useRef(false);
  const sceneRestarting=sceneRestartPhase!=='idle';
  const sceneCovered=sceneRestartPhase==='covering'||sceneRestartPhase==='loading';
  useEffect(()=>()=>{window.clearTimeout(optimiseTimer.current);window.clearTimeout(optimiseWatchdog.current);window.clearTimeout(optimiseRecommendTimer.current);window.clearTimeout(optimiseRecommendFadeTimer.current);},[]);
  useEffect(()=>()=>roomYearTimers.current.forEach(timer=>window.clearTimeout(timer)),[]);
  const [outsideArrived,setOutsideArrived] = useState(false);
  const [screensReady,setScreensReady] = useState(false);
  const [roomLoadProgress,setRoomLoadProgress] = useState({ loaded: 0, total: 14, ready: false });
  const [catState,setCatState] = useState('sleeping');
  const [isMobile,setIsMobile] = useState(false);
  const mobileNoticeShown = useRef(false);
  const { consumeTourRequest, emitTourEvent } = useGuidedTour();
  const [tourActive,setTourActive] = useState(false);
  const [tourClosing,setTourClosing] = useState(false);
  const [tourPaused,setTourPaused] = useState(false);
  const [tourCatWakeToken,setTourCatWakeToken] = useState(0);
  const [tourHoldCatOnUpliance,setTourHoldCatOnUpliance] = useState(false);
  const [tourHoldCatBeforeMonitor,setTourHoldCatBeforeMonitor] = useState(false);
  const [tourUplianceHovered,setTourUplianceHovered] = useState(false);
  const tourCameraRef = useRef(null);
  const desktopTourRef = useRef(null);
  const tourCloseTimer = useRef(null);
  const reducedRef = useRef(true);
  useEffect(() => () => window.clearTimeout(tourCloseTimer.current), []);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
    const sync = () => setIsMobile(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  useEffect(() => {
    const requested = consumeTourRequest();
    if (requested) {
      window.clearTimeout(tourCloseTimer.current);
      setNotebookOpen(false);
      setNotebookPage(0);
      setTourClosing(false);
      setTourActive(true);
      setTourPaused(false);
    }
  }, [consumeTourRequest]);
  const toggleTourPause = useCallback(() => {
    if (tourClosing) return;
    setTourPaused(prev => {
      const next = !prev;
      emitTourEvent(next ? 'pause' : 'resume');
      trackInteraction('tour_toggle', next ? 'pause' : 'resume');
      return next;
    });
  }, [emitTourEvent, tourClosing]);
  const stopTour = useCallback((reason = 'user_stop') => {
    window.clearTimeout(tourCloseTimer.current);
    setTourPaused(false);
    setTourHoldCatOnUpliance(false);
    setTourHoldCatBeforeMonitor(false);
    setTourUplianceHovered(false);
    setAimingPaper(false);
    tourCameraRef.current?.cancelTourMotion();
    if (reason !== 'completed') {
      emitTourEvent('stop', { reason });
      trackInteraction('tour_stop', reason);
    } else {
      trackInteraction('tour_complete', 'finished');
    }
    const fadeMs = reducedRef.current ? 0 : reason === 'completed' ? 950 : 320;
    if (fadeMs <= 0) {
      setTourClosing(false);
      setTourActive(false);
      return;
    }
    setTourClosing(true);
    tourCloseTimer.current = window.setTimeout(() => {
      setTourClosing(false);
      setTourActive(false);
    }, fadeMs);
  }, [emitTourEvent]);
  const toggleOptimisation=useCallback(()=>{
    if(sceneRestarting)return;
    window.clearTimeout(optimiseRecommendTimer.current);
    window.clearTimeout(optimiseRecommendFadeTimer.current);
    setOptimiseRecommendPhase('idle');
    const nextOptimised=!optimised;
    trackInteraction('optimise',nextOptimised?'on':'off');
    // Cover the whole workbench before replacing the renderer and keep it
    // covered until the replacement reports loaded visuals and rendered frames.
    optimiseTarget.current=nextOptimised;
    setSceneRestartPhase('covering');
    optimiseTimer.current=window.setTimeout(()=>{
      setScreensReady(false);
      setOptimised(value=>!value);
      setSceneRestartKey(value=>value+1);
      setSceneRestartPhase('loading');
      optimiseWatchdog.current=window.setTimeout(()=>setSceneRestartPhase(current=>current==='loading'?'revealing':current),15000);
    },220);
  },[optimised,sceneRestarting]);
  const finishSceneRestart=useCallback(()=>{
    window.clearTimeout(optimiseWatchdog.current);
    setSceneRestartPhase(current=>current==='loading'?'revealing':current);
  },[]);
  useEffect(()=>{
    if(sceneRestartPhase!=='revealing')return;
    optimiseTimer.current=window.setTimeout(()=>setSceneRestartPhase('idle'),360);
    return()=>window.clearTimeout(optimiseTimer.current);
  },[sceneRestartPhase]);
  const showRecommendPopup=useCallback(()=>{
    setOptimiseRecommendPhase('visible');
    window.clearTimeout(optimiseRecommendTimer.current);
    window.clearTimeout(optimiseRecommendFadeTimer.current);
    optimiseRecommendTimer.current=window.setTimeout(()=>{
      setOptimiseRecommendPhase('leaving');
      optimiseRecommendFadeTimer.current=window.setTimeout(()=>setOptimiseRecommendPhase('idle'),320);
    },6000);
  },[]);
  const pendingSlowStartNotice = useRef(false);
  useEffect(()=>{
    if(!isMobile||!screensReady||!roomLoadProgress.ready||mobileNoticeShown.current||sceneRestarting)return;
    mobileNoticeShown.current=true;
    const delay=window.setTimeout(showRecommendPopup,500);
    return()=>window.clearTimeout(delay);
  },[isMobile,screensReady,roomLoadProgress.ready,sceneRestarting,showRecommendPopup]);
  useEffect(()=>{
    const recommendForSlowStart=()=>{
      if(sceneRestarting)return;
      if(!isMobile&&optimised)return;
      if(!roomLoadProgress.ready){
        pendingSlowStartNotice.current=true;
        return;
      }
      showRecommendPopup();
    };
    window.addEventListener('workbench:slow-start',recommendForSlowStart);
    return ()=>window.removeEventListener('workbench:slow-start',recommendForSlowStart);
  },[isMobile,optimised,roomLoadProgress.ready,sceneRestarting,showRecommendPopup]);
  useEffect(()=>{
    if(!roomLoadProgress.ready||!pendingSlowStartNotice.current||sceneRestarting)return;
    pendingSlowStartNotice.current=false;
    if(!isMobile&&optimised)return;
    showRecommendPopup();
  },[roomLoadProgress.ready,isMobile,optimised,sceneRestarting,showRecommendPopup]);
  const stickyNotes = useStickyNotes({ paused: tourActive });
  const propPlacement=DEFAULT_PROP_PLACEMENT;
  const lensSettings=DEFAULT_LENS_SETTINGS;
  const glassesPlacement=DEFAULT_PROP_PLACEMENT.glasses;
  const stickyNotePlacement=DEFAULT_PROP_PLACEMENT.stickyNote;
  const noteEditorRef = useRef(null);
  const workbenchRef = useRef(null);
  useEffect(() => {
    const element = workbenchRef.current;
    if (!element) return;
    // Trackpad pinch is exposed by Chromium as a cancelable Ctrl+wheel event;
    // Safari uses gesture events. Keep either from scaling the whole webpage
    // while the visitor is interacting with the room.
    const insideWorkbench = event => event.target instanceof Node && element.contains(event.target);
    const preventBrowserZoom = event => {
      if (insideWorkbench(event) && (event.type.startsWith('gesture') || event.ctrlKey || event.metaKey)) event.preventDefault();
    };
    window.addEventListener('wheel',preventBrowserZoom,{capture:true,passive:false});
    window.addEventListener('gesturestart',preventBrowserZoom,{capture:true,passive:false});
    window.addEventListener('gesturechange',preventBrowserZoom,{capture:true,passive:false});
    return () => {
      window.removeEventListener('wheel',preventBrowserZoom,{capture:true});
      window.removeEventListener('gesturestart',preventBrowserZoom,{capture:true});
      window.removeEventListener('gesturechange',preventBrowserZoom,{capture:true});
    };
  }, []);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => {
      // Resize the camera and projected desktop above the phone's software keyboard.
      workbenchRef.current?.style.setProperty('--room-visible-height', `${viewport.height}px`);
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => viewport.removeEventListener('resize', resize);
  }, []);
  const [wearingGlasses, setWearingGlasses] = useState(false);
  const [glassesLens, setGlassesLens] = useState('blur');
  const [glassesLeaving,setGlassesLeaving]=useState(false);
  const wearGlasses = lens => { setGlassesLens(lens); setGlassesLeaving(false); setWearingGlasses(true); };
  const removeGlasses = () => { setWearingGlasses(false); setGlassesLeaving(false); requestAnimationFrame(() => enterButton.current?.focus({preventScroll:true})); };
  const citySettings=CITY_SETTINGS_BY_YEAR[roomYear]||DEFAULT_CITY_SETTINGS;
  const bridgeSettings = DEFAULT_BRIDGE_SETTINGS;
  const notebookPages=notebookPagesForYear(roomYear);
  const [notebookOpen,setNotebookOpen] = useState(false);
  const [notebookLoaded,setNotebookLoaded] = useState(false);
  const [notebook,setNotebook] = useState(false);
  const [notebookPage,setNotebookPage] = useState(0);
  const [tornPages,setTornPages] = useState([]);
  const [paperInventory,setPaperInventory] = useState(initialPaperInventory);
  const heldPaper = paperInventory[0] || null;
  const [aimingPaper,setAimingPaper] = useState(false);
  const [paperInFlight,setPaperInFlight] = useState(false);
  const [basketScore,setBasketScore] = useState(0);
  const [celebrating,setCelebrating] = useState(false);
  const onBasket = useCallback(() => { setBasketScore(value=>value+1); setCelebrating(true); }, []);
  useEffect(() => {
    if (!basketScore) return;
    const timer = setTimeout(()=>setCelebrating(false), CELEBRATION_MS);
    return () => clearTimeout(timer);
  }, [basketScore]);
  const [lastFlickAt,setLastFlickAt] = useState(null);
  const tearHintShown = useRef(false);
  useEffect(() => {
    try { tearHintShown.current = localStorage.getItem('notebook-tear-hint-shown') === 'true'; } catch {}
  }, []);
  const paperControls = useRef(null);
  const paperSequence = useRef(STARTING_PAPER_COUNT);
  const tearPage = (page = notebookPage) => {
    if (!notebook || page !== notebookPage || tornPages.includes(page)) return;
    setTornPages(pages => [...pages, page]);
    const ball = { id: ++paperSequence.current, page };
    setPaperInventory(balls => [...balls, ball]);
    setNotebookPage(nextNotebookPage(page,1,[...tornPages,page],notebookPages.length));
  };
  const pickUpPaper = useCallback(() => setAimingPaper(true), []);
  const onPaperThrown = useCallback(id => {
    setPaperInFlight(true);
    setLastFlickAt(performance.now());
    setPaperInventory(balls => consumePaper(balls, id));
  }, []);
  useEffect(() => {
    if (aimingPaper && !paperInventory.length) setAimingPaper(false);
  }, [aimingPaper, paperInventory.length]);
  const hoverStore = useRoomHoverStore();
  const setHoverLabel = hoverStore.setLabel;
  const notebookText = useRef(null), returnFocus = useRef(null);
  const [cityReady,setCityReady] = useState(false);
  const windowBack = useRef(null);
  const desktopRef = useRef(null);
  const [upliance,setUpliance] = useState(null);
  const [upliancePage,setUpliancePage] = useState(0);
  const [uplianceArrived,setUplianceArrived] = useState(false);
  const uplianceBack=useRef(null);
  const uplianceReturnToMonitor=useRef(false);
  const notebookReturnToMonitor=useRef(false);
  const notesReturnToMonitor=useRef(false);
  const windowReturnToMonitor=useRef(false);
  const monitorReturnFocus=useRef(null);
  useEffect(()=>{if(uplianceArrived&&upliance)uplianceBack.current?.focus();},[uplianceArrived,upliance]);
  const [photo,setPhoto] = useState(false);
  const photoDismiss = useRef(null);
  useEffect(() => { if(photo) photoDismiss.current?.focus(); }, [photo]);
  const [workBoard,setWorkBoard]=useState(false);
  const [workBoardTile,setWorkBoardTile]=useState(null);
  const [workBoardOpenDetail,setWorkBoardOpenDetail]=useState(null);
  const [workBoardDetail,setWorkBoardDetail]=useState(null);
  const workBoardReturnToMonitor=useRef(false);
  const workBoardDismiss=useRef(null);
  useEffect(()=>{if(workBoard)workBoardDismiss.current?.focus();},[workBoard]);
  const [outside,setOutside] = useState(false);
  const [lampOn,setLampOn] = useState(true);
  const [ceilingOn,setCeilingOn] = useState(true);
  const [radioPlaying,setRadioPlaying] = useState(false);
  const [musicPlaying,setMusicPlaying] = useState(false);
  const handlePlaybackChange=useCallback((playing,allowMascot=false)=>{
    setRadioPlaying(playing);
    setMusicPlaying(playing&&allowMascot);
  },[]);
  const [entered,setEntered] = useState(false);
  const [desktop,setDesktop] = useState(false);
  const [roomResetKey,setRoomResetKey] = useState(0);
  const [keyboardObject,setKeyboardObject] = useState(-1);
  const roomActions = useRef(new Map());
  const registerRoomAction = useCallback((id,action)=>{
    roomActions.current.set(id,action);
    return ()=>{if(roomActions.current.get(id)===action)roomActions.current.delete(id);};
  },[]);
  const activeRoomObjects=roomYearFor(roomYear).objects;
  const [reduced,setReduced] = useState(true);
  reducedRef.current = reduced;
  const enterButton = useRef(null), exitButton = useRef(null);
  useEffect(() => { const q=matchMedia('(prefers-reduced-motion: reduce)'); const update=()=>setReduced(q.matches); update(); q.addEventListener('change',update); return ()=>q.removeEventListener('change',update); },[]);
  useEffect(() => {
    if (!desktop) return;
    const target = monitorReturnFocus.current;
    monitorReturnFocus.current = null;
    if (target?.isConnected) target.focus({preventScroll:true});
    else exitButton.current?.focus();
  },[desktop]);
  useEffect(() => { if(outside) windowBack.current?.focus(); },[outside]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('cozy-notebook') || 'null');
      if(saved && Number.isInteger(saved.page) && saved.page>=0 && saved.page<NOTEBOOK_PAGES.length) {
        setNotebookPage(saved.page); setNotebookOpen(saved.open===true);
      }
    } catch {}
    setNotebookLoaded(true);
  }, []);
  useEffect(() => {
    if(!notebookLoaded) return;
    try { localStorage.setItem('cozy-notebook',JSON.stringify({open:notebookOpen,page:notebookPage})); } catch {}
  }, [notebookLoaded, notebookOpen, notebookPage]);
  const rememberFocus = () => { returnFocus.current = document.activeElement; setHoverLabel(''); };
  const restoreFocus = () => requestAnimationFrame(() => {
    const target = returnFocus.current;
    if (target?.isConnected && target !== document.body) target.focus(); else enterButton.current?.focus();
  });
  const openNotebook = () => { if(photo || workBoard || entered || outside || notebook || upliance) return; rememberFocus(); setNotebookOpen(true); setNotebook(true); };
  const openMonitor = () => { if(photo || workBoard || entered || outside || notebook || upliance) return; rememberFocus(); setWearingGlasses(false); setEntered(true); };
  const openWindow = () => {
    if(!cityReady) { window.dispatchEvent(new CustomEvent('cursor-loading-pulse')); return; }
    if(photo || workBoard || entered || outside || notebook || upliance) return;
    rememberFocus(); setOutside(true);
  };
  const openPhoto = () => { if(photo || workBoard || entered || outside || notebook || upliance || stickyNotes.editor || stickyNotes.placing) return; rememberFocus(); setPhoto(true); };
  const closePhoto = () => { setPhoto(false); restoreFocus(); };
  const openWorkBoard=()=>{if(photo||workBoard||entered||outside||notebook||upliance||aimingPaper)return;rememberFocus();setWorkBoardOpenDetail(null);setWorkBoardTile(null);setWorkBoard(true);};
  const closeWorkBoard=()=>{
    const returnToMonitor=workBoardReturnToMonitor.current;
    workBoardReturnToMonitor.current=false;setWorkBoard(false);setWorkBoardTile(null);setWorkBoardOpenDetail(null);
    if(returnToMonitor){setDesktop(false);setEntered(true);}
    else restoreFocus();
  };
  const leaveNotebook = () => {
    const returnToMonitor = notebookReturnToMonitor.current;
    notebookReturnToMonitor.current = false;
    setNotebook(false);
    if (returnToMonitor) { setDesktop(false); setEntered(true); }
    else restoreFocus();
  };
  useEffect(() => { if(notebook) notebookText.current?.focus(); }, [notebook]);
  const leave = () => { setDesktop(false); setEntered(false); setRoomResetKey(value=>value+1); restoreFocus(); };
  useTrackedState({roomYear,photo,workBoard,monitor:entered,window:outside,notebook,notebookPage:notebook?notebookPage:'closed',upliance:!!upliance,upliancePage:upliance?upliancePage:'closed',lamp:lampOn,glasses:wearingGlasses?`${GLASSES_NUMBERS[glassesLens]||1}:${glassesLens}`:false,noteEditor:!!stickyNotes.editor,notePlacement:!!stickyNotes.placing});
  const focused=!!(photo||workBoard||entered||outside||notebook||upliance||stickyNotes.editor||stickyNotes.placing);
  const [scrollHintPhase,setScrollHintPhase]=useState('visible');
  const [scrollHintPositioned,setScrollHintPositioned]=useState(false);
  const [mouseIdle,setMouseIdle]=useState(false);
  const [hasFineMouse,setHasFineMouse]=useState(true);
  const [cursorLoadingHover,setCursorLoadingHover]=useState(false);
  const [windowZoomHintVisible,setWindowZoomHintVisible]=useState(false);
  const windowZoomControls=useRef(null);
  const scrollHintRef=useRef(null);
  const zoomOutHintTarget=outside?'window':upliance?'upliance':workBoard?'workBoard':notebook?'notebook':null;
  const showZoomOutHint=!!zoomOutHintTarget;
  const hideScrollForLoading=!cityReady&&cursorLoadingHover;
  const scrollHintActive=hasFineMouse&&!aimingPaper&&!sceneRestarting&&!hideScrollForLoading&&(showZoomOutHint||scrollHintPhase!=='done');
  const trackingScrollHint=hasFineMouse&&!aimingPaper&&!sceneRestarting&&!hideScrollForLoading&&(showZoomOutHint||scrollHintPhase==='visible');
  useEffect(()=>{
    if(!outside){
      setWindowZoomHintVisible(false);
      return;
    }
    // Wait for the initial window zoom-in animation, then pulse the tip every 2 seconds.
    setWindowZoomHintVisible(false);
    let intervalTimer=null;
    const initialTimer=window.setTimeout(()=>{
      setWindowZoomHintVisible(true);
      intervalTimer=window.setInterval(()=>setWindowZoomHintVisible(visible=>!visible),2000);
    },2000);
    return()=>{
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalTimer);
    };
  },[outside]);
  useEffect(()=>{
    const el=workbenchRef.current;
    if(!el||cityReady){
      setCursorLoadingHover(false);
      if(cityReady)window.dispatchEvent(new CustomEvent('cursor-loading-clear'));
      return;
    }
    const syncLoadingHover=event=>{
      const target=event?.target instanceof Element?event.target:null;
      const canvas=el.querySelector('canvas');
      setCursorLoadingHover(!!(canvas?.dataset.cursorLoading||target?.closest?.('[data-cursor-loading]')));
    };
    const clearLoadingHover=()=>setCursorLoadingHover(false);
    el.addEventListener('cursor-object-change',syncLoadingHover);
    el.addEventListener('pointermove',syncLoadingHover,{passive:true});
    el.addEventListener('pointerleave',clearLoadingHover);
    return()=>{
      el.removeEventListener('cursor-object-change',syncLoadingHover);
      el.removeEventListener('pointermove',syncLoadingHover);
      el.removeEventListener('pointerleave',clearLoadingHover);
    };
  },[cityReady]);
  useEffect(()=>{
    const media=window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync=()=>setHasFineMouse(media.matches);
    sync();
    media.addEventListener('change',sync);
    return()=>media.removeEventListener('change',sync);
  },[]);
  useEffect(()=>{
    if(scrollHintPhase!=='leaving')return;
    const timer=window.setTimeout(()=>setScrollHintPhase('done'),360);
    return()=>window.clearTimeout(timer);
  },[scrollHintPhase]);
  useEffect(()=>{
    if(!trackingScrollHint)return;
    let idleTimer=null;
    setMouseIdle(false);
    const scheduleIdle=()=>{
      window.clearTimeout(idleTimer);
      idleTimer=window.setTimeout(()=>setMouseIdle(true),450);
    };
    const place=event=>{
      if(event.pointerType!=='mouse'||!scrollHintRef.current)return;
      scrollHintRef.current.style.transform=`translate3d(${Math.round(event.clientX+18)}px, ${Math.round(event.clientY+12)}px, 0)`;
      setScrollHintPositioned(true);
      setMouseIdle(false);
      scheduleIdle();
    };
    const dismiss=()=>{
      window.clearTimeout(idleTimer);
      setScrollHintPhase(current=>current==='visible'?'leaving':current);
    };
    const onWheel=event=>{
      const delta=event.deltaMode===1?event.deltaY*16:event.deltaY;
      if(zoomOutHintTarget){
        if(zoomOutHintTarget!=='window'&&delta>1)dismiss();
      }else if(Math.abs(delta)>1||Math.abs(event.deltaX)>1){
        dismiss();
      }
    };
    if(latestMouse.current&&scrollHintRef.current){
      scrollHintRef.current.style.transform=`translate3d(${Math.round(latestMouse.current.x+18)}px, ${Math.round(latestMouse.current.y+12)}px, 0)`;
      setScrollHintPositioned(true);
      scheduleIdle();
    }
    window.addEventListener('pointermove',place,{passive:true});
    window.addEventListener('wheel',onWheel,{passive:true,capture:true});
    return()=>{
      window.clearTimeout(idleTimer);
      window.removeEventListener('pointermove',place);
      window.removeEventListener('wheel',onWheel,true);
    };
  },[trackingScrollHint,zoomOutHintTarget]);
  const [guideStep,setGuideStep]=useState('monitor');
  const [guideOrigin,setGuideOrigin]=useState(null);
  const [guideDelayDone,setGuideDelayDone]=useState(false);
  const latestMouse=useRef(null);
  const guideStepShown=useRef(null);
  useEffect(()=>{
    const trackMouse=event=>{
      if(event.pointerType==='mouse')latestMouse.current={x:event.clientX,y:event.clientY};
    };
    window.addEventListener('pointermove',trackMouse,{passive:true});
    return()=>window.removeEventListener('pointermove',trackMouse);
  },[]);
  const monitorGuideReady=guideStep==='monitor'&&!focused&&!aimingPaper&&!sceneRestarting&&roomYear==='2026';
  const aboutGuideReady=guideStep==='about_me'&&entered&&desktop&&!photo&&!outside&&!notebook&&!upliance&&roomYear==='2026';
  const timelineGuideReady=guideStep==='timeline_2025'&&entered&&desktop&&!photo&&!outside&&!notebook&&!upliance&&roomYear==='2026';
  const currentGuideReady=monitorGuideReady||aboutGuideReady||timelineGuideReady;
  useEffect(()=>{
    setGuideDelayDone(false);
    setGuideOrigin(null);
    if(!currentGuideReady)return;
    const timer=window.setTimeout(()=>setGuideDelayDone(true),2000);
    return()=>window.clearTimeout(timer);
  },[guideStep,currentGuideReady]);
  useEffect(()=>{
    if(!currentGuideReady||!guideDelayDone||guideOrigin)return;
    if(latestMouse.current){
      guideStepShown.current=guideStep;
      setGuideOrigin(latestMouse.current);
      return;
    }
    const onMove=event=>{
      if(event.pointerType!=='mouse')return;
      const point={x:event.clientX,y:event.clientY};
      latestMouse.current=point;
      guideStepShown.current=guideStep;
      setGuideOrigin(point);
    };
    window.addEventListener('pointermove',onMove,{passive:true});
    return()=>window.removeEventListener('pointermove',onMove);
  },[currentGuideReady,guideDelayDone,guideOrigin,guideStep]);
  useEffect(()=>{
    if(guideStep!=='monitor')return;
    if(entered){
      if(guideStepShown.current==='monitor')trackInteraction('guide_followed','monitor');
      setGuideStep('about_me');
      return;
    }
    const ignored=photo?'photo':workBoard?'work_board':outside?'window':notebook?'notebook':upliance?'upliance':stickyNotes.editor||stickyNotes.placing?'sticky_note':wearingGlasses?'glasses':roomYear!=='2026'?`room_${roomYear}`:null;
    if(ignored){
      if(guideStepShown.current==='monitor')trackInteraction('guide_ignored',ignored);
      setGuideStep('done');
    }
  },[guideStep,entered,photo,workBoard,outside,notebook,upliance,stickyNotes.editor,stickyNotes.placing,wearingGlasses,roomYear]);
  useEffect(()=>{
    if((guideStep==='about_me'||guideStep==='timeline_2025')&&!entered&&!outside&&guideStepShown.current===guideStep){
      trackInteraction('guide_ignored','exit_monitor');
      setGuideStep('done');
    }
  },[guideStep,entered,outside]);
  const handleDesktopGuideAction=useCallback((action,title)=>{
    if(guideStep==='about_me'){
      if(action==='open'&&title==='About Me'){
        if(guideStepShown.current==='about_me')trackInteraction('guide_followed','about_me');
        setGuideStep('timeline_2025');
        return;
      }
      if(guideStepShown.current==='about_me')trackInteraction('guide_ignored',title);
      setGuideStep('done');
      return;
    }
    if(guideStep==='timeline_2025'){
      if((action==='focus'||action==='open')&&title==='About Me')return;
      if(guideStepShown.current==='timeline_2025')trackInteraction('guide_ignored',title);
      setGuideStep('done');
    }
  },[guideStep]);
  const handleJourneyGuideEvent=useCallback((kind,value)=>{
    if(guideStep==='timeline_2025'){
      if(kind==='year'){
        if(guideStepShown.current==='timeline_2025')trackInteraction('guide_followed',`timeline_${value}`);
        setGuideStep('done');
        return;
      }
      if(guideStepShown.current==='timeline_2025')trackInteraction('guide_ignored',`about_${value}`);
      setGuideStep('done');
    }
  },[guideStep]);
  const getGuideTarget=useCallback(()=>{
    if(guideStep==='monitor'){
      const canvas=workbenchRef.current?.querySelector('canvas');
      const rect=canvas?.getBoundingClientRect();
      const sx=Number(desktopRef.current?.dataset.screenX);
      const sy=Number(desktopRef.current?.dataset.screenY);
      return rect&&Number.isFinite(sx)&&Number.isFinite(sy)?{x:rect.left+sx,y:rect.top+sy}:null;
    }
    if(guideStep==='about_me'){
      const el=desktopRef.current?.querySelector('[data-guide-target="about-me"]');
      const rect=el?.getBoundingClientRect();
      return rect&&rect.width?{x:rect.left+rect.width/2,y:rect.top+rect.height/2,element:el}:null;
    }
    if(guideStep==='timeline_2025'){
      const el=desktopRef.current?.querySelector('[data-guide-target="timeline-prev"]');
      const rect=el?.getBoundingClientRect();
      return rect&&rect.width?{x:rect.left+rect.width/2,y:rect.top+rect.height/2,element:el}:null;
    }
    return null;
  },[guideStep]);
  const shadowGuideActive=currentGuideReady&&guideDelayDone&&!!guideOrigin;
  useEffect(() => {
    if (paperInventory.length || lastFlickAt === null || tearHintShown.current) return;
    // Respect a visitor opening another object while the final ball is in flight.
    if (focused) { setLastFlickAt(null); return; }
    const timer = setTimeout(() => {
      setLastFlickAt(null);
      const instructionPage=notebookPages.findIndex(page=>page.doodle==='tear');
      const page=refillPage(notebookPages.length,instructionPage,tornPages);
      if (page !== null) {
        tearHintShown.current = true;
        try { localStorage.setItem('notebook-tear-hint-shown', 'true'); } catch {}
        returnFocus.current = enterButton.current;
        setNotebookPage(page); setNotebookOpen(true); setNotebook(true);
      } else enterButton.current?.focus({ preventScroll: true });
    }, Math.max(0, 3000 - (performance.now() - lastFlickAt)));
    return () => clearTimeout(timer);
  }, [paperInventory.length,lastFlickAt,focused,tornPages,notebookPages]);
  const closeUpliance=()=>{
    const returnToMonitor=uplianceReturnToMonitor.current;
    uplianceReturnToMonitor.current=false;
    setUpliance(null);setUplianceArrived(false);
    if(returnToMonitor){setDesktop(false);setEntered(true);}
    restoreFocus();
  };
  const availableRoomObjects=ROOM_OBJECTS.filter(object=>activeRoomObjects.includes(object.id)).map(object=>object.id==='window'?{...object,label:cityReady?WINDOW_LABELS[roomYear]:'Window · loading city…'}:object);
  const keyboardTarget=keyboardObject>=0?availableRoomObjects[keyboardObject]:null;
  useEffect(()=>{if(!focused&&keyboardTarget)setHoverLabel(keyboardTarget.label);},[focused,keyboardTarget,setHoverLabel]);
  const keyboardLabel = useRef('');
  keyboardLabel.current = keyboardTarget?.label || '';
  const handleHover = useCallback(label => setHoverLabel(label || keyboardLabel.current), [setHoverLabel]);
  const releaseKeyboardSelection=event=>{
    if(event.pointerType!=='mouse'||keyboardObject<0)return;
    setKeyboardObject(-1);setHoverLabel('');
  };
  const activateRoomObject=()=>{
    const id=keyboardTarget?.id;
    if(!id){openMonitor();return;}
    if(id==='monitor')openMonitor();
    else if(id==='photo')openPhoto();
    else if(id==='window')openWindow();
    else if(id==='notebook')openNotebook();
    else roomActions.current.get(id)?.();
  };
  const openUplianceFromWorkBoard=()=>{
    const fromMonitor=workBoardReturnToMonitor.current;
    workBoardReturnToMonitor.current=false;
    uplianceReturnToMonitor.current=fromMonitor;
    setWorkBoard(false);setWorkBoardTile(null);setHoverLabel('');
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      roomActions.current.get('upliance')?.();
    }));
  };
  const openUplianceFromMonitor=()=>{
    monitorReturnFocus.current=document.activeElement;
    uplianceReturnToMonitor.current=true;
    setDesktop(false);setEntered(false);setHoverLabel('');
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      enterButton.current?.focus({preventScroll:true});
      roomActions.current.get('upliance')?.();
    }));
  };
  const openNotebookFromMonitor=()=>{
    monitorReturnFocus.current=document.activeElement;
    notebookReturnToMonitor.current=true;
    setDesktop(false);setEntered(false);setHoverLabel('');
    setNotebookOpen(true);setNotebook(true);
  };
  const openNotesFromMonitor=(note=null)=>{
    monitorReturnFocus.current=document.activeElement;
    notesReturnToMonitor.current=true;
    setDesktop(false);setEntered(false);setHoverLabel('');
    stickyNotes.edit(note);
    requestAnimationFrame(()=>requestAnimationFrame(()=>noteEditorRef.current?.querySelector('textarea')?.focus({preventScroll:true})));
  };
  const openWindowFromMonitor=()=>{
    if(!cityReady){window.dispatchEvent(new CustomEvent('cursor-loading-pulse'));return;}
    monitorReturnFocus.current=document.activeElement;
    windowReturnToMonitor.current=true;
    setDesktop(false);setEntered(false);setHoverLabel('');setOutside(true);
  };
  const openWorkBoardFromMonitor=(id,openDetail=false)=>{
    monitorReturnFocus.current=document.activeElement;
    workBoardReturnToMonitor.current=true;
    setWorkBoardOpenDetail(openDetail?id:null);
    setWorkBoardTile(id);setDesktop(false);setEntered(false);setHoverLabel('');setWorkBoard(true);
  };
  const selectWorkBoardTile=id=>{
    setWorkBoardTile(id);
    if(!workBoardReturnToMonitor.current)return;
    workBoardReturnToMonitor.current=false;
    setWorkBoardOpenDetail(null);
    setWorkBoardDetail({id,at:Date.now()});setWorkBoard(false);setDesktop(false);setEntered(true);
  };
  const leaveWindow=()=>{
    const returnToMonitor=windowReturnToMonitor.current;
    windowReturnToMonitor.current=false;
    workBoardReturnToMonitor.current=false;
    setOutside(false);
    if(returnToMonitor){setDesktop(false);setEntered(true);}
    else restoreFocus();
  };
  const zoomOutOfFocus=()=>{
    if(photo)closePhoto();
    else if(workBoard)closeWorkBoard();
    else if(upliance)closeUpliance();
    else if(stickyNotes.editor||stickyNotes.placing)stickyNotes.cancel();
    else if(notebook)leaveNotebook();
    else if(outside)leaveWindow();
    else if(entered)leave();
  };
  const zoomOutOfFocusRef=useRef(zoomOutOfFocus);
  zoomOutOfFocusRef.current=zoomOutOfFocus;
  const focusKey=`${photo}:${workBoard}:${entered}:${outside}:${notebook}:${!!upliance}:${!!stickyNotes.editor}:${!!stickyNotes.placing}`;
  const previousFocusKey=useRef(focusKey);
  useEffect(()=>{
    const previous=previousFocusKey.current;
    previousFocusKey.current=focusKey;
    if(!focused || tourActive)return;
    const element=workbenchRef.current;
    if(!element)return;
    const switchedBetweenFocused=previous!==focusKey&&previous.includes('true');
    const readyAt=switchedBetweenFocused?performance.now()+450:0;
    let exited=false,pinchStart=null,gestureStartScale=1;
    const inside=event=>(event.target instanceof Node&&element.contains(event.target))||element.matches(':hover');
    const isScrollableContent=target=>{
      let node=target instanceof Element?target:null;
      while(node&&node!==element){
        const style=window.getComputedStyle(node);
        if(node.hasAttribute?.('data-window-body'))return true;
        if(/auto|scroll/.test(style.overflowY)&&node.scrollHeight>node.clientHeight+1)return true;
        node=node.parentElement;
      }
      return false;
    };
    const exit=()=>{
      if(exited||performance.now()<readyAt)return;
      exited=true;
      zoomOutOfFocusRef.current();
    };
    const wheel=event=>{
      if(!inside(event))return;
      const delta=event.deltaMode===1?event.deltaY*16:event.deltaY;
      if(outside){
        if(!delta)return;
        if(windowZoomControls.current?.handleWheel(delta, event)){
          event.preventDefault();
          return;
        }
        if(delta<=0)return;
        event.preventDefault();
        exit();
        return;
      }
      if(delta<=0)return;
      // Plain scrolling over text, apps, editors, and other scrollable regions
      // always belongs to that content, including at its top or bottom edge.
      // A modifier-pinch or a wheel over non-scrollable space can still exit.
      if(!(event.ctrlKey||event.metaKey)&&isScrollableContent(event.target))return;
      event.preventDefault();
      exit();
    };
    const distance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
    const touchStart=event=>{if(inside(event)&&event.touches.length===2)pinchStart=distance(event.touches);};
    const touchMove=event=>{if(pinchStart!==null&&event.touches.length===2&&distance(event.touches)<pinchStart-12)exit();};
    const touchEnd=()=>{pinchStart=null;};
    const gestureStart=event=>{if(inside(event)){event.preventDefault();gestureStartScale=Number.isFinite(event.scale)?event.scale:1;}};
    const gestureChange=event=>{if(!inside(event))return;event.preventDefault();if(Number.isFinite(event.scale)&&event.scale<gestureStartScale*.98)exit();};
    window.addEventListener('wheel',wheel,{capture:true,passive:false});
    window.addEventListener('touchstart',touchStart,{capture:true,passive:true});
    window.addEventListener('touchmove',touchMove,{capture:true,passive:true});
    window.addEventListener('touchend',touchEnd,{capture:true,passive:true});
    window.addEventListener('touchcancel',touchEnd,{capture:true,passive:true});
    window.addEventListener('gesturestart',gestureStart,{capture:true,passive:false});
    window.addEventListener('gesturechange',gestureChange,{capture:true,passive:false});
    return()=>{
      window.removeEventListener('wheel',wheel,{capture:true});
      window.removeEventListener('touchstart',touchStart,{capture:true});
      window.removeEventListener('touchmove',touchMove,{capture:true});
      window.removeEventListener('touchend',touchEnd,{capture:true});
      window.removeEventListener('touchcancel',touchEnd,{capture:true});
      window.removeEventListener('gesturestart',gestureStart,{capture:true});
      window.removeEventListener('gesturechange',gestureChange,{capture:true});
    };
  },[focused,focusKey,outside,tourActive]);
  useEffect(() => {
    if (!tourActive) return undefined;
    const element = workbenchRef.current;
    if (!element) return undefined;
    const onWheel = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[data-tour-scrollable="true"]')) return;
      if (target && element.contains(target)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', onWheel, { capture: true });
  }, [tourActive]);
  useEffect(()=>{
    if(!notesReturnToMonitor.current || stickyNotes.editor || stickyNotes.placing)return;
    notesReturnToMonitor.current=false;
    setDesktop(false);setEntered(true);
  },[stickyNotes.editor,stickyNotes.placing]);
  const toggleRadioFromMonitor=()=>{roomActions.current.get('radio')?.();};
  const requestRoomYear=year=>{
    if(tourActive)return;
    const chapter=roomYearFor(year);
    if(chapter.year===roomYear&&roomYearTransition==='idle')return;
    roomYearTimers.current.forEach(timer=>window.clearTimeout(timer));
    roomYearTimers.current=[];
    setRoomYearTarget(chapter.year);
    const swapRoom=()=>{
      setAimingPaper(false);setPaperInFlight(false);setCelebrating(false);setKeyboardObject(-1);setHoverLabel('');
      setWearingGlasses(false);setGlassesLeaving(false);setPhoto(false);setWorkBoard(false);setOutside(false);setNotebook(false);setUpliance(null);setUplianceArrived(false);
      stickyNotes.cancel(true);
      setRoomYear(chapter.year);
    };
    if(reduced){swapRoom();setRoomYearTransition('idle');return;}
    setRoomYearTransition('darkening');
    roomYearTimers.current.push(window.setTimeout(()=>{
      swapRoom();
      setRoomYearTransition('holding');
      roomYearTimers.current.push(window.setTimeout(()=>setRoomYearTransition('revealing'),120));
      roomYearTimers.current.push(window.setTimeout(()=>setRoomYearTransition('idle'),720));
    },340));
  };
  const handleWorkbenchKeyDown=event=>{
    if(tourActive)return;
    if(aimingPaper){event.preventDefault();return;}
    if(photo && event.key==='Escape'){event.preventDefault();closePhoto();return;}
    if(workBoard && event.key==='Escape'){event.preventDefault();closeWorkBoard();return;}
    if(upliance && event.key==='Escape'){event.preventDefault();closeUpliance();return;}
    if(stickyNotes.editor || stickyNotes.placing){if(event.key==='Escape'){event.preventDefault();stickyNotes.cancel();}return;}
    if(notebook && (event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();setNotebookPage(value=>nextNotebookPage(value,event.key==='ArrowRight'?1:-1,tornPages,notebookPages.length));return;}
    if(event.key==='Escape'&&notebook){event.preventDefault();leaveNotebook();return;}
    if(event.key==='Escape'&&outside){event.preventDefault();leaveWindow();return;}
    if(event.key==='Escape'&&entered){event.preventDefault();leave();return;}
    if(focused || event.target!==enterButton.current)return;
    if(tourActive && (event.key===' ' || event.code==='Space'))return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key)){
      event.preventDefault();
      const direction=event.key==='ArrowLeft'||event.key==='ArrowUp'?-1:1;
      setKeyboardObject(current=>{
        const next=current<0?(direction>0?0:availableRoomObjects.length-1):(current+direction+availableRoomObjects.length)%availableRoomObjects.length;
        setHoverLabel(availableRoomObjects[next].label);
        return next;
      });
      return;
    }
    if(event.key==='Enter'||event.key===' '){event.preventDefault();activateRoomObject();return;}
    if(event.key==='Escape'&&keyboardObject>=0){event.preventDefault();setKeyboardObject(-1);setHoverLabel('');}
  };
  useFocusHistory(focused,()=>{
    uplianceReturnToMonitor.current=false;
    notebookReturnToMonitor.current=false;
    notesReturnToMonitor.current=false;
    windowReturnToMonitor.current=false;
    monitorReturnFocus.current=null;
    setPhoto(false);setWorkBoard(false);setDesktop(false);setEntered(false);setOutside(false);setNotebook(false);
    setUpliance(null);setUplianceArrived(false);stickyNotes.cancel(true);restoreFocus();
  });
  const loadRatio = roomLoadProgress.ready ? 1 : Math.max(0, Math.min(1, roomLoadProgress.loaded / Math.max(1, roomLoadProgress.total)));
  const loadBlurPx = roomLoadProgress.ready ? 0 : Number(((1 - loadRatio) * 8).toFixed(2));
  return <div ref={workbenchRef} className={styles.workbench} onKeyDown={handleWorkbenchKeyDown}>
    {roomLoadProgress.ready&&!tourActive&&!aimingPaper&&roomYearTransition==='idle'&&<button id="optimise-button" type="button" data-analytics="semantic" data-recommended={!isMobile&&optimiseRecommendPhase==='visible'?'true':undefined} className={styles.optimiseButton} aria-pressed={optimised} aria-describedby="optimise-details" disabled={sceneRestarting} onClick={toggleOptimisation}>
      {sceneRestarting ? optimiseTarget.current ? 'Optimising…' : 'Restoring…' : optimised ? 'Optimised' : 'Optimise'}
      <span id="optimise-details" className={styles.optimiseDetails}>{optimised
        ? 'Restore full visuals: shadows, bloom and post-processing, WebGL antialiasing, scene lights, background motion, high-resolution close-ups, and pixel, crayon, and sketch lens effects.'
        : 'Use lighter rendering: remove shadows, bloom and post-processing, WebGL antialiasing, extra city and firefly lights, background motion, and non-blur lens effects; adapt resolution when needed.'}</span>
    </button>}
    {roomLoadProgress.ready&&optimiseRecommendPhase!=='idle'&&!aimingPaper&&roomYearTransition==='idle'&&<div className={styles.optimiseNotice} data-leaving={optimiseRecommendPhase==='leaving'?'true':undefined} role="status" aria-live="polite">{isMobile?'It is recommended to use a desktop for the best experience.':'Recommended: use Optimised view for your machine.'}</div>}
    {sceneRestarting&&<div className={styles.optimiseFade} data-phase={sceneRestartPhase} role="status" aria-live="polite">
      <strong>{optimiseTarget.current?'Building the lighter scene…':'Restoring the original scene…'}</strong>
      <span>{optimiseTarget.current
        ? 'Removing shadows, post-processing, WebGL antialiasing, extra lights, background motion, and non-blur lens effects. Preparing adaptive resolution.'
        : 'Adding back shadows, post-processing, WebGL antialiasing, scene lights, background motion, high-resolution close-ups, and non-blur lens effects.'}</span>
    </div>}
    {!tourActive&&roomLoadProgress.ready&&<output id="fps-meter" className={styles.fpsMeter} aria-label="Frame rate measuring">FPS —</output>}
    {!roomLoadProgress.ready && (
      <div
        className={styles.roomLoadHud}
        role="progressbar"
        aria-label="Loading 3D scene models"
        aria-valuemin={0}
        aria-valuemax={Math.max(1, roomLoadProgress.total)}
        aria-valuenow={roomLoadProgress.loaded}
      >
        <div className={styles.roomLoadTrack} aria-hidden="true">
          <div className={styles.roomLoadFill} style={{ width: `${Math.round((roomLoadProgress.loaded / Math.max(1, roomLoadProgress.total)) * 100)}%` }} />
        </div>
      </div>
    )}
    <div style={{display:'contents'}} inert={tourActive || aimingPaper ? '' : undefined} aria-hidden={aimingPaper && !tourActive ? true : undefined}>
    <div className={`${styles.scene}${sceneCovered?` ${styles.sceneRestarting}`:''}`} onPointerMoveCapture={releaseKeyboardSelection} onPointerDownCapture={releaseKeyboardSelection} style={{pointerEvents:tourActive || photo || entered || upliance ? 'none' : undefined, filter: loadBlurPx > 0 ? `blur(${loadBlurPx}px)` : undefined}} aria-hidden={desktop} ref={enterButton} role="group" aria-label="Interactive room. Use arrow keys to select objects, Enter to activate, and Escape to return." tabIndex={tourActive || photo || workBoard || desktop || outside || notebook || !!upliance ? -1 : 0}>
      <div hidden={!roomLoadProgress.ready || photo || workBoard || desktop || outside || notebook || !!upliance} className={styles.sceneLabel}>VIKRAM’S WORKSPACE</div>
      <Boundary onEnter={()=>{preloadAboutJourney();setEntered(true);setDesktop(true);}}><Scene key={sceneRestartKey} roomYear={roomYear} optimised={optimised} onRestartReady={finishSceneRestart} onRoomLoadProgress={setRoomLoadProgress} paperInventory={paperInventory} onPickUpPaper={pickUpPaper} basketScore={basketScore} celebrating={celebrating} onBasket={onBasket} photo={photo} onPhotoOpen={openPhoto} workBoard={workBoard} workBoardTile={workBoardTile} workBoardOpenDetail={workBoardOpenDetail} onWorkBoardOpen={openWorkBoard} onWorkBoardTileSelect={selectWorkBoardTile} onOpenUplianceFromWorkBoard={openUplianceFromWorkBoard} projectorState={projectorState} onProjectorChange={setProjectorState} onPlaybackChange={handlePlaybackChange} onCeilingPowerChange={setCeilingOn} onNotebookTear={tearPage} onPaperMotionChange={setPaperInFlight} aimingPaper={aimingPaper} heldPaper={heldPaper} paperControls={paperControls} onPaperThrown={onPaperThrown} tornPages={tornPages} keyboardTarget={keyboardTarget?.id} registerRoomAction={registerRoomAction} upliance={upliance} upliancePage={upliancePage} uplianceArrived={uplianceArrived} uplianceControlsRef={uplianceBack} onUplianceArrive={()=>setUplianceArrived(true)} onUplianceSelect={view=>{if(photo||workBoard||entered||outside||notebook||stickyNotes.editor||stickyNotes.placing)return;rememberFocus();setWearingGlasses(false);setUplianceArrived(false);setUpliance(view);}} propPlacement={propPlacement} glassesPlacement={glassesPlacement} stickyNotePlacement={stickyNotePlacement} lensSettings={lensSettings} noteEditorRef={noteEditorRef} stickyNotes={stickyNotes} wearingGlasses={wearingGlasses} glassesLens={glassesLens} glassesLeaving={glassesLeaving} onWearGlasses={wearGlasses} citySettings={citySettings} bridgeSettings={bridgeSettings} notebookOpen={notebookOpen} onNotebookPageChange={setNotebookPage} onNotebookExit={leaveNotebook} notebook={notebook} notebookPage={notebookPage} onNotebookOpen={openNotebook} onHover={handleHover} desktopRef={desktopRef} desktop={desktop} outside={outside} cityReady={cityReady} onCityReady={setCityReady} onOutsideArrivedChange={setOutsideArrived} onSceneScreensReady={setScreensReady} tourCameraRef={tourCameraRef} tourActive={tourActive} tourPaused={tourPaused} tourCatWakeToken={tourCatWakeToken} tourHoldCatOnUpliance={tourHoldCatOnUpliance} tourHoldCatBeforeMonitor={tourHoldCatBeforeMonitor} tourUplianceHovered={tourUplianceHovered} onCatStateChange={setCatState} onWindowSelect={openWindow} windowZoomControls={windowZoomControls} lampOn={lampOn} onLampToggle={()=>setLampOn(value=>!value)} entered={entered} reduced={reduced} roomResetKey={roomResetKey} onEnter={openMonitor} onArrive={()=>setDesktop(true)} /></Boundary>
      {!tourActive && roomLoadProgress.ready && <div hidden={photo || workBoard || desktop || notebook || !!upliance} className={styles.enterRow}><RoomHoverLabel store={hoverStore} outside={outside} cityReady={cityReady} entered={entered}/></div>}
    </div>
    <div className={`${transitionStyles.veil} ${transitionStyles[roomYearTransition]}`} aria-hidden="true"/>
    <div className={transitionStyles.status} role="status" aria-live="polite">{roomYearTransition==='idle'?'':`Changing the physical room to ${roomYearTarget}`}</div>
    {upliance && <div ref={uplianceBack} tabIndex={-1} className={styles.uplianceControls} onClick={event=>{if(event.target===event.currentTarget)closeUpliance();}} style={{opacity:uplianceArrived?1:0}} inert={uplianceArrived?undefined:''} aria-hidden={!uplianceArrived} aria-label="Upliance work. Click either side of the screen or use arrow keys to change pages. Click outside or press Escape to return to the desk." onKeyDown={event=>{
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){event.preventDefault();setUpliancePage(value=>Math.max(0,Math.min(UPLIANCE_WORK.length-1,value+(event.key==='ArrowRight'?1:-1))));}
    }}>
      {!tourActive && uplianceArrived && <button type="button" className={`${styles.roomBackLink} ${styles.roomBackTopLeft}`} onClick={event=>{event.stopPropagation();closeUpliance();}}>{uplianceReturnToMonitor.current?'× BACK TO ABOUT ME':'← BACK TO DESK'}</button>}
      <div data-display-surface="true" className={styles.uplianceSurface} onClick={event=>{
        event.stopPropagation();
        const surface=event.currentTarget;
        const midpoint=Number(surface.dataset.centerX);
        if(!Number.isFinite(midpoint))return;
        const direction=event.clientX-surface.getBoundingClientRect().left<midpoint?-1:1;
        setUpliancePage(value=>Math.max(0,Math.min(UPLIANCE_WORK.length-1,value+direction)));
      }}/>
      <article aria-live="polite" className={styles.screenReaderOnly}><h2>{UPLIANCE_WORK[upliancePage].title}</h2><p>{UPLIANCE_WORK[upliancePage].lines.join(' ')}</p></article>
    </div>}
    {photo && <button ref={photoDismiss} type="button" className={styles.photoDismiss} onClick={closePhoto} aria-label="Close photo and return to desk" />}
    {workBoard && <button ref={workBoardDismiss} type="button" className={styles.journeyRoomBack} onClick={closeWorkBoard}>{workBoardReturnToMonitor.current?'× Back to About Me':'← Back to desk'}</button>}
    {outside && <div className={styles.subwayToolbar}><button ref={windowBack} className={styles.roomBackLink} onClick={leaveWindow}>{windowReturnToMonitor.current?'× BACK TO ABOUT ME':'← BACK TO DESK'}</button></div>}
    {notebook && <>
      {!tourActive && <button className={`${styles.roomBackLink} ${notebookReturnToMonitor.current ? styles.roomBackTopRight : styles.roomBackTopLeft}`} onClick={leaveNotebook}>{notebookReturnToMonitor.current ? '× BACK TO ABOUT ME' : '← BACK TO DESK'}</button>}
      <article ref={notebookText} tabIndex={-1} className={styles.screenReaderOnly} aria-label="Notebook page text. Use arrow keys to turn pages and Escape to return.">
        <h2>{notebookPages[notebookPage].title}</h2>
        <p>{notebookPages[notebookPage].text}</p>
        <p>{notebookPages[notebookPage].question}</p>
        <ul>{notebookPages[notebookPage].notes.map(note=><li key={note}>{note}</li>)}</ul>
        <p>{notebookPages[notebookPage].caption}</p>
      </article>
    </>}
    {roomLoadProgress.ready && !focused && !tourActive && <Link href="/"><a className={styles.homeLink} aria-label="Back to home">← Home</a></Link>}
    {!tourActive&&scrollHintActive&&<div ref={scrollHintRef} className={styles.scrollIndicator} data-ready={scrollHintPositioned&&mouseIdle&&(!outside||windowZoomHintVisible)?'true':'false'} data-leaving={!showZoomOutHint&&scrollHintPhase==='leaving'?'true':undefined} aria-hidden="true">
      <svg width="14" height="20" viewBox="0 0 16 22" fill="none">
        <rect x="1.25" y="1.25" width="13.5" height="19.5" rx="6.75" stroke="#c5b38a" strokeWidth="1.4"/>
        <rect className={styles.scrollWheel} x="6.75" y="5" width="2.5" height="5" rx="1.25" fill="#f0d49c"/>
      </svg>
      <span>{showZoomOutHint?<>Zoom<br/>out</>:'Zoom'}</span>
    </div>}
    <DesktopZoomControl disabled={tourActive || focused || aimingPaper || paperInFlight}/>
    <StickyNotesUI api={stickyNotes} elementRef={noteEditorRef}/>
    {wearingGlasses && <GlassesOverlay reduced={reduced} optimised={optimised} lens={glassesLens} onLeaving={()=>setGlassesLeaving(true)} onRemove={removeGlasses}/>}
    {/* Keep the projected desktop rendered during a throw: its inactive state freezes the open app in place. */}
    {/* Non-blur lens passes run in WebGL, so they use the static monitor surface instead of unfiltered projected HTML. */}
    {desktop && !tourActive && <button type="button" tabIndex={-1} className={styles.monitorDismiss} onClick={leave} aria-label="Click outside the monitor to return to the desk"/>}
    <section ref={desktopRef} className={`${styles.desktop} ${styles.monitorDesktop}`}
      style={{pointerEvents:!tourActive && desktop ? 'auto' : 'none', opacity:photo || outside || notebook || upliance || (wearingGlasses && glassesLens !== 'blur') ? 0 : 1, filter: loadBlurPx > 0 ? `blur(${loadBlurPx}px)` : undefined}}
      inert={desktop && !tourActive ? undefined : ''} aria-hidden={!desktop} aria-label="Vikram’s monitor desktop">
      <DesktopWorkspace tourActive={tourActive} celebrating={celebrating} musicPlaying={musicPlaying} roomYear={roomYear} wallNotes={stickyNotes.notes} onRequestYear={requestRoomYear} projectorState={projectorState} onProjectorChange={setProjectorState} workBoardDetail={workBoardDetail} onWorkBoardDetailShown={()=>setWorkBoardDetail(null)} room={{roomYear,optimised,lampOn,ceilingOn,radioPlaying,notebookOpen,notebookPage,wearingGlasses,glassesLens,cityReady,notesReady:stickyNotes.ready,noteCount:stickyNotes.notes.length,paperCount:paperInventory.length,basketScore,projectorPowered:projectorState.powered}} desktopRef={desktopRef} tourControlRef={desktopTourRef} interactive={desktop} visible={!photo&&!outside&&!notebook&&!upliance} reduced={reduced} exitRef={exitButton} onLeave={leave} onOpenUpliance={openUplianceFromMonitor} onOpenNotebook={openNotebookFromMonitor} onOpenNotes={openNotesFromMonitor} onOpenWindow={openWindowFromMonitor} onOpenWorkBoard={openWorkBoardFromMonitor} onToggleLamp={()=>roomActions.current.get('desk-lamp')?.()} lampOn={lampOn} onToggleRadio={toggleRadioFromMonitor} onToggleCeiling={()=>roomActions.current.get('ceiling-light')?.()} ceilingOn={ceilingOn} radioPlaying={radioPlaying} onGuideAction={handleDesktopGuideAction} onJourneyGuideEvent={handleJourneyGuideEvent}/>
    </section>
    </div>
    <ShadowCursor active={!tourActive && shadowGuideActive} from={guideOrigin} getTarget={getGuideTarget} reduced={reduced}/>
    <GuidedTourOverlay
      active={tourActive}
      closing={tourClosing}
      paused={tourPaused}
      onTogglePause={toggleTourPause}
      onStop={stopTour}
      tourCameraRef={tourCameraRef}
      desktopTourRef={desktopTourRef}
      desktopRef={desktopRef}
      roomState={{
        screensReady,
        cityReady,
        outside,
        outsideArrived,
        notebook,
        aimingPaper,
        paperCount: paperInventory.length,
        upliance: !!upliance,
        uplianceArrived,
        desktop,
        catState,
        lampOn,
        ceilingOn,
        reduced,
      }}
      actions={{
        wakeCat: () => setTourCatWakeToken(value => value + 1),
        startRadioMusic: () => roomActions.current.get('radio-play')?.() || false,
        toggleDeskLamp: () => roomActions.current.get('desk-lamp')?.(),
        toggleCeilingLight: () => roomActions.current.get('ceiling-light')?.(),
        setUplianceHovered: setTourUplianceHovered,
        setHoldCatOnUpliance: setTourHoldCatOnUpliance,
        setHoldCatBeforeMonitor: setTourHoldCatBeforeMonitor,
        openNotebook,
        leaveNotebook,
        setNotebookOpen,
        setNotebookPage,
        pickUpPaper,
        isPaperReady: () => !!paperControls.current?.ready?.(),
        flickPaper: (vx, vy) => paperControls.current?.flick?.(vx, vy),
        finishPaperAim: () => setAimingPaper(false),
        openWindow,
        leaveWindow,
        openUpliance: () => roomActions.current.get('upliance')?.(),
        closeUpliance,
        setUpliancePage,
        openMonitor,
        leaveMonitor: leave,
      }}
    />
    {aimingPaper && !tourActive && <PaperFlick remaining={paperInventory.length} controls={paperControls} onCancel={() => { setAimingPaper(false); requestAnimationFrame(() => enterButton.current?.focus({preventScroll:true})); }}/>}
  </div>;
}
