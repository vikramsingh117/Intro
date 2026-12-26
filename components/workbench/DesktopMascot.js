// Runs the projected desktop mascot's movement, poses, paginated hints, and character-by-character speech.
// It coordinates app activity with MusicMascot, GymMascot, analytics, and the synthetic useMascotVoice hook.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import styles from '../../styles/Workbench.module.css';
import { trackInteraction } from '../../lib/visitor-analytics';
import { initialWorkingIndex, nextWorkingIndex, paginateHint, WORKING_STATES } from './mascotBehavior.mjs';
import useMascotVoice from './useMascotVoice';
import MusicMascot from './MusicMascot';
import GitHubMascotSprite from './GitHubMascotSprite';

const HINTS = [
  { id:'radio', text:'Press the radio to toggle music.' },
  { id:'timeline', text:'Open About Me and use the timeline to explore each year.' },
  { id:'optimise', text:'Toggle Optimise for a lighter scene.' },
  { id:'Terminal', text:'Type help in Terminal to find more commands.' },
  { id:'work-board', text:'Click the wall projector to explore work and projects.' },
  { id:'notes', text:'Switch to 2025 to leave a sticky note on the wall.' },
  { id:'window', text:'Open the window to visit the city.' },
  { id:'upliance', text:'Explore more projects on the Upliance screen.' },
  { id:'ceiling-light', text:'Lift the hanging light, then let it drop.' },
  { id:'desk-lamp', text:'Click the desk lamp to change the mood.' },
  { id:'notebook', text:'Flip notebook pages, or drag one out to tear it.' },
  { id:'paper-ball', text:'Pick up a paper ball and flick it to throw.' },
  { id:'drawer', text:'Open the top drawer to peek inside.' },
  { id:'glasses', text:'Try the desk glasses to switch visual lenses.' },
  { id:'zoom', text:'Use the right-edge scale to adjust the room zoom.' },
  { id:'My Work', text:'Open My Work for the stories behind the builds.' },
  { id:'Projects', text:'Explore the Projects app for more details.' },
  { id:'AI Assistant', text:'Ask the AI Assistant about Vikram’s work.' },
  { id:'History', text:'Open History to see how this 3D room was made much faster.' },
  { id:'Task Manager', text:'Open Task Manager to see what is running.' },
  { id:'Credits', text:'Meet the scene’s makers in Credits.' },
  { id:'GitHub', text:'Open GitHub to see the code.' },
  { id:'LinkedIn', text:'Open LinkedIn for Vikram’s professional story.' },
  { id:'LeetCode', text:'Open LeetCode for problem-solving work.' },
  { id:'Email', text:'Use Email to say hello.' },
  { id:'taskbar', text:'Use the taskbar to restore an open app.' },
  { id:'desktop-menu', text:'Right-click the desktop for more options.' },
];

