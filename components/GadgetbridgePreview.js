// Renders the simplified animated SVG preview for the Gadgetbridge fork project card.
// Matches the minimal style of the other project cards, with light (/simple) and dark (/after-hours) themes.
import styles from '../styles/GadgetbridgePreview.module.css';

const PALETTES = {
  dark: {
    bg: '#161f24',
    border: '#2c3a42',
    surface: '#10181c',
    surfaceBorder: '#31444e',
    bar: '#465863',
    text: '#cde5dc',
    muted: '#8faeac',
    green: '#3aab7c',
    amber: '#eac595',
    coral: '#dd775b',
    badgeBg: '#3a1c17',
    fab: '#d9481f',
    chipBg: '#1b262c',
  },
  light: {
    bg: '#eef0e7',
    border: '#cfd5c7',
    surface: '#fbfaf5',
    surfaceBorder: '#c2c9ba',
    bar: '#aeb8a8',
    text: '#243c32',
    muted: '#5c6d63',
    green: '#2f7d57',
    amber: '#c98a1c',
    coral: '#c54322',
    badgeBg: '#f6dfd6',
    fab: '#c54322',
    chipBg: '#f5f6f0',
  },
};

export default function GadgetbridgePreview({ theme = 'dark' }) {
  const c = PALETTES[theme] || PALETTES.dark;

  return (
    <svg viewBox="0 0 220 76" fill="none" role="presentation" aria-hidden="true">
      {/* Outer card backdrop */}
      <rect x="2" y="2" width="216" height="72" rx="6" fill={c.bg} stroke={c.border} />

      {/* Minimal phone card (Gadgetbridge Nightly reference) */}
      <rect x="14" y="8" width="66" height="60" rx="5" fill={c.surface} stroke={c.surfaceBorder} />
      <line x1="20" y1="15" x2="26" y2="15" stroke={c.muted} strokeWidth="1.2" strokeLinecap="round" />
      <line x1="20" y1="18" x2="26" y2="18" stroke={c.muted} strokeWidth="1.2" strokeLinecap="round" />
      <rect x="30" y="14.5" width="32" height="3.5" rx="1.5" fill={c.text} fillOpacity="0.85" />

      {/* Watch row 1 (Smartwatch SK + mini step ring) */}
      <rect x="19" y="23" width="56" height="17" rx="3" fill={c.chipBg} stroke={c.border} />
      <rect x="22.5" y="26.5" width="10" height="10" rx="2.5" fill={c.badgeBg} />
      <circle cx="27.5" cy="31.5" r="2.5" stroke={c.coral} strokeWidth="1.1" />
      <circle className={styles.dot} cx="37" cy="29" r="1.5" fill={c.green} />
      <rect x="40.5" y="27.6" width="18" height="2.8" rx="1.4" fill={c.bar} />
      <rect x="36" y="33.2" width="16" height="2.4" rx="1.2" fill={c.muted} fillOpacity="0.55" />
      <circle cx="66" cy="31.5" r="4.5" stroke={c.border} strokeWidth="1.6" />
      <circle
        className={styles.gaugeArc}
        cx="66"
        cy="31.5"
        r="4.5"
        stroke={c.coral}
        strokeWidth="1.6"
        strokeDasharray="28.3"
        strokeDashoffset="16"
        strokeLinecap="round"
        transform="rotate(-90 66 31.5)"
      />

      {/* Watch row 2 (WAVECALL2) */}
      <rect x="19" y="43.5" width="56" height="13.5" rx="3" fill={c.chipBg} stroke={c.border} />
      <rect x="22.5" y="46.2" width="8" height="8" rx="2" fill={c.badgeBg} />
      <ellipse cx="26.5" cy="50.2" rx="1.5" ry="2.4" transform="rotate(24 26.5 50.2)" stroke={c.coral} strokeWidth="1" />
      <circle className={styles.dotDelay} cx="35.5" cy="50.2" r="1.5" fill={c.green} />
      <rect x="39" y="48.8" width="24" height="2.8" rx="1.4" fill={c.bar} />

      {/* Tiny orange + FAB */}
      <rect x="68" y="54" width="9" height="9" rx="2.5" fill={c.fab} />
      <line x1="72.5" y1="56.4" x2="72.5" y2="60.6" stroke="#fbfaf5" strokeWidth="1.2" strokeLinecap="round" />
      <line x1="70.4" y1="58.5" x2="74.6" y2="58.5" stroke="#fbfaf5" strokeWidth="1.2" strokeLinecap="round" />

      {/* Clean BLE link + packet dot */}
      <line className={styles.bleLine} x1="84" y1="38" x2="112" y2="38" stroke={c.green} strokeWidth="1.2" />
      <circle className={styles.blePacket} cx="84" cy="38" r="1.8" fill={c.amber} />
      <text x="98" y="31" textAnchor="middle" fill={c.muted} fontSize="6" fontFamily="monospace">BLE</text>

      {/* 3 clean smartwatch badges (boAt, Fire-Boltt, Smartwatch SK) */}
      <rect x="116" y="13" width="90" height="13" rx="3.5" fill={c.surface} stroke={c.border} />
      <circle cx="125" cy="19.5" r="2.6" fill={c.coral} />
      <rect className={styles.chipBar} x="132" y="17.5" width="46" height="4" rx="2" fill={c.coral} fillOpacity="0.45" />
      <text x="200" y="21.5" textAnchor="end" fill={c.muted} fontSize="5.2" fontFamily="monospace">boAt</text>

      <rect x="116" y="31.5" width="90" height="13" rx="3.5" fill={c.surface} stroke={c.border} />
      <circle cx="125" cy="38" r="2.6" fill={c.amber} />
      <rect className={`${styles.chipBar} ${styles.chipBarTwo}`} x="132" y="36" width="38" height="4" rx="2" fill={c.amber} fillOpacity="0.45" />
      <text x="200" y="40" textAnchor="end" fill={c.muted} fontSize="5.2" fontFamily="monospace">Fire-Boltt</text>

      <rect x="116" y="50" width="90" height="13" rx="3.5" fill={c.surface} stroke={c.border} />
      <circle cx="125" cy="56.5" r="2.6" fill={c.green} />
      <rect className={`${styles.chipBar} ${styles.chipBarThree}`} x="132" y="54.5" width="42" height="4" rx="2" fill={c.green} fillOpacity="0.45" />
      <text x="200" y="58.5" textAnchor="end" fill={c.muted} fontSize="5.2" fontFamily="monospace">SK</text>
    </svg>
  );
}
