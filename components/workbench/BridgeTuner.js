// Floating tuner overlay for positioning, scaling, rotating, and illuminating the window bridge model.
import { useState } from 'react';
import { DEFAULT_BRIDGE_SETTINGS } from './DistantBridge';

const PANEL_STYLE = {
  position: 'fixed',
  left: '16px',
  bottom: '16px',
  zIndex: 45,
  width: '280px',
  maxHeight: '72vh',
  overflowY: 'auto',
  background: 'rgba(10, 14, 22, 0.86)',
  backdropFilter: 'blur(10px)',
  border: '1px solid rgba(255, 255, 255, 0.14)',
  borderRadius: '10px',
  padding: '10px 12px',
  color: '#e6edf6',
  fontSize: '11px',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
  pointerEvents: 'auto',
};

const ROW_STYLE = {
  display: 'grid',
  gridTemplateColumns: '82px 1fr 48px',
  alignItems: 'center',
  gap: '6px',
  marginBottom: '5px',
};

const SECTION_STYLE = {
  marginTop: '8px',
  marginBottom: '4px',
  paddingTop: '6px',
  borderTop: '1px solid rgba(255, 255, 255, 0.1)',
  color: '#9fb4cf',
  fontSize: '10px',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
};

const BTN_STYLE = {
  background: 'rgba(255, 255, 255, 0.08)',
  border: '1px solid rgba(255, 255, 255, 0.16)',
  color: '#e6edf6',
  borderRadius: '5px',
  padding: '3px 7px',
  fontSize: '10px',
  cursor: 'pointer',
};

function SliderRow({ label, value, min, max, step, unit = '', onChange }) {
  return (
    <label style={ROW_STYLE}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: '100%', accentColor: '#ffbe68', cursor: 'pointer' }}
      />
      <span style={{ textAlign: 'right', color: '#cfd9e8' }}>
        {Number(value).toFixed(step >= 1 ? 0 : step >= 0.1 ? 1 : 2)}{unit}
      </span>
    </label>
  );
}

