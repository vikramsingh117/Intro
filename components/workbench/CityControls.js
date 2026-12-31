// Exposes grouped city, camera, fog, lighting, streetlight, and per-track tuning controls for CityStudio.
// Settings can be reset or copied as JSON without persisting temporary editor values into the production room.
import { useState } from 'react';
import { DEFAULT_CITY_SETTINGS, DEFAULT_STREETLIGHT, DEFAULT_TRACK } from './citySettings';
import styles from '../../styles/CityControls.module.css';

const groups = [
  ['Base clouds', [['fogHeight','Height above base',-2,10,.1],['fogThickness','Thickness',1,12,.1],['fogSpread','Spread',30,160,1],['fogDensity','Density',0,2,.05]]],
  ['City placement', [['x','Position X',-30,30,.1],['y','Position Y / city height',-20,20,.1],['z','Position Z',-45,-4,.1],['scale','Overall scale',.1,3,.05],['heightScale','Building height',.35,2.5,.05],['rotation','Y rotation',-180,180,1],['tilt','Tilt / angle',-25,25,.5]]],
  ['Camera / view', [['cameraX','Camera X',-15,15,.1],['cameraY','Camera Y',-3,15,.1],['cameraZ','Camera Z',-15,8,.1],['targetX','Look at X',-30,30,.1],['targetY','Look at Y',-20,20,.1],['targetZ','Look at Z',-45,-4,.1],['fov','Field of view',25,80,1]]],
  ['Lighting / effects', [['exposure','Brightness',.1,2.5,.05],['ambient','Ambient fill',0,2,.05],['warm','Warm light',0,100,1],['cool','Cool light',0,100,1],['shadows','Shadow strength',0,1,.05],['glow','Glow',0,2.5,.05],['emissive','Window lights',0,6,.1]]],
];

const streetlightSliders = [
  ['x','Position X',-15,15,.05],['z','Position Z',-15,15,.05],['y','Base offset Y',-2,4,.05],
  ['rotation','Rotation Y (deg)',-180,180,1],['tilt','Head / cone tilt (deg)',-45,45,1],
  ['height','Lamp height',-.5,3,.05],['poleScale','Pole size',.4,3,.05],
  ['light','Light intensity',0,12,.2],['distance','Light range',1,15,.25],
  ['glow','Bulb / halo glow',0,3,.05],['fogGlow','Fog illumination',0,3,.05],['coneSpread','Cone / mist spread',.3,2.5,.05],
];

const trackSliders = [
  ['trackSegments','Track segments',1,12,1],
  ['x','Track X',-20,20,.1],['y','Track Y (above fog)',-4,10,.05],['z','Track Z',-20,20,.1],
  ['rotation','Track rotation (deg)',-180,180,1],['bend','Track bend (deg)',-180,180,2],
  ['scale','Scale',.02,.4,.005],['trackHeight','Track height',0,5,.05],
  ['speed','Train speed',0,15,.25],['offset','Start offset',-1,1,.05],
  ['emissive','Train glow',0,4,.1],
  ['light','Building light',0,15,.2],['lightDistance','Light range',1,18,.25],
  ['headlight','Headlights',0,4,.05],
  ['color','Train color','color'],['trackColor','Track color','color'],['glowColor','Glow / light color','color'],
];

const cloneList = list => (list || []).map(item => ({ ...item }));

function renderControlField([key, label, min, max, step], source, fallback, onUpdate) {
  const current = source[key] ?? fallback[key] ?? (min === 'color' ? '#ffffff' : 0);
  if (min === 'color') {
    return <label key={key}><span>{label}<output>{current}</output><input type="color" value={current} onChange={event => onUpdate(key, event.target.value)} /></span></label>;
  }
  const decimals = step < .01 ? 3 : 2;
  return <label key={key}><span>{label}<output>{Number.isInteger(step) ? current : current.toFixed(decimals)}</output></span><input type="range" min={min} max={max} step={step} value={current} onChange={event => onUpdate(key, Number(event.target.value))} /></label>;
}

