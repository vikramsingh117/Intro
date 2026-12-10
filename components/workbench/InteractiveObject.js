// Wraps room props with shared hover hitboxes, focus outlines, and desktop-cursor signaling.
// Moving objects refresh their bounds before rendering without taking ownership of the Three.js render loop.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Box3Helper } from 'three';
import { createRoomBounds, installObjectHover } from './roomHover.mjs';
import { installRoomHitboxes } from './roomHitboxes.mjs';

export default function InteractiveObject({ label, onHover, onFocus, focused = false, moving = false, loading = false, children }) {
  const target = useRef(null);
  const outlineRef = useRef(null);
  const boundsRef = useRef(null);
  const hoverRef = useRef(false);
  useFrame(()=>{if(moving)boundsRef.current?.update();}, -.25);
  const [hovered, setHovered] = useState(false);
  const { scene, gl, invalidate } = useThree();
  useEffect(() => {
    const object = target.current;
    if (!object) return;
    if (onFocus) object.userData.roomZoomFocus = onFocus;
    else delete object.userData.roomZoomFocus;
    return () => { if (object.userData.roomZoomFocus === onFocus) delete object.userData.roomZoomFocus; };
  }, [onFocus]);
  useLayoutEffect(() => {
    target.current.updateWorldMatrix(true, true);
    const restoreHitboxes = installRoomHitboxes(target.current);
    const bounds = createRoomBounds(target.current);
    boundsRef.current = bounds;
    const restoreHover = installObjectHover(target.current, bounds.box);
    const outline = new Box3Helper(bounds.box, '#e8c595');
    outlineRef.current=outline;
    outline.material.transparent = true;
    outline.material.opacity = .35;
    outline.raycast = () => {};
    outline.visible = false;
    scene.add(outline);
    return () => {
      restoreHover();
      restoreHitboxes();
      boundsRef.current=null;
      outlineRef.current=null;
      scene.remove(outline); outline.geometry.dispose(); outline.material.dispose();
    };
  }, [scene]);
  useLayoutEffect(() => {
    if (boundsRef.current?.update()) invalidate();
  }, [children, focused, moving, invalidate]);
  useEffect(() => {
    const outline = outlineRef.current;
    if (!outline) return;
    const visible = hovered || focused;
    if (outline.visible !== visible) { outline.visible = visible; invalidate(); }
  }, [hovered, focused, invalidate]);
  useEffect(() => {
    if (hoverRef.current) onHover?.(label);
  }, [label, onHover]);
  useEffect(() => {
    const objectId = target.current.uuid;
    if (hovered) {
      gl.domElement.dataset.cursorObject = objectId;
      if (loading) gl.domElement.dataset.cursorLoading = typeof loading === 'string' ? loading : 'Loading…';
      else delete gl.domElement.dataset.cursorLoading;
      gl.domElement.dispatchEvent(new CustomEvent('cursor-object-change', { bubbles: true }));
    }
    return () => {
      if (gl.domElement.dataset.cursorObject === objectId) {
        delete gl.domElement.dataset.cursorObject;
        delete gl.domElement.dataset.cursorLoading;
        gl.domElement.dispatchEvent(new CustomEvent('cursor-object-change', { bubbles: true }));
      }
    };
  }, [hovered, loading, gl]);
  return <group ref={target}
    onPointerOver={event => { event.stopPropagation(); if(hoverRef.current)return; hoverRef.current=true; setHovered(true); onHover?.(label); }}
    onPointerOut={() => { if(!hoverRef.current)return; hoverRef.current=false; setHovered(false); onHover?.(''); }}>
    {children}
  </group>;
}