export default function BridgeTuner({ value, onChange }) {
  const [collapsed, setCollapsed] = useState(false);
  const [copied, setCopied] = useState(false);

  const val = { ...DEFAULT_BRIDGE_SETTINGS, ...value };
  const set = (key, next) => onChange((prev) => ({ ...DEFAULT_BRIDGE_SETTINGS, ...prev, [key]: next }));

  const handleCopy = async () => {
    const summary = [
      `Visible: ${val.visible}`,
      `Position: X=${val.x}, Y=${val.y}, Z=${val.z}`,
      `Size: ${val.size}, Length: ${val.length}, Height: ${val.height}, Depth: ${val.depth}`,
      `Angle: Yaw=${val.rotY}°, Tilt=${val.rotX}°, Roll=${val.rotZ}°`,
      `Illumination: ${val.illumination}, Glow=${val.emissiveColor}, Tint=${val.tint}`,
      `Surface: Roughness=${val.roughness}, Metalness=${val.metalness}`,
      `Lightpoles: Glow=${val.poleLight}, Color=${val.poleColor}, Count=${val.poleCount}, Size=${val.poleSize}, Y=${val.poleY}, Z=${val.poleZ}, Span=${val.poleSpan}`,
      `Cars: Glow=${val.carLight}, Color=${val.carColor}, TailGlow=${val.tailLight}, TailColor=${val.tailColor}, Count=${val.carCount}, Speed=${val.carSpeed}, Size=${val.carSize}, Y=${val.carY}, LaneZ=${val.carLaneZ}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  if (collapsed) {
    return (
      <div
        style={{ ...PANEL_STYLE, width: 'auto', padding: '6px 10px' }}
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <strong style={{ fontSize: '11px' }}>Bridge</strong>
          <button type="button" style={BTN_STYLE} onClick={() => setCollapsed(false)}>Show</button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={PANEL_STYLE}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
        <strong style={{ fontSize: '12px' }}>Bridge Tuner</strong>
        <div style={{ display: 'flex', gap: '4px' }}>
          <button type="button" style={BTN_STYLE} onClick={handleCopy}>{copied ? 'Copied' : 'Copy'}</button>
          <button type="button" style={BTN_STYLE} onClick={() => onChange({ ...DEFAULT_BRIDGE_SETTINGS })}>Reset</button>
          <button type="button" style={BTN_STYLE} onClick={() => setCollapsed(true)}>Hide</button>
        </div>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={value.visible !== false}
          onChange={(e) => set('visible', e.target.checked)}
        />
        <span>Show Bridge</span>
      </label>

      <div style={SECTION_STYLE}>Illumination &amp; Surface</div>
      <SliderRow label="Illumination" value={value.illumination} min={0} max={4} step={0.05} onChange={(v) => set('illumination', v)} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>Glow</span>
          <input type="color" value={value.emissiveColor} onChange={(e) => set('emissiveColor', e.target.value)} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>Tint</span>
          <input type="color" value={value.tint} onChange={(e) => set('tint', e.target.value)} />
        </label>
      </div>
      <SliderRow label="Roughness" value={value.roughness} min={0} max={1} step={0.05} onChange={(v) => set('roughness', v)} />
      <SliderRow label="Metalness" value={value.metalness} min={0} max={1} step={0.05} onChange={(v) => set('metalness', v)} />

      <div style={SECTION_STYLE}>Lightpoles</div>
      <SliderRow label="Pole Glow" value={value.poleLight} min={0} max={3} step={0.05} onChange={(v) => set('poleLight', v)} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>Pole Color</span>
          <input type="color" value={value.poleColor} onChange={(e) => set('poleColor', e.target.value)} />
        </label>
      </div>
      <SliderRow label="Pole Count" value={value.poleCount} min={2} max={40} step={1} onChange={(v) => set('poleCount', v)} />
      <SliderRow label="Pole Size" value={value.poleSize} min={0.1} max={2.5} step={0.05} onChange={(v) => set('poleSize', v)} />
      <SliderRow label="Pole Y" value={value.poleY} min={-0.5} max={0.8} step={0.01} onChange={(v) => set('poleY', v)} />
      <SliderRow label="Pole Z" value={value.poleZ} min={0} max={0.6} step={0.01} onChange={(v) => set('poleZ', v)} />
      <SliderRow label="Pole Span" value={value.poleSpan} min={1} max={10} step={0.2} onChange={(v) => set('poleSpan', v)} />

      <div style={SECTION_STYLE}>Cars &amp; Lights</div>
      <SliderRow label="Head Glow" value={val.carLight} min={0} max={4} step={0.05} onChange={(v) => set('carLight', v)} />
      <SliderRow label="Tail Glow" value={val.tailLight} min={0} max={4} step={0.05} onChange={(v) => set('tailLight', v)} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '5px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>Head</span>
          <input type="color" value={val.carColor} onChange={(e) => set('carColor', e.target.value)} />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>Tail</span>
          <input type="color" value={val.tailColor} onChange={(e) => set('tailColor', e.target.value)} />
        </label>
      </div>
      <SliderRow label="Car Count" value={val.carCount} min={2} max={24} step={1} onChange={(v) => set('carCount', v)} />
      <SliderRow label="Car Speed" value={val.carSpeed} min={0} max={4} step={0.1} onChange={(v) => set('carSpeed', v)} />
      <SliderRow label="Car Size" value={val.carSize} min={0.2} max={3} step={0.05} onChange={(v) => set('carSize', v)} />
      <SliderRow label="Car Y" value={val.carY} min={-0.5} max={0.8} step={0.01} onChange={(v) => set('carY', v)} />
      <SliderRow label="Lane Z" value={val.carLaneZ} min={0} max={0.5} step={0.005} onChange={(v) => set('carLaneZ', v)} />

      <div style={SECTION_STYLE}>Size &amp; Proportions</div>
      <SliderRow label="Size" value={value.size} min={0.1} max={4} step={0.05} onChange={(v) => set('size', v)} />
      <SliderRow label="Length" value={value.length} min={0.2} max={4} step={0.05} onChange={(v) => set('length', v)} />
      <SliderRow label="Height" value={value.height} min={0.2} max={4} step={0.05} onChange={(v) => set('height', v)} />
      <SliderRow label="Depth" value={value.depth} min={0.2} max={4} step={0.05} onChange={(v) => set('depth', v)} />

      <div style={SECTION_STYLE}>Position</div>
      <SliderRow label="Pos X" value={value.x} min={-40} max={40} step={0.25} onChange={(v) => set('x', v)} />
      <SliderRow label="Pos Y" value={value.y} min={-20} max={20} step={0.25} onChange={(v) => set('y', v)} />
      <SliderRow label="Pos Z" value={value.z} min={-50} max={15} step={0.25} onChange={(v) => set('z', v)} />

      <div style={SECTION_STYLE}>Angle</div>
      <SliderRow label="Yaw (Y)" value={value.rotY} min={-180} max={180} step={1} unit="°" onChange={(v) => set('rotY', v)} />
      <SliderRow label="Tilt (X)" value={value.rotX} min={-45} max={45} step={0.5} unit="°" onChange={(v) => set('rotX', v)} />
      <SliderRow label="Roll (Z)" value={value.rotZ} min={-45} max={45} step={0.5} unit="°" onChange={(v) => set('rotZ', v)} />
    </div>
  );
}