function CollectionSection({ label, propKey, defaultItem, sliders, maxCount, offsetStep, value, onChange, selectedIndex, onSelect }) {
  const items = value[propKey] || [];
  const activeIndex = items.length ? Math.min(selectedIndex, items.length - 1) : -1;
  const activeItem = activeIndex >= 0 ? items[activeIndex] : null;
  const setCount = nextCount => {
    const targetCount = Math.max(0, Math.min(maxCount, Math.round(nextCount)));
    onChange(prev => {
      const current = cloneList(prev[propKey]);
      while (current.length < targetCount) {
        const seed = current[activeIndex] || current[current.length - 1] || defaultItem;
        current.push({ ...seed, x: +(seed.x + (current.length ? offsetStep : 0)).toFixed(2) });
      }
      if (current.length > targetCount) current.length = targetCount;
      return { ...prev, [propKey]: current };
    });
    if (targetCount > 0 && selectedIndex >= targetCount) onSelect(targetCount - 1);
  };
  const addItem = () => {
    const nextIndex = items.length;
    setCount(nextIndex + 1);
    onSelect(nextIndex);
  };
  const removeActive = () => {
    if (activeIndex < 0) return;
    onChange(prev => ({
      ...prev,
      [propKey]: (prev[propKey] || []).filter((_, index) => index !== activeIndex),
    }));
    onSelect(Math.max(0, activeIndex - 1));
  };
  const updateActive = (key, nextValue) => {
    if (activeIndex < 0) return;
    onChange(prev => ({
      ...prev,
      [propKey]: (prev[propKey] || []).map((item, index) => index === activeIndex ? { ...item, [key]: nextValue } : item),
    }));
  };
  return <details>
    <summary>{label} ({items.length})</summary>
    <label><span>Count<output>{items.length}</output></span><input type="range" min={0} max={maxCount} step={1} value={items.length} onChange={event => setCount(Number(event.target.value))} /></label>
    <div className={styles.cityLightTabs}>
      {items.map((_, index) => <button key={index} type="button" aria-pressed={index === activeIndex} onClick={() => onSelect(index)}>#{index + 1}</button>)}
      {items.length < maxCount && <button type="button" onClick={addItem}>+ Add</button>}
      {activeItem && <button type="button" onClick={removeActive}>Remove</button>}
    </div>
    {activeItem && sliders.map(field => renderControlField(field, activeItem, defaultItem, updateActive))}
  </details>;
}

export default function CityControls({ value, onChange, title='City settings', copyValue=value, copyLabel='Copy settings', resetValue=DEFAULT_CITY_SETTINGS, resetLabel='Reset' }) {
  const [text,setText] = useState(''), [status,setStatus] = useState('');
  const [selectedLight,setSelectedLight] = useState(0), [selectedTrack,setSelectedTrack] = useState(0);
  const copy = async () => {
    const result=JSON.stringify(copyValue,null,2); setText(result);
    try { await navigator.clipboard.writeText(result); setStatus('Copied — paste these settings in chat.'); }
    catch { setStatus('Copy the settings below.'); }
  };
  const updateGlobal = (key, nextValue) => onChange(prev => ({ ...prev, [key]: nextValue }));
  return <details className={styles.cityControls} open>
    <summary>{title}</summary>
    {groups.map(([groupTitle,sliders])=><details key={groupTitle} open={groupTitle==='Base clouds'}>
      <summary>{groupTitle}</summary>
      {sliders.map(field => renderControlField(field, value, resetValue, updateGlobal))}
    </details>)}
    <CollectionSection label="Streetlights" propKey="streetlights" defaultItem={DEFAULT_STREETLIGHT} sliders={streetlightSliders}
      maxCount={12} offsetStep={.5} value={value} onChange={onChange} selectedIndex={selectedLight} onSelect={setSelectedLight} />
    <CollectionSection label="Tracks & trains" propKey="tracks" defaultItem={DEFAULT_TRACK} sliders={trackSliders}
      maxCount={6} offsetStep={1.2} value={value} onChange={onChange} selectedIndex={selectedTrack} onSelect={setSelectedTrack} />
    <div><button onClick={copy}>{copyLabel}</button><button onClick={()=>{onChange({...resetValue,streetlights:cloneList(resetValue.streetlights),tracks:cloneList(resetValue.tracks)});setSelectedLight(0);setSelectedTrack(0);setText('');setStatus('');}}>{resetLabel}</button></div>
    <p role="status">{status}</p>
    {text && <textarea aria-label="City settings to copy" readOnly value={text} onFocus={event=>event.target.select()}/>}
  </details>;
}
