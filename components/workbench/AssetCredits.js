// Lists third-party room assets, authors, licenses, and the portfolio-specific transformations applied to them.
// FireflyCredit is exported separately because its attribution accompanies the animated swarm description elsewhere.
import styles from '../../styles/Workbench.module.css';

const ASSET_CREDITS = [
  {
    name: 'Basketball Hoop',
    url: 'https://sketchfab.com/3d-models/basketball-hoop-d5e0f44a6ddd4bb792ec085110f99f28',
    author: 'President1990',
    authorUrl: 'https://sketchfab.com/President1990',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Scaled and mounted on a custom backboard, with paper-ball collision and scoring.',
  },
  {
    name: 'Paper Ball (HN Renovated/Hello Neighbor Renovate)',
    url: 'https://sketchfab.com/3d-models/paper-ball-hn-renovatedhello-neighbor-renovate-f797c9190a0548c980ce360e6edfebc3',
    author: 'TheodorePeterson',
    authorUrl: 'https://sketchfab.com/FamilyMasters246',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Original geometry and textures retained; centered, scaled, and animated with throwing physics.',
  },
  {
    name: 'Bar Ceiling Light - 2048px²',
    url: 'https://sketchfab.com/3d-models/bar-ceiling-light-2048px2-2ba27702aabe4d37822956a2b7bf43d8',
    author: 'Mark Peters',
    authorUrl: 'https://sketchfab.com/mark-peters',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Scaled and positioned, with extended suspension, adjusted bulb material, and toggleable illumination.',
  },
  {
    name: 'Rhyzome Plant',
    url: 'https://sketchfab.com/3d-models/rhyzome-plant-7191a1b935ac452987866573713e4da5',
    author: 'Blizzy',
    authorUrl: 'https://sketchfab.com/jeffbas',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Scaled and positioned beside the desk.',
  },
  {
    name: 'Keyboard',
    url: 'https://sketchfab.com/3d-models/keyboard-cc7e7ed38d9a469ea499893295bc767a',
    author: 'thethieme',
    authorUrl: 'https://sketchfab.com/thethieme',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    licensedWord: true,
    external: true,
    notes: 'Scaled and positioned for this scene; original geometry and textures retained.',
  },
  {
    name: 'Low Poly Night City Building Skyline',
    url: 'https://sketchfab.com/3d-models/low-poly-night-city-building-skyline-b0035b8713b048bb8ddf311ee67c28c8',
    author: '99.Miles',
    authorUrl: 'https://sketchfab.com/99.Miles',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Scaled and positioned; lighting and emission adjusted.',
  },
  {
    name: 'Rustic chair',
    url: 'https://sketchfab.com/3d-models/rustic-chair-77afa26a76614fc2b8ed845024af0b58',
    author: 'Araon',
    authorUrl: 'https://sketchfab.com/araon',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Scaled, rotated, and materials adapted.',
  },
  {
    name: 'Iskra-Unitra RM 312 Radio',
    url: 'https://sketchfab.com/3d-models/iskra-unitra-rm-312-radio-384de87761704f848127e8b4460c97e3',
    author: 'thecalcman',
    authorUrl: 'https://sketchfab.com/calcman',
    license: 'Sketchfab Standard License',
    licenseUrl: 'https://sketchfab.com/licenses',
    notes: 'Scaled and positioned.',
  },
  {
    name: 'Lowpoly AC-130',
    url: 'https://sketchfab.com/3d-models/lowpoly-ac-130-63238efa8edd4c5ca518cf8fa7f49747',
    author: 'SIpriv',
    authorUrl: 'https://sketchfab.com/S1Priv',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Scaled and animated along a custom flyby path, with added navigation lights and material fill.',
  },
  {
    name: 'Superconductor train concept WIP',
    url: 'https://sketchfab.com/3d-models/superconductor-train-concept-wip-7ZA2tOVNoMbYbll27zJ0RWsMdxC',
    author: '3DHaupt',
    authorUrl: 'https://sketchfab.com/dennish2010',
    license: 'CC BY-NC 4.0',
    licenseUrl: 'http://creativecommons.org/licenses/by-nc/4.0/',
    notes: 'Separated track and train meshes, tiled track segments, and animated along the city viaduct.',
  },
  {
    name: 'Pascal',
    url: 'https://sketchfab.com/3d-models/pascal-bc8582ae72e24ae6a30816ea452f50a0',
    author: 'Nordban',
    authorUrl: 'https://sketchfab.com/Nordban',
    license: 'CC BY-NC 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-nc/4.0/',
    licensedWord: true,
    notes: 'Textures resized and compressed; scaled and positioned beside the lamp.',
  },
  {
    name: 'Wooden stool',
    url: 'https://sketchfab.com/3d-models/wooden-stool-79847abac75a4211a4f072c45516fbea',
    author: 'diana_ver',
    authorUrl: 'https://sketchfab.com/diana_ver',
    license: 'CC BY 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    notes: 'Textures resized and compressed; scaled and positioned.',
  },
];

export function FireflyCredit() {
  return (
    <p>
      <a href="https://sketchfab.com/3d-models/lowpoly-firefly-5effa6605b5545f2915da8b8fff8fa48">
        Lowpoly Firefly
      </a>{' '}
      by <a href="https://sketchfab.com/caledhril_01">Caledhril</a>,{' '}
      <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Rigged flight animation, emissive glow,
      and a custom looping swarm path.
    </p>
  );
}

export default function AssetCredits() {
  return (
    <div className={styles.windowContent}>
      <h2>Asset credits</h2>
      {ASSET_CREDITS.map((credit) => {
        const linkProps = credit.external ? { target: '_blank', rel: 'noreferrer' } : {};
        return (
          <p key={credit.name}>
            <a href={credit.url} {...linkProps}>{credit.name}</a> by{' '}
            <a href={credit.authorUrl} {...linkProps}>{credit.author}</a>,{' '}
            {credit.licensedWord ? 'licensed under ' : ''}
            <a href={credit.licenseUrl} {...linkProps}>{credit.license}</a>. {credit.notes}
          </p>
        );
      })}
      <p>Monitor: Kenney (CC0). Desk lamp: Grab3D (CC0).</p>
    </div>
  );
}
