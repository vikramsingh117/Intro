// Builds the interactive 3D notebook, including cover motion, page turns, image-backed textures, and tear gestures.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CanvasTexture, DoubleSide, PlaneGeometry, SRGBColorSpace } from 'three';
import { drawNotebook, drawNotebookDoodle } from './drawNotebook';
import { NOTEBOOK_PAGES } from './notebookPages';
import { deformTearingPage, visibleLeftPage, nextNotebookPage, notebookTurnLeaves, tornEdgeWidth } from './notebookPaper.mjs';

export const NOTEBOOK_TARGET = [-1.7, -1.4, .65];
export default function Notebook({ open, focused, page, reduced, deferDoodles = false, onOpen, onPageChange, tornPages = [], canTear, onTear, onImagesReady }) {
  const cover = useRef(null), sheet = useRef(null), turn = useRef(null);
  const coverMotion = useRef(null), wasFocused = useRef(false);
  const tearSheet = useRef(null), tearGesture = useRef(null), suppressClickUntil = useRef(0);
  const tearRemnant = useRef(null);
  const peelingGeometry = useMemo(() => new PlaneGeometry(1.1, 1.55, 16, 32), []);
  useEffect(() => () => peelingGeometry.dispose(), [peelingGeometry]);
  const [shownPage, setShownPage] = useState(page);
  const [flip, setFlip] = useState(null);
  const { invalidate, size } = useThree();
  const pages = NOTEBOOK_PAGES;
  useEffect(() => {
    const cancel = () => {
      const gesture = tearGesture.current;
      tearGesture.current = null;
      if (gesture?.target.hasPointerCapture(gesture.id)) gesture.target.releasePointerCapture(gesture.id);
      if (tearSheet.current) tearSheet.current.rotation.z = 0;
      deformTearingPage(peelingGeometry, 0);
      if (tearRemnant.current) tearRemnant.current.visible = false;
      invalidate();
    };
    window.addEventListener('blur', cancel);
    return () => { window.removeEventListener('blur', cancel); cancel(); };
  }, [page, focused, invalidate, peelingGeometry]);
  const tornEdges = useMemo(() => pages.map((_, page) => {
    const geometry = new PlaneGeometry(.07, 1.55, 1, 24);
    const positions = geometry.attributes.position;
    for (let i = 1; i < positions.count; i += 2) positions.setX(i, tornEdgeWidth(page, geometry.attributes.uv.getY(i)) - .035);
    geometry.computeVertexNormals();
    return geometry;
  }), [pages]);
  useEffect(() => () => tornEdges.forEach(geometry => geometry.dispose()), [tornEdges]);
  const spreadCanvas = useRef(null);
  const paintedPages = useRef(new Set());
  const loadedDoodles = useRef(new Map());
  // Allocate lightweight 1x1 placeholder textures upfront so mount never uploads 18 full-size canvases.
  const textures = useMemo(() => {
    paintedPages.current.clear();
    const makePlaceholder = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 4;
      return texture;
    };
    return pages.map(() => ({ left: makePlaceholder(), right: makePlaceholder() }));
  }, [pages]);
  const ensurePagePainted = useCallback((pageIndex) => {
    if (pageIndex < 0 || pageIndex >= pages.length || paintedPages.current.has(pageIndex)) return false;
    if (!spreadCanvas.current) {
      spreadCanvas.current = document.createElement('canvas');
      spreadCanvas.current.width = 1200;
      spreadCanvas.current.height = 840;
    }
    const spread = spreadCanvas.current;
    drawNotebook(spread, pages[pageIndex], pageIndex, pages.length);
    const writeHalf = (texture, sx) => {
      const half = texture.image;
      half.width = 600;
      half.height = 840;
      half.getContext('2d').drawImage(spread, sx, 0, 600, 840, 0, 0, 600, 840);
    };
    const slot = textures[pageIndex];
    writeHalf(slot.left, 0);
    writeHalf(slot.right, 600);
    const ownDoodle = loadedDoodles.current.get(pageIndex);
    if (ownDoodle) drawNotebookDoodle(slot.right.image, ownDoodle, pages[pageIndex].crop, 1);
    const prevDoodle = loadedDoodles.current.get(pageIndex - 1);
    if (prevDoodle) drawNotebookDoodle(slot.left.image, prevDoodle, pages[pageIndex - 1].crop, 0);
    slot.left.needsUpdate = true;
    slot.right.needsUpdate = true;
    paintedPages.current.add(pageIndex);
    return true;
  }, [pages, textures]);
  useEffect(() => {
    if (deferDoodles) {
      onImagesReady?.();
      return undefined;
    }
    let cancelled = false;
    const entries = pages.filter(entry => entry.image);
    let remaining = entries.length;
    const settled = () => { if (!cancelled && --remaining === 0) onImagesReady?.(); };
    if (!remaining) onImagesReady?.();
    const images = entries.map(entry => {
      const image = new Image();
      image.onload = () => {
        if (cancelled) return;
        const index = pages.indexOf(entry);
        loadedDoodles.current.set(index, image);
        let updated = false;
        const paintIfReady = (pageIndex, side) => {
          if (!paintedPages.current.has(pageIndex)) return;
          const texture = side === 0 ? textures[pageIndex].left : textures[pageIndex].right;
          drawNotebookDoodle(texture.image, image, entry.crop, side);
          texture.needsUpdate = true;
          updated = true;
        };
        paintIfReady(index, 1);
        // The reverse of this leaf appears on the following spread's left side.
        if (index + 1 < textures.length) paintIfReady(index + 1, 0);
        if (updated) invalidate();
        settled();
      };
      image.onerror = settled;
      image.src = entry.image;
      return image;
    });
    return () => { cancelled = true; images.forEach(image => { image.onload = image.onerror = null; }); };
  }, [pages, textures, invalidate, onImagesReady, deferDoodles]);
  useEffect(() => () => textures.forEach(({left,right}) => {left.dispose();right.dispose();}), [textures]);
  useEffect(() => {
    if(page === shownPage) return;
    if(reduced || !open || (page > shownPage && tornPages.includes(shownPage))) { setShownPage(page); setFlip(null); turn.current=null; return; }
    const next = { from:shownPage, to:page, forward:page>shownPage, elapsed:0 };
    turn.current=next; setFlip(next); invalidate();
  }, [page, shownPage, reduced, open, invalidate, tornPages]);
  useEffect(() => { invalidate(); }, [open, reduced, flip, invalidate]);
  useEffect(() => {
    const from = cover.current?.rotation.z || 0;
    const revisiting = open && focused && !wasFocused.current && from > Math.PI - .05;
    wasFocused.current = focused;
    coverMotion.current = {
      from, to: open ? Math.PI : 0, elapsed: 0,
      // An already-open notebook lifts slightly and settles when approached again.
      lift: revisiting, duration: revisiting ? 1.1 : 1.45,
    };
    invalidate();
  }, [open, focused, reduced, invalidate]);
  useFrame((state, dt) => {
    if (turn.current && sheet.current) {
      const t = turn.current; t.elapsed += Math.min(dt,.05);
      const progress = Math.min(1,t.elapsed/.8);
      const eased = progress*progress*(3-2*progress);
      sheet.current.rotation.z = Math.PI*(t.forward ? eased : 1-eased);
      if(progress===1) { turn.current=null; setShownPage(t.to); setFlip(null); }
      else state.invalidate();
    }
    if (!cover.current) return;
    const motion = coverMotion.current;
    if (!motion) return;
    motion.elapsed += Math.min(dt, .05);
    const progress = reduced ? 1 : Math.max(0, Math.min(1, (motion.elapsed - .15) / motion.duration));
    const ease = progress * progress * progress * (progress * (progress * 6 - 15) + 10);
    cover.current.rotation.z = motion.lift
      ? Math.PI - Math.sin(ease * Math.PI) * .5
      : motion.from + (motion.to - motion.from) * ease;
    if (progress < 1) state.invalidate();
    else { cover.current.rotation.z = motion.to; coverMotion.current = null; }
  });
  const leftIndex = visibleLeftPage(flip && !flip.forward ? flip.to : shownPage, tornPages);
  const rightIndex = flip && flip.forward ? flip.to : shownPage;
  const turningLeaves = useMemo(() => (flip ? notebookTurnLeaves(flip.from, flip.to) : []), [flip]);
  useLayoutEffect(() => {
    let changed = false;
    if (ensurePagePainted(leftIndex)) changed = true;
    if (open && ensurePagePainted(rightIndex)) changed = true;
    if (open) {
      turningLeaves.forEach(index => {
        if (ensurePagePainted(index)) changed = true;
        if (ensurePagePainted(Math.min(index + 1, pages.length - 1))) changed = true;
      });
    }
    if (changed) invalidate();
  }, [open, leftIndex, rightIndex, turningLeaves, pages.length, ensurePagePainted, invalidate]);
  const resetTear = event => {
    const gesture = tearGesture.current;
    if (!gesture || (event && event.pointerId !== gesture.id)) return;
    tearGesture.current = null;
    if (gesture.target.hasPointerCapture(gesture.id)) gesture.target.releasePointerCapture(gesture.id);
    if (tearSheet.current) tearSheet.current.rotation.z = 0;
    deformTearingPage(peelingGeometry, 0);
    if (tearRemnant.current) tearRemnant.current.visible = false;
    invalidate();
  };
  const startTear = event => {
    if (!focused || !canTear || tornPages.includes(shownPage) || turn.current || coverMotion.current || page !== shownPage || event.button !== 0 || tearGesture.current) return;
    event.stopPropagation();
    tearGesture.current = { id: event.pointerId, target: event.target, x: event.clientX, y: event.clientY, page: shownPage };
    event.target.setPointerCapture(event.pointerId);
  };
  const tearDistance = event => Math.hypot(event.clientX - tearGesture.current.x, event.clientY - tearGesture.current.y);
  const tearThreshold = Math.max(72, Math.min(size.width, size.height) * .18);
  const moveTear = event => {
    if (tearGesture.current?.id !== event.pointerId) return;
    event.stopPropagation();
    const progress = Math.min(1, tearDistance(event) / tearThreshold);
    deformTearingPage(peelingGeometry, progress, shownPage);
    if (tearRemnant.current) tearRemnant.current.visible = progress > .02;
    invalidate();
  };
  const endTear = event => {
    if (tearGesture.current?.id !== event.pointerId) return;
    event.stopPropagation();
    const shouldTear = tearDistance(event) >= tearThreshold;
    const tornPage = tearGesture.current.page;
    if (tearDistance(event) > 5) suppressClickUntil.current = performance.now() + 500;
    resetTear(event);
    if (shouldTear) onTear(tornPage);
  };
  const selectPage = (event, direction) => {
    event.stopPropagation();
    if(event.delta>5 || performance.now() < suppressClickUntil.current) return;
    if(!focused) { onOpen(); return; }
    if(!turn.current && !coverMotion.current) onPageChange(nextNotebookPage(shownPage, direction, tornPages, pages.length));
  };
  return <group position={NOTEBOOK_TARGET} onClick={event=>{event.stopPropagation();if(event.delta<=5 && performance.now() >= suppressClickUntil.current)onOpen();}}>
    <mesh position={[.55,-.055,0]} castShadow receiveShadow><boxGeometry args={[1.16,.08,1.65]}/><meshStandardMaterial color="#354d43" roughness={.9}/></mesh>
    <mesh position={[.55,0,0]} receiveShadow><boxGeometry args={[1.08,.07,1.55]}/><meshStandardMaterial color={pages[shownPage].paperColor || '#ded1ae'}/></mesh>
    {open && <>
      <group ref={tearSheet} position={[0,.045,0]} onPointerDown={startTear} onPointerMove={moveTear} onPointerUp={endTear} onPointerCancel={resetTear} onLostPointerCapture={resetTear}>
        <mesh geometry={peelingGeometry} userData={{precisePicking:true}} rotation={[-Math.PI/2,0,0]} position={[.55,0,0]} castShadow receiveShadow onClick={event=>selectPage(event,1)}>{tornPages.includes(rightIndex) ? <meshStandardMaterial key="backing" color="#354d43" roughness={1} side={DoubleSide}/> : <meshStandardMaterial key="page" map={textures[rightIndex].right} color="#ffffff" roughness={.95} side={DoubleSide}/>}</mesh>
      </group>
      <mesh ref={tearRemnant} visible={false} geometry={tornEdges[shownPage]} rotation={[-Math.PI/2,0,0]} position={[.035,.048,0]}><meshStandardMaterial color={pages[shownPage].paperColor || '#eee3c8'} roughness={1} side={DoubleSide}/></mesh>
      {tornPages.filter(index => !turningLeaves.includes(index)).map(index => <group key={index} position={[0,.049 + index * .0005,0]} rotation={[0,0,index < shownPage ? Math.PI : 0]}>
        <mesh geometry={tornEdges[index]} rotation={[-Math.PI/2,0,0]} position={[.035,0,0]}><meshStandardMaterial color={pages[index].paperColor || '#eee3c8'} roughness={1} side={DoubleSide}/></mesh>
      </group>)}
      {/* Thin turning faces must not shadow each other or stamp unstable shadows onto the spread. */}
      {flip && <group ref={sheet} position={[0,.065,0]} rotation={[0,0,flip.forward ? 0 : Math.PI]}>
        {turningLeaves.map((index, layer) => <group key={index} position={[0,layer * .003,0]} rotation={[0,0,(layer - (turningLeaves.length - 1) / 2) * .025]}>
          {tornPages.includes(index) ? <mesh geometry={tornEdges[index]} position={[.035,0,0]} rotation={[-Math.PI/2,0,0]}><meshStandardMaterial color={pages[index].paperColor || '#eee3c8'} roughness={1} side={DoubleSide}/></mesh> : <>
            <mesh position={[.55,.002,0]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[1.1,1.55]}/><meshStandardMaterial map={textures[index].right} roughness={.95}/></mesh>
            <mesh position={[.55,-.002,0]} rotation={[Math.PI/2,0,Math.PI]}><planeGeometry args={[1.1,1.55]}/><meshStandardMaterial map={textures[Math.min(index + 1, textures.length - 1)].left} roughness={.95}/></mesh>
          </>}
        </group>)}
      </group>}
    </>}
    <group ref={cover}>
      <mesh position={[.55,.055,0]} castShadow receiveShadow><boxGeometry args={[1.16,.035,1.65]}/><meshStandardMaterial color="#405c4c" roughness={.85}/></mesh>
      {/* The inside page travels with the cover and is concealed while closed. */}
      <mesh position={[.55,.036,0]} rotation={[Math.PI/2,0,Math.PI]} receiveShadow onClick={event=>selectPage(event,-1)}><planeGeometry args={[1.1,1.55]}/><meshStandardMaterial map={textures[leftIndex].left} roughness={.95}/></mesh>
      <mesh position={[.55,.076,-.12]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[.65,.36]}/><meshStandardMaterial color="#c7b58a" roughness={.9}/></mesh>
    </group>
    <mesh position={[1.4,-.035,.08]} rotation={[Math.PI/2,0,-.12]} castShadow><cylinderGeometry args={[.025,.025,1.35,8]}/><meshStandardMaterial color="#263e3e" metalness={.3} roughness={.5}/></mesh>
  </group>;
}
