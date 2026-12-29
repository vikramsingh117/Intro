// Implements the projected monitor desktop, shortcuts, windows, taskbar, and app focus state.
// It connects portfolio apps to physical room actions supplied by ProductWorkbench.
import { trackInteraction } from '../../lib/visitor-analytics';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import DesktopContextMenu from './DesktopContextMenu';
import localPoint from './desktopPoint';
import PortfolioApps, { PROFILE_LINKS } from './PortfolioApps';
import DesktopWindow from './DesktopWindow';
import DesktopMascot from './DesktopMascot';
import MonitorCat from './MonitorCat';
import styles from '../../styles/Workbench.module.css';

const Terminal = dynamic(() => import('./Terminal'), { ssr: false });
const TaskManager = dynamic(() => import('./TaskManager'), { ssr: false });
const AssetCreditsPanel = dynamic(
  () => import('./AssetCredits').then(mod => {
    const AssetCredits = mod.default;
    const { FireflyCredit } = mod;
    return function CreditsPanel() {
      return (
        <div className={styles.creditsStage}>
          <div className={styles.creditsTrack}>
            <AssetCredits />
            <FireflyCredit />
          </div>
        </div>
      );
    };
  }),
  { ssr: false }
);
const AboutChat = dynamic(() => import('../AboutChat'), { ssr: false });
const GitHubSnapshot = dynamic(() => import('./GitHubSnapshot'), { ssr: false });
const LeetCodeSnapshot = dynamic(() => import('./LeetCodeSnapshot'), { ssr: false });

