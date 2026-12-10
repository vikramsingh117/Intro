// Renders persistent wall notes, editable drag behavior, and the desk-to-wall placement animation.
// The parent notes API owns storage and mutations while this module converts them into Three.js textures and gestures.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { CanvasTexture, DoubleSide, Plane, SRGBColorSpace, Vector3 } from 'three';
import notePaper from './notePaper';
import noteDate from './noteDate';
import InteractiveObject from './InteractiveObject';
import { noteBoundsForWidth, clampNotePosition, notePlacementRect } from './notePlacement.mjs';
import { DEFAULT_PROP_PLACEMENT } from './propPlacement';


function useNoteTexture(text,createdAt,id) {
  const texture = useMemo(() => {
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
    const c=canvas.getContext('2d');
    const colors=notePaper(id);
    const paper=c.createLinearGradient(0,0,430,512);
    paper.addColorStop(0,colors.light);paper.addColorStop(.65,colors.base);paper.addColorStop(1,colors.shade);
    c.fillStyle=paper;c.fillRect(0,0,512,512);
    // Deterministic grain, pulp fibers, and flecks keep redraws stable while reading as paper up close.
    for(let i=0;i<2100;i++){c.fillStyle=i%2?'#704a1410':'#ffffff28';c.fillRect((i*137)%512,(i*227)%512,1+(i%3===0),1+(i%2));}
    c.lineCap='round';
    for(let i=0;i<430;i++){
      const x=(i*83)%512,y=(i*191)%512,length=3+(i*29)%15;
      c.strokeStyle=i%3===0?'#fff7d92e':'#755a2720';c.lineWidth=i%7===0?1.2:.55;
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+length*.45,y+(i%5-2)*.45,x+length,y+(i%3-1)*.7);c.stroke();
    }
    for(let i=0;i<95;i++){
      const x=(i*149)%506+3,y=(i*263)%506+3,r=.45+(i%4)*.28;
      c.fillStyle=i%4===0?'#73552225':'#fff7d82b';c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    // Very soft handling creases become visible only in the close-up.
    c.lineWidth=1;
    [['#72552218',[-28,342,180,286,548,320]],['#fffbe638',[-12,345,185,290,536,324]],['#72552212',[358,-20,344,174,408,530]],['#fffbe62c',[361,-20,348,174,412,530]]].forEach(([stroke,[x1,y1,cx,cy,x2,y2]])=>{
      c.strokeStyle=stroke;c.beginPath();c.moveTo(x1,y1);c.quadraticCurveTo(cx,cy,x2,y2);c.stroke();
    });
    const edge=c.createRadialGradient(250,238,155,256,256,370);
    edge.addColorStop(0,'#ffffff00');edge.addColorStop(.78,'#6d4d1605');edge.addColorStop(1,'#563b151f');
    c.fillStyle=edge;c.fillRect(0,0,512,512);
    c.fillStyle=colors.band;c.fillRect(0,0,512,46);
    c.fillStyle='#fff6ca55';c.fillRect(0,46,512,2);
    c.fillStyle='#b28c4438';c.beginPath();c.moveTo(469,512);c.lineTo(512,467);c.lineTo(512,512);c.fill();
    c.fillStyle=colors.light;c.beginPath();c.moveTo(475,512);c.lineTo(475,475);c.lineTo(512,475);c.closePath();c.fill();
    c.strokeStyle='#52605b26';c.lineWidth=1;
    for(let y=103;y<450;y+=36){c.beginPath();c.moveTo(32,y);c.lineTo(476,y);c.stroke();}
    c.fillStyle='#403c31';c.font='28px "Chalkboard SE", "Comic Sans MS", sans-serif';
    let row='',y=95;
    for(const character of text){
      if(y>408){row='…';y=432;break;}
      if(character==='\n' || c.measureText(row+character).width>436){c.fillText(row,38,y);y+=36;row='';}
      if(character!=='\n')row+=character;
    }
    c.fillText(row,38,y);
    c.fillStyle='#786842';c.font='18px sans-serif';c.fillText(noteDate(createdAt),38,486);
    const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;return map;
  },[text,createdAt,id]);
  useEffect(()=>()=>texture.dispose(),[texture]);
  return texture;
}
function WallNote({ note, api, onHover }) {
  const { invalidate } = useThree();
  const bounds = useThree(state=>noteBoundsForWidth(state.size.width));
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);
  const mesh = useRef(null);
  const texture = useNoteTexture(note.text,note.createdAt,note.id);
  const wall = useMemo(()=>new Plane(new Vector3(0,0,1),3.075),[]);
  const point = useMemo(()=>new Vector3(),[]);
  return <InteractiveObject moving={dragging} label={note.canEdit ? "Your note · drag to move, tap to edit" : "Visitor note · tap to read"} onHover={onHover} onFocus={()=>api.edit(note)}>
    <mesh ref={mesh} position={[note.x,note.y,-3.075]}
      onPointerDown={event=>{
        if(api.placing || api.busy || event.button!==0)return;
        event.stopPropagation();
        if(!event.ray.intersectPlane(wall,point))return;
        drag.current={id:event.pointerId,dx:note.x-point.x,dy:note.y-point.y,x:event.clientX,y:event.clientY,moved:false};
        if(note.canEdit)setDragging(true);
        api.setDragging(true);event.target.setPointerCapture(event.pointerId);
      }}
      onPointerMove={event=>{
        const gesture=drag.current;if(!gesture || event.pointerId!==gesture.id)return;
        event.stopPropagation();
        if(Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>5)gesture.moved=true;
        if(note.canEdit && gesture.moved && event.ray.intersectPlane(wall,point)){
          const position = clampNotePosition(point.x+gesture.dx, point.y+gesture.dy, bounds);
          mesh.current.position.set(position.x,position.y,-3.075);
          invalidate();
        }
      }}
      onPointerUp={event=>{
        const gesture=drag.current;if(!gesture)return;event.stopPropagation();
        if(gesture.moved && note.canEdit){
          const {x,y}=mesh.current.position;
          mesh.current.position.set(note.x,note.y,-3.075);invalidate();
          api.move(note.id,x,y);
        } else if(!gesture.moved)api.edit(note);
        drag.current=null;setDragging(false);api.setDragging(false);event.target.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={event=>{drag.current=null;setDragging(false);api.setDragging(false);mesh.current.position.set(note.x,note.y,-3.075);event.target.releasePointerCapture(event.pointerId);}}
      onClick={event=>event.stopPropagation()}>
      <planeGeometry args={[.72,.72]}/><meshStandardMaterial map={texture} roughness={.95} polygonOffset polygonOffsetFactor={-1}/>
    </mesh>
  </InteractiveObject>;
}
function FlyingNote({ api, reduced, placement }) {
  const mesh=useRef(null), motion=useRef({
    elapsed:0,
    target:new Vector3(1.8,2.8,-2.6),
    travelFrom:new Vector3(placement.x,placement.y+.853,placement.z+.25),
    paste:null,
  });
  const {invalidate}=useThree();
  const bounds=useThree(state=>noteBoundsForWidth(state.size.width));
  const area=notePlacementRect(bounds);
  const texture=useNoteTexture(api.placing.text,undefined,api.placing.id);
  const placeRef=useRef(api.place);placeRef.current=api.place;
  useEffect(()=>{invalidate();},[invalidate]);
  useEffect(()=>{if(api.error){motion.current.paste=null;motion.current.target.z=-2.6;invalidate();}},[api.error,invalidate]);
  useFrame((state,delta)=>{
    if(!mesh.current)return;
    const m=motion.current;m.elapsed+=Math.min(delta,.05);
    const t=reduced?1:Math.min(1,m.elapsed/1.5);
    if(t<.43){
      const lift=t/.43;
      mesh.current.position.set(placement.x,placement.y+.053+lift*.8,placement.z+lift*.25);
      mesh.current.rotation.set(-Math.PI/2+lift*.5,0,-lift*.13);
    }else if(t<1){
      const travel=(t-.43)/.57,ease=travel*travel*(3-2*travel);
      mesh.current.position.lerpVectors(m.travelFrom,m.target,ease);
      mesh.current.rotation.set((-Math.PI/2+.5)*(1-ease),0,-.13*(1-ease));
    }else if(m.paste){
      m.paste.elapsed+=Math.min(delta,.05);
      const p=reduced?1:Math.min(1,m.paste.elapsed/.5),ease=p*p*(3-2*p);
      mesh.current.position.lerpVectors(m.paste.from,m.paste.to,ease);
      mesh.current.rotation.set(0,0,Math.sin(p*Math.PI)*.06);
      if(p===1 && !m.paste.sent){m.paste.sent=true;placeRef.current(m.paste.to.x,m.paste.to.y);}
    }else{mesh.current.position.lerp(m.target,reduced?1:.2);mesh.current.rotation.set(0,0,0);}
    const positions=mesh.current.geometry.attributes.position;
    for(let i=0;i<positions.count;i++)positions.setZ(i,Math.sin((positions.getY(i)+.36)/.72*Math.PI)*.085*(1-t));
    positions.needsUpdate=true;
    if(t<1 || (m.paste&&!m.paste.sent) || mesh.current.position.distanceTo(m.target)>.002 && !m.paste)state.invalidate();
  });
  const target=event=>{const position=clampNotePosition(event.point.x,event.point.y,bounds);return new Vector3(position.x,position.y,-2.6);};
  return <>
    <mesh ref={mesh} position={[placement.x,placement.y+.053,placement.z]} rotation={[-Math.PI/2,placement.rotation*Math.PI/180,0]} raycast={()=>null}>
      <planeGeometry args={[.72,.72,12,12]}/><meshStandardMaterial map={texture} side={DoubleSide} roughness={.95}/>
    </mesh>
    <mesh position={[area.x,area.y,-3.06]} onPointerMove={event=>{event.stopPropagation();if(!motion.current.paste){motion.current.target.copy(target(event));invalidate();}}}
      onClick={event=>{
        event.stopPropagation();const m=motion.current;
        if(event.delta>5 || api.busy || m.paste || (!reduced&&m.elapsed<1.5))return;
        const to=target(event);to.z=-3.07;m.paste={elapsed:0,from:mesh.current.position.clone(),to,sent:false};invalidate();
      }}>
      <planeGeometry args={[area.width,area.height]}/><meshBasicMaterial color="#e8cc78" transparent opacity={.1} depthWrite={false}/>
    </mesh>
  </>;
}
export default function StickyNotes({ api, onHover, reduced, placement=DEFAULT_PROP_PLACEMENT.stickyNote }) {
  return <group>
    <InteractiveObject label="Sticky notes · leave a message" onHover={onHover} onFocus={()=>api.edit()}>
      <group position={[placement.x,placement.y,placement.z]} rotation={[0,placement.rotation*Math.PI/180,0]} scale={placement.scale} onClick={event=>{event.stopPropagation();if(event.delta<=5)api.edit();}}>
        <mesh castShadow><boxGeometry args={[.72,.1,.72]}/><meshStandardMaterial color="#efd67f" roughness={.95}/></mesh>
        <mesh position={[0,.052,-.22]} rotation={[-Math.PI/2,0,0]}><planeGeometry args={[.72,.15]}/><meshStandardMaterial color="#d9ba61"/></mesh>
      </group>
    </InteractiveObject>
    {api.notes.map(note=><WallNote key={note.id} note={note} api={api} onHover={onHover}/>)}
    {api.placing && <FlyingNote key={api.placing.id} api={api} reduced={reduced} placement={placement}/>}
  </group>;
}