const DesktopMascot=forwardRef(function DesktopMascot({interactive, visible, reduced, hasWindow, activeWindow=null, musicPlaying=false},ref){
  const button=useRef(null);
  const { unlock, playLetter, stop } = useMascotVoice();
  const walkLane=useRef(null);
  const hintBox=useRef(null),wasInteractive=useRef(interactive);
  const seen=useRef(new Set()),cursor=useRef(-1);
  const [hint,setHint]=useState(null),[paused,setPaused]=useState(false),[characterCount,setCharacterCount]=useState(0);
  const [fontReady,setFontReady]=useState(false),[pages,setPages]=useState([]),[page,setPage]=useState(0);
  const [walking,setWalking]=useState(false);
  const [walkDirection,setWalkDirection]=useState(-1);
  const [stopIndex,setStopIndex]=useState(0);
  const [donePlaying,setDonePlaying]=useState(false);
  const [musicPhase,setMusicPhase]=useState('off');
  const pageText=pages[page]||'';
  useEffect(()=>{
    setMusicPhase(previous=>musicPlaying?(reduced?'on':'putting'):previous==='off'||reduced?'off':'removing');
  },[musicPlaying,reduced]);
  const musicVisible=musicPlaying||musicPhase!=='off';
  const stroll=useRef({x:0,target:0,walking:false,wait:4200,stops:0,sinceHitMs:0,justHit:false,waitingForPunch:false});
  // Play done-fluid for 5s when returning from the monitor back to the 3D desk scene.
  useEffect(()=>{
    const prev=wasInteractive.current;
    wasInteractive.current=interactive;
    if(interactive){
      setDonePlaying(false);
      return;
    }
    if(prev&&!interactive&&visible&&!reduced){
      setDonePlaying(true);
      const timer=setTimeout(()=>setDonePlaying(false),5000);
      return ()=>clearTimeout(timer);
    }
  },[interactive,visible,reduced]);
  useEffect(()=>{
    const onPunchHit=()=>{
      const lane=walkLane.current;
      const state=stroll.current;
      if(!state.waitingForPunch)return;
      state.waitingForPunch=false;
      state.justHit=true;
      state.sinceHitMs=0;
      const actor=button.current?.parentElement;
      const min=actor?Math.min(0,12-actor.offsetLeft):state.x-120;
      state.target=Math.max(min,state.x-(85+Math.random()*55));
      if(lane)lane.style.setProperty('--walk-look','-3px');
      setWalkDirection(-1);
      state.walking=true;setWalking(true);
    };
    window.addEventListener('monitorcat:punch-hit',onPunchHit);
    return ()=>window.removeEventListener('monitorcat:punch-hit',onPunchHit);
  },[]);
  const canWalk=visible&&!paused&&!reduced&&!musicVisible&&!hasWindow&&!donePlaying;
  useEffect(()=>{
    if(!canWalk)return;
    const timer=setInterval(()=>{
      const lane=walkLane.current,actor=button.current?.parentElement;
      if(!lane||!actor)return;
      const state=stroll.current;
      if(state.waitingForPunch)return;
      if(!hint&&(button.current.matches(':hover')||document.activeElement===button.current))return;
      const min=Math.min(0,12-actor.offsetLeft);
      const catBounds=typeof window!=='undefined'?window.__monitorCatBounds:null;
      const maxX=catBounds?.active?Math.min(0,catBounds.left-14-(actor.offsetLeft+actor.offsetWidth)):0;
      const safeMin=Math.min(min,maxX);
      state.x=Math.max(safeMin,Math.min(maxX,state.x));
      if(catBounds?.active) state.sinceHitMs+=100;
      else state.sinceHitMs=0;
      if(!state.walking){
        state.wait-=100;
        if(state.wait<=0){
          const distance=Math.min(40+Math.random()*100,(maxX-safeMin)*.3);
          let direction;
          if(state.justHit && state.x-safeMin>=24){
            direction=-1;
            state.justHit=false;
          }else{
            state.justHit=false;
            // As time passes with the cat present, mascot grows increasingly likely to wander right toward it.
            const rightChance=catBounds?.active?Math.min(.9,.5+(state.sinceHitMs/18000)*.4):.5;
            direction=Math.random()<rightChance?1:-1;
          }
          if(state.x+direction*distance<safeMin||state.x+direction*distance>maxX)direction*=-1;
          let target=Math.max(safeMin,Math.min(maxX,state.x+direction*distance));
          // If walking right and within 0.5x-1.5x of a normal walk step from the cat, walk all the way to the cat.
          if(direction===1 && catBounds?.active){
            const distToCat=maxX-state.x;
            if(distToCat>=20 && distToCat<=185) target=maxX;
          }
          state.target=target;
          lane.style.setProperty('--walk-look',`${direction*3}px`);
          setWalkDirection(direction);
          state.walking=true;setWalking(true);
        }
      }else{
        if(catBounds?.active && (actor.offsetLeft+actor.offsetWidth+state.x)>=catBounds.left-26 && state.target>=maxX-12){
          window.dispatchEvent(new CustomEvent('monitorcat:mascot-near'));
          state.waitingForPunch=true;
          state.walking=false;setWalking(false);
          return;
        }
        const delta=Math.max(safeMin,Math.min(maxX,state.target))-state.x;
        state.x+=Math.sign(delta)*Math.min(4,Math.abs(delta));
        if(Math.abs(delta)<=4){
          state.walking=false;state.stops+=1;
          state.wait=4200+Math.random()*1400;
          setStopIndex(state.stops);
          setWalking(false);
        }
      }
      lane.style.transform=`translateX(${state.x}px)`;
    },100);
    return ()=>clearInterval(timer);
  },[canWalk,hint]);
  const roaming=canWalk&&walking;
  useEffect(()=>{
    if(!hint||!interactive)return;
    let frame;
    const follow=()=>{
      const lane=walkLane.current,box=hintBox.current,actor=button.current?.parentElement;
      if(lane&&box&&actor){
        const transform=getComputedStyle(lane).transform;
        const x=transform==='none'?0:new DOMMatrixReadOnly(transform).m41;
        const center=actor.offsetLeft+actor.offsetWidth/2+x;
        // Keep the hint above its walking owner, bounded by the desktop edges.
        box.style.left=`${Math.max(12,Math.min(lane.clientWidth-box.offsetWidth-12,center-box.offsetWidth/2))}px`;
      }
      frame=requestAnimationFrame(follow);
    };
    follow();
    return ()=>cancelAnimationFrame(frame);
  },[hint,interactive]);
  useEffect(()=>{
    let active=true;
    const ready=()=>{if(active)setFontReady(true);};
    if(document.fonts)document.fonts.load('16px MascotPixel').then(ready,ready);else ready();
    return ()=>{active=false;};
  },[]);
  useEffect(()=>{
    if(!hint)return;
    const dismissOutside=event=>{if(!button.current?.contains(event.target))setHint(null);};
    document.addEventListener('pointerdown',dismissOutside,true);
    return ()=>document.removeEventListener('pointerdown',dismissOutside,true);
  },[hint]);
  useEffect(()=>{
    const update=()=>setPaused(document.hidden);
    document.addEventListener('visibilitychange',update);update();
    return ()=>document.removeEventListener('visibilitychange',update);
  },[]);
  useEffect(()=>{setHint(null);},[interactive,visible]);
  useEffect(()=>{
    if(!hint||!fontReady||!hintBox.current)return;
    const element=hintBox.current;
    const context=document.createElement('canvas').getContext('2d');
    const layout=()=>{
      const mobile=window.matchMedia('(max-width:760px)').matches;
      const style=getComputedStyle(element);
      if(context)context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const measure=text=>context?context.measureText(text).width:text.length*parseFloat(style.fontSize);
      const lines=Math.max(1,Math.floor(element.clientHeight/parseFloat(style.lineHeight)));
      // Reserve room for the continuation dots, including during character-by-character reveal.
      setPages(mobile?paginateHint(hint.text,measure,Math.max(1,element.clientWidth-2-measure('...')),lines):[hint.text]);
      setPage(0);setCharacterCount(0);
    };
    layout();
    const observer=new ResizeObserver(layout);observer.observe(element);
    return ()=>observer.disconnect();
  },[hint,fontReady]);
  useEffect(()=>{
    if(!hint||!fontReady||!pages[page])return;
    const total=pages[page].length;
    if(reduced){
      setCharacterCount(total);
      if(page<pages.length-1){
        const timer=setTimeout(()=>{setPage(value=>value+1);setCharacterCount(0);},700);
        return ()=>clearTimeout(timer);
      }
      return;
    }
    if(paused||!visible)return;
    if(characterCount<total){
      const character=pages[page][characterCount];
      const previous=pages[page][characterCount-1] || '';
      const delay=/[.!?,;:]/.test(previous)?130:42;
      const timer=setTimeout(()=>{playLetter(character);setCharacterCount(count=>Math.min(count+1,total));},delay);
      return ()=>clearTimeout(timer);
    }
    if(page<pages.length-1){const timer=setTimeout(()=>{setPage(value=>value+1);setCharacterCount(0);},700);return ()=>clearTimeout(timer);}
  },[hint,fontReady,pages,page,characterCount,reduced,paused,visible,playLetter]);
  useEffect(()=>{
    if(!hint||!fontReady||!pages.length||paused||!visible)return;
    const complete=page===pages.length-1&&characterCount>=pageText.length;
    if(!complete)return;
    const timer=setTimeout(()=>{
      setHint(null);
    },1000);
    return ()=>clearTimeout(timer);
  },[hint,fontReady,pages,page,characterCount,pageText,paused,visible]);
  useEffect(() => {
    if(paused || !visible || !interactive || !hint) stop();
    return stop;
  }, [hint,page,paused,visible,interactive,stop]);
  useImperativeHandle(ref,()=>({
    cancel:()=>setHint(null),
    markSeen:id=>seen.current.add(id),
  }),[]);
  const nextHint=()=>{
    stop();unlock();
    // With reduced motion, a click advances any remaining page before the next hint.
    if(reduced&&hint&&page<pages.length-1){setPage(value=>value+1);setCharacterCount(0);return;}
    let index=(cursor.current+1)%HINTS.length;
    for(let step=0;step<HINTS.length;step++){
      const candidate=(cursor.current+1+step)%HINTS.length;
      if(!seen.current.has(HINTS[candidate].id)){index=candidate;break;}
    }
    cursor.current=index;seen.current.add(HINTS[index].id);setPages([]);setPage(0);setCharacterCount(0);
    setHint(HINTS[index]);
    trackInteraction('mascot_hint',HINTS[index].id);
  };
  const visibleText=fontReady?pageText.slice(0,characterCount):'';
  const hasMore=characterCount<pageText.length||page<pages.length-1;
  const continuation=visibleText&&hasMore&&!/[.!?]$/.test(visibleText)?'...':'';
  const [workingIndex,setWorkingIndex]=useState(()=>initialWorkingIndex(activeWindow));
  useEffect(()=>{setWorkingIndex(initialWorkingIndex(activeWindow));},[activeWindow]);
  const workingState=WORKING_STATES[workingIndex]||WORKING_STATES[0];
  const targetState=donePlaying
    ?'done-fluid'
    :hasWindow
      ?workingState
      :roaming
        ?'walk'
        :interactive
          ?(hint?'waiting-for-you-fluid':(stopIndex%2===0?'thinking-fluid':'idle-fluid'))
          :(stopIndex%2===0?'greeting-fluid':'idle-fluid');
  const prevTargetRef=useRef(targetState);
  const [endingAnim,setEndingAnim]=useState(null);
  useEffect(()=>{
    const prev=prevTargetRef.current;
    prevTargetRef.current=targetState;
    if(prev===targetState||!visible||paused||reduced||musicVisible){
      setEndingAnim(null);
      return;
    }
    if(targetState==='done-fluid'||prev==='done-fluid'){
      setEndingAnim(null);
      return;
    }
    let nextEnding=null;
    if(prev==='walk'){
      nextEnding={state:'outro-walk-stop',durationMs:260};
    }else if(WORKING_STATES.includes(prev)&&!WORKING_STATES.includes(targetState)){
      nextEnding={state:'outro-packup',durationMs:340};
    }else if(targetState!=='walk'&&!WORKING_STATES.includes(prev)){
      nextEnding={state:'outro-ready',durationMs:300};
    }
    if(!nextEnding){
      setEndingAnim(null);
      return;
    }
    setEndingAnim(nextEnding);
    const timer=setTimeout(()=>setEndingAnim(null),nextEnding.durationMs);
    return ()=>clearTimeout(timer);
  },[targetState,visible,paused,reduced,musicVisible]);
  const githubState=endingAnim?endingAnim.state:targetState;
  const spritePaused=paused||!visible||reduced;
  const handleSpriteAnimationEnd=useCallback(completedState=>{
    if(donePlaying||endingAnim||!hasWindow||musicVisible||spritePaused)return;
    setWorkingIndex(current=>nextWorkingIndex(current,completedState));
  },[donePlaying,endingAnim,hasWindow,musicVisible,spritePaused]);
  return <div className={styles.mascotLayer} data-paused={paused||!visible||reduced}>
    {hint&&interactive&&<div ref={hintBox} className={styles.mascotHint} id="mascot-hint">
      <p className={styles.mascotSpeech} aria-hidden="true"><span className={styles.mascotSpeechSpace}>{pageText||hint.text}...</span><span className={styles.mascotSpeechReveal}>{visibleText}{continuation}</span></p>
      <span className={styles.screenReaderOnly} aria-live="polite">{hint.text}</span>
    </div>}
    <div ref={walkLane} className={styles.mascotWalkLane} data-walking={walking} data-running={roaming} data-hint={!!hint}>
    <div className={styles.mascotActor} data-pose={musicVisible?'music':githubState}>
      <button ref={button} className={styles.mascotButton} data-track="mascot" data-analytics="semantic" onClick={nextHint} onKeyDown={event=>{if(event.key==='Escape'&&hint){event.preventDefault();event.stopPropagation();setHint(null);}}} disabled={!interactive} aria-label={hint?'Show the next workspace hint':'Ask the mascot for a workspace hint'} aria-expanded={!!hint} aria-controls={hint?'mascot-hint':undefined}>{musicVisible?<MusicMascot phase={musicPhase==='off'?'putting':musicPhase} onTransitionEnd={()=>setMusicPhase(musicPlaying?'on':'off')}/>:<GitHubMascotSprite state={githubState} paused={spritePaused} flipX={githubState==='walk'&&walkDirection>0} loop={!donePlaying&&!endingAnim&&!hasWindow} onAnimationEnd={handleSpriteAnimationEnd}/>}</button>
    </div>
    </div>
  </div>;
});
export default DesktopMascot;
