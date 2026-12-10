// Projects the DOM sticky-note editor onto its matching surface in the Three.js room.
// It combines camera, viewport, and prop transforms each frame so typed text remains aligned while the view moves.
import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Matrix4 } from 'three';
import { DEFAULT_PROP_PLACEMENT } from './propPlacement';
import { NOTE_EDITOR_Z } from './notePlacement.mjs';

const PIXELS_MATRIX = new Matrix4().set(.72 / 512, 0, 0, -.36, 0, -.72 / 512, 0, .36, 0, 0, 1, .001, 0, 0, 0, 1);

export default function NoteProjection({ editor, elementRef, placement=DEFAULT_PROP_PLACEMENT.stickyNote }) {
  const surface=useRef(null);
  const lastTransform=useRef('');
  const projection=useMemo(()=>new Matrix4(),[]);
  const {camera,size}=useThree();
  useFrame(()=>{
    if(!surface.current || !elementRef.current)return;
    surface.current.updateWorldMatrix(true,false);camera.updateMatrixWorld();
    projection.set(size.width/2,0,0,size.width/2,0,-size.height/2,0,size.height/2,0,0,0,0,0,0,0,1);
    projection.multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse).multiply(surface.current.matrixWorld).multiply(PIXELS_MATRIX);
    projection.elements[10]=1;
    const transform=`matrix3d(${projection.elements.join(',')})`;
    if(lastTransform.current!==transform){
      lastTransform.current=transform;
      elementRef.current.style.transform=transform;
      elementRef.current.style.visibility='visible';
    }
  });
  return <group ref={surface}
    position={editor.id?[editor.x,editor.y,NOTE_EDITOR_Z]:[placement.x,placement.y+.053,placement.z]}
    rotation={editor.id?[0,0,0]:[-Math.PI/2,placement.rotation*Math.PI/180,0]}
    scale={editor.id?1:placement.scale}/>;
}