const APP_LABELS = { 'About Me': 'My Journey', 'Behind the Scenes': 'BTS' };
const appLabel = title => APP_LABELS[title] || title;
const apps=[
  ['Projects','⌘'],
  ['AI Assistant','✳'],
  ['Terminal','>_'],
  ['Task Manager','▥'],
  ['GitHub','GH'],
  ['Behind the Scenes','◈'],
  ['About Me',<AboutIcon key="about"/>],
  ['My Work','▰'],
];
function AboutIcon() {
  return <svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="#f3d99d" d="M24 8l4 6 7 2-5 5 1 8-7-4-7 4 1-8-5-5 7-2z" opacity=".35"/>
    <circle cx="24" cy="19" r="7" fill="#f5dfb6"/>
    <path fill="#244b4c" d="M17 18c1-7 13-8 15 0-4-1-8-3-11-6-1 3-2 5-4 6z"/>
    <path fill="#f5dfb6" d="M11 40c1-9 6-13 13-13s12 4 13 13z"/>
    <path fill="#8cc6ae" d="M17 30l7 6 7-6c3 2 5 5 6 10H11c1-5 3-8 6-10z"/>
    <path fill="#f5ca68" d="M38 7h2v8h-2zm-3 3h8v2h-8z"/>
  </svg>;
}
export default function DesktopWorkspace({ desktopRef, tourControlRef, tourActive = false, interactive, visible=true, reduced=false, exitRef, onLeave, roomYear, wallNotes, onRequestYear, projectorState, onProjectorChange, workBoardDetail, onWorkBoardDetailShown, onOpenWorkBoard, onOpenUpliance, onOpenNotebook, onOpenNotes, onOpenWindow, onToggleLamp, lampOn, onToggleRadio, onToggleCeiling, ceilingOn, radioPlaying, room, musicPlaying=false, celebrating=false, onGuideAction, onJourneyGuideEvent }) {
  const [windows,setWindows]=useState([]);
  const [menu,setMenu]=useState(null);
  const [iconsVisible,setIconsVisible]=useState(true);
  const [refreshTick,setRefreshTick]=useState(0);
  const workspace=useRef(null);
  const mascot=useRef(null);
  const closeMenu=useCallback(restore=>{setMenu(null);if(restore)workspace.current?.focus({preventScroll:true});},[]);
  useEffect(()=>{if(!interactive)setMenu(null);},[interactive]);
  const contextMenu=event=>{
    if(!interactive || event.target.closest('input,textarea,select,[contenteditable="true"]'))return;
    event.preventDefault();event.stopPropagation();
    const width=workspace.current.offsetWidth;
    const point=localPoint(desktopRef.current,event);
    setMenu({x:point.x-(1280-width)/2,y:point.y,width});
  };
  const shortcuts=useRef({});
  const top=windows.filter(window=>!window.minimized).at(-1)?.title;
  const focus=title=>{
    onGuideAction?.('focus',title);
    setWindows(current=>{
      const index=current.findIndex(window=>window.title===title);
      if(index<0 || (index===current.length-1 && !current[index].minimized))return current;
      return [...current.filter(window=>window.title!==title),{...current[index],minimized:false}];
    });
  };
  const open=title=>{
    mascot.current?.cancel();mascot.current?.markSeen(title);
    const existing=windows.find(window=>window.title===title);
    if(!existing)trackInteraction('app_open',title);
    else if(existing.minimized||top!==title)trackInteraction('app_focus',title);
    onGuideAction?.('open',title);
    setWindows(current=>[...current.filter(window=>window.title!==title),{title,minimized:false}]);
  };
  const close=title=>{
    mascot.current?.cancel();
    if(windows.some(window=>window.title===title))trackInteraction('app_close',title);
    onGuideAction?.('close',title);
    setWindows(current=>current.filter(window=>window.title!==title));
    requestAnimationFrame(()=>shortcuts.current[title]?.focus());
  };
  const minimize=title=>{
    mascot.current?.cancel();
    if(windows.some(window=>window.title===title&&!window.minimized))trackInteraction('app_minimize',title);
    onGuideAction?.('minimize',title);
    setWindows(current=>current.map(window=>window.title===title?{...window,minimized:true}:window));
    requestAnimationFrame(()=>shortcuts.current[title]?.focus());
  };
  useEffect(()=>{
    if(!tourControlRef)return;
    tourControlRef.current={
      openApp:title=>open(title),
      closeApp:title=>close(title),
      focusApp:title=>focus(title),
      minimizeApp:title=>minimize(title),
      closeAll:()=>setWindows([]),
      getWindowState:()=>({windows,top}),
      getShortcutCenter:title=>{
        const btn=shortcuts.current[title];
        const rect=btn?.getBoundingClientRect();
        return rect&&rect.width?{x:rect.left+rect.width/2,y:rect.top+rect.height/2}:null;
      },
      scrollActiveWindow:(topPx,durationMs=1600)=>{
        const bodies=workspace.current?.querySelectorAll('[data-window-body="true"]');
        const activeBody=bodies&&bodies.length?bodies[bodies.length-1]:null;
        if(!activeBody)return;
        const syncTourCards=()=>{
          const bodyRect=activeBody.getBoundingClientRect();
          activeBody.querySelectorAll('[data-tour-card]').forEach(card=>{
            const r=card.getBoundingClientRect();
            const visible=r.bottom>bodyRect.top+16&&r.top<bodyRect.bottom-16;
            if(visible)card.setAttribute('data-tour-active','true');
            else card.removeAttribute('data-tour-active');
          });
        };
        if(reduced||durationMs<=0){activeBody.scrollTop=topPx;syncTourCards();return;}
        const startTop=activeBody.scrollTop,delta=topPx-startTop,startAt=performance.now();
        syncTourCards();
        const step=now=>{
          const t=Math.min(1,(now-startAt)/durationMs);
          const ease=t<.5?4*t*t*t:1-(-2*t+2)**3/2;
          activeBody.scrollTop=startTop+delta*ease;
          syncTourCards();
          if(t<1)requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      },
      isWindowMounted:label=>{
        const win=workspace.current?.querySelector(`section[aria-label="${label}"]`);
        return !!(win&&!win.hidden);
      },
    };
    return ()=>{if(tourControlRef.current)tourControlRef.current=null;};
  });
  return <div ref={workspace} tabIndex={-1} className={styles.desktopWorkspace} onContextMenu={contextMenu} onKeyDown={event=>{if((event.key==='ContextMenu'||(event.shiftKey&&event.key==='F10'))&&interactive){event.preventDefault();event.stopPropagation();setMenu({x:24,y:100,width:workspace.current.offsetWidth});return;}if(event.key==='Escape'&&top){event.preventDefault();event.stopPropagation();if(top!=='About Me')close(top);}}}>
    <div className={styles.desktopTop}><button ref={exitRef} data-analytics="semantic" onClick={onLeave}>← BACK TO DESK</button></div>
    <div key={refreshTick} className={`${styles.shortcuts} ${styles.desktopIconsFresh}`} style={{visibility:iconsVisible?undefined:'hidden'}}>{apps.map(([title,icon])=><button key={title} data-guide-target={title==='About Me'?'about-me':undefined} ref={node=>{shortcuts.current[title]=node;}} data-analytics="semantic" onClick={()=>open(title)}><span className={styles.appIcon} data-app={title}>{icon}</span>{appLabel(title)}</button>)}
      <button ref={node=>{shortcuts.current.Credits=node;}} data-analytics="semantic" onClick={()=>open('Credits')}><span className={styles.appIcon} data-app="Credits">ⓘ</span>Credits</button>
      {PROFILE_LINKS.filter(link=>link.title!=='GitHub').map(link=>link.title==='LeetCode'?<button key={link.title} ref={node=>{shortcuts.current[link.title]=node;}} data-analytics="semantic" onClick={()=>open(link.title)} aria-label={`Open ${link.title}`}><span className={styles.appIcon} data-app={link.title}>{link.icon}</span>{link.title}</button>:<a key={link.title} href={link.href} target="_blank" rel="noopener noreferrer" aria-label={`${link.title} profile (opens in a new tab)`}><span className={styles.appIcon} data-app={link.title}>{link.icon}</span>{link.title}<small className={styles.externalAppArrow} aria-hidden="true">↗</small></a>)}
    </div>
    <DesktopMascot ref={mascot} interactive={interactive} visible={visible} reduced={reduced} hasWindow={!!top} activeWindow={top} musicPlaying={musicPlaying}/>
    <MonitorCat tourActive={tourActive} workspaceRef={workspace} />
    {windows.map((window,index)=><DesktopWindow key={window.title} title={window.title} desktopRef={desktopRef} active={interactive && top===window.title} minimized={window.minimized} zIndex={index+2}
      onFocus={()=>focus(window.title)} onClose={()=>close(window.title)} onMinimize={()=>minimize(window.title)}>
      {window.title==='AI Assistant'?<AboutChat theme="dark" embedded active={interactive && !window.minimized && top===window.title} onOpenApp={app => { if (app === 'upliance') onOpenUpliance?.(); else open(app); }}/>:window.title==='Task Manager'?<TaskManager windows={windows} activeTitle={top} onFocus={focus} onClose={close} room={room}/>:window.title==='Terminal'?<Terminal windows={windows} onExit={()=>close('Terminal')}/>:window.title==='Credits'?<AssetCreditsPanel/>:window.title==='GitHub'?<GitHubSnapshot onOpenProjector={()=>onOpenWorkBoard?.('github',true)}/>:window.title==='LeetCode'?<LeetCodeSnapshot desktop/>:<PortfolioApps
        title={window.title} visible={visible && !window.minimized} reduced={reduced} roomYear={roomYear} wallNotes={wallNotes} onRequestYear={onRequestYear} projectorState={projectorState} onProjectorChange={onProjectorChange}
        workBoardDetail={workBoardDetail} onWorkBoardDetailShown={onWorkBoardDetailShown} onOpenWorkBoard={onOpenWorkBoard}
        onOpenUpliance={onOpenUpliance} onOpenNotebook={onOpenNotebook} onOpenNotes={onOpenNotes} onOpenWindow={onOpenWindow} cityReady={room?.cityReady!==false}
        onToggleLamp={onToggleLamp} lampOn={lampOn} onToggleRadio={onToggleRadio} onToggleCeiling={onToggleCeiling} ceilingOn={ceilingOn}
        radioPlaying={radioPlaying} onGuideEvent={onJourneyGuideEvent}/>}
    </DesktopWindow>)}
    {celebrating&&<div className={styles.desktopCelebration} aria-hidden="true">{Array.from({length:32},(_,index)=><i key={index} style={{'--confetti-left':`${(index*37)%100}%`,'--confetti-drift':`${index%2?120:-120}px`}}/>)}</div>}
    {menu && interactive && <DesktopContextMenu point={menu} width={menu.width} iconsVisible={iconsVisible} onClose={closeMenu}
      onToggleIcons={()=>setIconsVisible(value=>!value)} onRefresh={()=>setRefreshTick(value=>value+1)} onOpen={open}
      hasWindows={windows.some(window=>!window.minimized)} onShowDesktop={()=>{onGuideAction?.('minimize','About Me');setWindows(current=>current.map(window=>({...window,minimized:true})));}}/>}
    <footer className={styles.taskbar} data-analytics="semantic"><button onClick={()=>open('My Work')} aria-label="Open My Work">▦</button><span>Vikram’s workspace</span>{windows.map(window=><button key={window.title} aria-pressed={!window.minimized && top===window.title} onClick={()=>{mascot.current?.cancel();if(window.minimized||top!==window.title)trackInteraction('app_focus',window.title);focus(window.title);}}>{appLabel(window.title)}</button>)}<span className={styles.taskbarRight}>PRODUCT · AI · ENGINEERING</span></footer>
  </div>;
}
