// Procedural multi-part vehicle geometries with separate painted body, true-color trim/interior,
// and translucent windshield/windows shared by DistantBridge and the /cars inspector.
import { BufferAttribute, Color, CylinderGeometry, ExtrudeGeometry, Shape } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function tintGeometry(geom, hex) {
  const g = geom.index ? geom.toNonIndexed() : geom;
  if (g !== geom) geom.dispose();
  const col = new Color(hex);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

function extrudeProfile(points, width, colorHex = '#ffffff', bevel = 0.003) {
  const shape = new Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();
  const geom = new ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 4,
  });
  geom.translate(0, 0, -width * 0.5);
  return tintGeometry(geom, colorHex);
}

function makeBox(w, h, d, x, y, z, colorHex = '#ffffff') {
  const s = new Shape();
  s.moveTo(-w * 0.5, -h * 0.5);
  s.lineTo(w * 0.5, -h * 0.5);
  s.lineTo(w * 0.5, h * 0.5);
  s.lineTo(-w * 0.5, h * 0.5);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(x, y, z - d * 0.5);
  return tintGeometry(g, colorHex);
}

function taperGeometry(geom, {
  beltY = 0.032,
  topY = 0.056,
  roofNarrow = 0.24,
  noseStart = 0.055,
  frontTip = 0.105,
  noseNarrow = 0.15,
  tailStart = -0.055,
  rearTip = -0.105,
  tailNarrow = 0.12,
} = {}) {
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);

    let scaleZ = 1;
    if (y > beltY && topY > beltY) {
      const ty = Math.min(1, Math.max(0, (y - beltY) / (topY - beltY)));
      scaleZ *= 1 - ty * roofNarrow;
    }
    if (x > noseStart && frontTip > noseStart) {
      const tn = Math.min(1, Math.max(0, (x - noseStart) / (frontTip - noseStart)));
      scaleZ *= 1 - tn * tn * noseNarrow;
    } else if (x < tailStart && tailStart > rearTip) {
      const tt = Math.min(1, Math.max(0, (tailStart - x) / (tailStart - rearTip)));
      scaleZ *= 1 - tt * tt * tailNarrow;
    }

    z *= scaleZ;
    pos.setZ(i, z);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

function makeWheelSet(frontX, rearX, halfTrackZ, radius = 0.011, width = 0.008) {
  const positions = [
    [frontX, radius, halfTrackZ],
    [frontX, radius, -halfTrackZ],
    [rearX, radius, halfTrackZ],
    [rearX, radius, -halfTrackZ],
  ];
  const parts = [];
  positions.forEach(([wx, wy, wz]) => {
    const tire = new CylinderGeometry(radius, radius, width, 18);
    tire.rotateX(Math.PI / 2);
    tire.translate(wx, wy, wz);
    parts.push(tintGeometry(tire, '#111419'));

    const sidewall = new CylinderGeometry(radius * 0.82, radius * 0.82, width + 0.0008, 16);
    sidewall.rotateX(Math.PI / 2);
    sidewall.translate(wx, wy, wz);
    parts.push(tintGeometry(sidewall, '#222730'));

    // Outer metallic rim lip + dark recessed brake rotor cavity
    const rim = new CylinderGeometry(radius * 0.63, radius * 0.63, width + 0.0014, 14);
    rim.rotateX(Math.PI / 2);
    rim.translate(wx, wy, wz);
    parts.push(tintGeometry(rim, '#9aa6b5'));

    const brakeCavity = new CylinderGeometry(radius * 0.54, radius * 0.54, width + 0.0018, 12);
    brakeCavity.rotateX(Math.PI / 2);
    brakeCavity.translate(wx, wy, wz);
    parts.push(tintGeometry(brakeCavity, '#181d25'));

    // 5-spoke alloy rim star
    for (let s = 0; s < 5; s += 1) {
      const ang = (s * Math.PI * 2) / 5;
      const spoke = new CylinderGeometry(radius * 0.075, radius * 0.055, radius * 0.50, 6);
      spoke.translate(0, radius * 0.27, 0);
      spoke.rotateZ(ang);
      spoke.translate(wx, wy, wz);
      parts.push(tintGeometry(spoke, '#c2cddb'));
    }

    const hub = new CylinderGeometry(radius * 0.19, radius * 0.19, width + 0.0026, 10);
    hub.rotateX(Math.PI / 2);
    hub.translate(wx, wy, wz);
    parts.push(tintGeometry(hub, '#28303e'));
  });
  return parts;
}

function makeCabinInterior(seatXs, baseY, seatColor = '#4a382e', dashX = 0.028) {
  const parts = [];
  // Floor & center console
  parts.push(makeBox(0.095, 0.005, 0.036, seatXs[0] - 0.01, baseY, 0, '#181c23'));
  // Dashboard + steering wheel
  parts.push(makeBox(0.018, 0.012, 0.036, dashX, baseY + 0.010, 0, '#1e232c'));
  parts.push(makeBox(0.004, 0.009, 0.009, dashX - 0.010, baseY + 0.014, 0.010, '#2a303b'));
  // Seats with cushions, angled backrests, and headrests
  seatXs.forEach((sx) => {
    [-0.010, 0.010].forEach((sz) => {
      parts.push(makeBox(0.018, 0.006, 0.014, sx, baseY + 0.004, sz, seatColor));
      parts.push(makeBox(0.006, 0.016, 0.014, sx - 0.008, baseY + 0.013, sz, seatColor));
      parts.push(makeBox(0.005, 0.006, 0.009, sx - 0.009, baseY + 0.023, sz, '#2a221e'));
    });
  });
  return parts;
}

function makeVehicleDetails({
  frontX,
  rearX,
  lightY,
  spreadZ,
  mirrorX,
  mirrorY,
  mirrorZ,
  grilleY,
  grilleW = 0.024,
  bodyHalfW = 0.026,
  doorY = 0.024,
  doorH = 0.018,
  doorSeamXs = [],
  handleXs = [],
  wiperX = 0.044,
  wiperY = 0.036,
}) {
  const parts = [
    // Front grille + chrome bar + badge
    makeBox(0.005, 0.008, grilleW, frontX, grilleY, 0, '#171b22'),
    makeBox(0.006, 0.0022, grilleW * 0.85, frontX, grilleY + 0.001, 0, '#b8c4d4'),
    makeBox(0.0065, 0.0034, 0.0048, frontX + 0.0004, grilleY + 0.001, 0, '#eef3f9'),
    // Headlights + amber turn indicators
    makeBox(0.005, 0.0055, 0.010, frontX, lightY, spreadZ, '#ffffff'),
    makeBox(0.005, 0.0055, 0.010, frontX, lightY, -spreadZ, '#ffffff'),
    makeBox(0.005, 0.0045, 0.004, frontX, lightY, spreadZ + 0.006, '#e59424'),
    makeBox(0.005, 0.0045, 0.004, frontX, lightY, -(spreadZ + 0.006), '#e59424'),
    // Taillights
    makeBox(0.005, 0.005, 0.012, rearX, lightY + 0.002, spreadZ, '#d9302a'),
    makeBox(0.005, 0.005, 0.012, rearX, lightY + 0.002, -spreadZ, '#d9302a'),
    // Side mirrors
    makeBox(0.009, 0.0055, 0.008, mirrorX, mirrorY, mirrorZ, '#222833'),
    makeBox(0.009, 0.0055, 0.008, mirrorX, mirrorY, -mirrorZ, '#222833'),
    // License plates & rear chrome nameplate
    makeBox(0.004, 0.004, 0.013, frontX + 0.0005, grilleY - 0.0055, 0, '#e6ebf2'),
    makeBox(0.004, 0.0045, 0.014, rearX - 0.001, lightY - 0.004, 0, '#e6ebf2'),
    makeBox(0.0045, 0.0024, 0.011, rearX - 0.0008, lightY + 0.003, 0, '#cfd8e3'),
    // Dual windshield wipers
    makeBox(0.003, 0.0022, 0.014, wiperX, wiperY, 0.008, '#14171d'),
    makeBox(0.003, 0.0022, 0.014, wiperX, wiperY, -0.008, '#14171d'),
  ];

  doorSeamXs.forEach((sx) => {
    parts.push(makeBox(0.0022, doorH, 0.002, sx, doorY, bodyHalfW, '#171b22'));
    parts.push(makeBox(0.0022, doorH, 0.002, sx, doorY, -bodyHalfW, '#171b22'));
  });

  handleXs.forEach((hx) => {
    parts.push(makeBox(0.007, 0.0026, 0.0028, hx, doorY + doorH * 0.28, bodyHalfW + 0.0008, '#b8c4d4'));
    parts.push(makeBox(0.007, 0.0026, 0.0028, hx, doorY + doorH * 0.28, -(bodyHalfW + 0.0008), '#b8c4d4'));
  });

  return parts;
}

function makeBodySculpt({
  bodyLen = 0.16,
  halfW = 0.026,
  beltY = 0.028,
  skirtY = 0.014,
  hoodX = 0.068,
  hoodY = 0.033,
  rearX = -0.103,
  exhaustY = 0.012,
  wheelXs = [0.062, -0.062],
  wheelY = 0.015,
  archW = 0.028,
}) {
  const parts = [
    // Side beltline crease & lower rocker molding
    makeBox(bodyLen * 0.78, 0.0022, 0.0025, 0, beltY, halfW + 0.0005, '#252b36'),
    makeBox(bodyLen * 0.78, 0.0022, 0.0025, 0, beltY, -(halfW + 0.0005), '#252b36'),
    makeBox(bodyLen * 0.65, 0.0032, 0.003, 0, skirtY, halfW + 0.0004, '#171b22'),
    makeBox(bodyLen * 0.65, 0.0032, 0.003, 0, skirtY, -(halfW + 0.0004), '#171b22'),
    // Hood character ribs
    makeBox(0.042, 0.002, 0.0025, hoodX, hoodY, 0.011, '#262c36'),
    makeBox(0.042, 0.002, 0.0025, hoodX, hoodY, -0.011, '#262c36'),
    // Twin metallic exhaust tips
    makeBox(0.007, 0.004, 0.005, rearX - 0.001, exhaustY, halfW * 0.56, '#9aa6b5'),
    makeBox(0.007, 0.004, 0.005, rearX - 0.001, exhaustY, -halfW * 0.56, '#9aa6b5'),
  ];

  // Wheel arch fender trim
  wheelXs.forEach((wx) => {
    parts.push(makeBox(archW, 0.004, 0.004, wx, wheelY + 0.011, halfW + 0.0008, '#171b22'));
    parts.push(makeBox(archW, 0.004, 0.004, wx, wheelY + 0.011, -(halfW + 0.0008), '#171b22'));
  });

  return parts;
}

export function buildVehicleGeometries() {
  const trim = '#181c24';
  const chrome = '#b8c4d4';
  const secDark = '#232934';
  const secLight = '#cfd6e2';

  // 0: Sedan (tapered nose/tail + inward-leaning cabin + contrasting roof/rocker secondary)
  const sedanTaper = { beltY: 0.032, topY: 0.055, roofNarrow: 0.25, noseStart: 0.052, frontTip: 0.105, noseNarrow: 0.16, tailStart: -0.055, rearTip: -0.105, tailNarrow: 0.13 };
  const sedanBody = taperGeometry(mergeGeometries([
    extrudeProfile([
      [-0.101, 0.014], [0.101, 0.014], [0.103, 0.025], [0.092, 0.032],
      [0.044, 0.035], [-0.068, 0.035], [-0.098, 0.032], [-0.103, 0.021],
    ], 0.048, '#ffffff', 0.003),
    extrudeProfile([[0.014, 0.051], [-0.036, 0.051], [-0.038, 0.055], [0.015, 0.055]], 0.046, '#d8dfe8', 0.0015),
  ]), sedanTaper);
  const sedanTrim = mergeGeometries([
    taperGeometry(mergeGeometries([
      extrudeProfile([[-0.104, 0.008], [0.104, 0.008], [0.105, 0.015], [-0.105, 0.015]], 0.052, trim, 0.0015),
      makeBox(0.030, 0.002, 0.028, -0.012, 0.0555, 0, '#121822'),
      makeBox(0.005, 0.019, 0.004, 0.028, 0.043, 0.021, trim),
      makeBox(0.005, 0.019, 0.004, 0.028, 0.043, -0.021, trim),
      makeBox(0.005, 0.018, 0.004, -0.006, 0.043, 0.021, trim),
      makeBox(0.005, 0.018, 0.004, -0.006, 0.043, -0.021, trim),
      makeBox(0.006, 0.019, 0.004, -0.048, 0.043, 0.021, trim),
      makeBox(0.006, 0.019, 0.004, -0.048, 0.043, -0.021, trim),
      ...makeBodySculpt({ bodyLen: 0.19, halfW: 0.0265, beltY: 0.029, skirtY: 0.014, hoodX: 0.070, hoodY: 0.033, rearX: -0.103, exhaustY: 0.012, wheelXs: [0.062, -0.062], wheelY: 0.013 }),
      ...makeCabinInterior([0.006, -0.028], 0.023, '#5c4234', 0.032),
      ...makeVehicleDetails({
        frontX: 0.103, rearX: -0.103, lightY: 0.024, spreadZ: 0.017,
        mirrorX: 0.036, mirrorY: 0.036, mirrorZ: 0.029, grilleY: 0.018,
        bodyHalfW: 0.0265, doorY: 0.024, doorH: 0.018,
        doorSeamXs: [0.038, -0.004, -0.048], handleXs: [0.005, -0.038],
        wiperX: 0.045, wiperY: 0.036,
      }),
    ]), sedanTaper),
    ...makeWheelSet(0.062, -0.062, 0.025, 0.012, 0.008),
  ]);
  const sedanGlass = taperGeometry(
    extrudeProfile([[0.042, 0.035], [0.015, 0.052], [-0.036, 0.052], [-0.064, 0.035]], 0.045, '#ffffff', 0.001),
    sedanTaper,
  );

  // 1: SUV / Crossover (two-tone contrasting dark roof + tapered cabin)
  const suvTaper = { beltY: 0.038, topY: 0.063, roofNarrow: 0.22, noseStart: 0.055, frontTip: 0.105, noseNarrow: 0.14, tailStart: -0.065, rearTip: -0.105, tailNarrow: 0.08 };
  const suvBody = taperGeometry(mergeGeometries([
    extrudeProfile([
      [-0.101, 0.016], [0.101, 0.016], [0.103, 0.031], [0.092, 0.039],
      [0.046, 0.041], [-0.097, 0.041], [-0.102, 0.024],
    ], 0.052, '#ffffff', 0.003),
  ]), suvTaper);
  const suvTrim = mergeGeometries([
    taperGeometry(mergeGeometries([
      extrudeProfile([[-0.104, 0.010], [0.104, 0.010], [0.105, 0.018], [-0.105, 0.018]], 0.056, trim, 0.0015),
      // Contrasting dark two-tone roof cap
      extrudeProfile([[0.020, 0.059], [-0.076, 0.059], [-0.078, 0.0635], [0.021, 0.0635]], 0.050, secDark, 0.0015),
      makeBox(0.046, 0.002, 0.030, -0.024, 0.064, 0, '#121822'),
      makeBox(0.088, 0.0035, 0.003, -0.028, 0.0665, 0.019, chrome),
      makeBox(0.088, 0.0035, 0.003, -0.028, 0.0665, -0.019, chrome),
      makeBox(0.005, 0.020, 0.004, 0.032, 0.050, 0.023, trim),
      makeBox(0.005, 0.020, 0.004, 0.032, 0.050, -0.023, trim),
      makeBox(0.005, 0.020, 0.004, -0.018, 0.050, 0.023, trim),
      makeBox(0.005, 0.020, 0.004, -0.018, 0.050, -0.023, trim),
      makeBox(0.006, 0.020, 0.004, -0.082, 0.050, 0.023, trim),
      makeBox(0.006, 0.020, 0.004, -0.082, 0.050, -0.023, trim),
      ...makeBodySculpt({ bodyLen: 0.19, halfW: 0.0285, beltY: 0.034, skirtY: 0.016, hoodX: 0.072, hoodY: 0.040, rearX: -0.102, exhaustY: 0.014, wheelXs: [0.064, -0.064], wheelY: 0.016, archW: 0.032 }),
      ...makeCabinInterior([0.008, -0.034], 0.028, '#383d47', 0.034),
      ...makeVehicleDetails({
        frontX: 0.103, rearX: -0.102, lightY: 0.028, spreadZ: 0.018,
        mirrorX: 0.040, mirrorY: 0.042, mirrorZ: 0.031, grilleY: 0.021, grilleW: 0.028,
        bodyHalfW: 0.0285, doorY: 0.028, doorH: 0.020,
        doorSeamXs: [0.042, -0.004, -0.052], handleXs: [0.006, -0.040],
        wiperX: 0.048, wiperY: 0.042,
      }),
    ]), suvTaper),
    ...makeWheelSet(0.064, -0.064, 0.027, 0.014, 0.009),
  ]);
  const suvGlass = taperGeometry(
    extrudeProfile([[0.044, 0.041], [0.019, 0.060], [-0.074, 0.060], [-0.092, 0.041]], 0.049, '#ffffff', 0.001),
    suvTaper,
  );

  // 2: Cargo Van / Box Truck (tapered cab + beveled dark cargo box with side accent stripe)
  const truckTaper = { beltY: 0.046, topY: 0.088, roofNarrow: 0.14, noseStart: 0.060, frontTip: 0.102, noseNarrow: 0.14, tailStart: -0.080, rearTip: -0.102, tailNarrow: 0.04 };
  const truckBody = taperGeometry(mergeGeometries([
    extrudeProfile([
      [0.032, 0.016], [0.098, 0.016], [0.100, 0.037], [0.088, 0.048], [0.032, 0.048],
    ], 0.052, '#ffffff', 0.003),
    extrudeProfile([[0.068, 0.066], [0.032, 0.066], [0.032, 0.084], [0.065, 0.069]], 0.048, '#ffffff', 0.0015),
  ]), truckTaper);
  const truckTrim = mergeGeometries([
    taperGeometry(mergeGeometries([
      extrudeProfile([[-0.100, 0.012], [0.100, 0.012], [0.101, 0.019], [-0.101, 0.019]], 0.056, trim, 0.0015),
      extrudeProfile([[-0.098, 0.019], [0.028, 0.019], [0.028, 0.089], [-0.098, 0.089]], 0.058, '#232833', 0.003),
      ...[-0.082, -0.058, -0.034, -0.010, 0.014].flatMap((rx) => ([
        makeBox(0.003, 0.064, 0.0025, rx, 0.054, 0.0315, '#1a1e27'),
        makeBox(0.003, 0.064, 0.0025, rx, 0.054, -0.0315, '#1a1e27'),
      ])),
      makeBox(0.126, 0.006, 0.061, -0.035, 0.045, 0, '#8d99a8'), // Secondary cargo stripe
      makeBox(0.126, 0.005, 0.060, -0.035, 0.022, 0, '#485260'),
      makeBox(0.126, 0.004, 0.060, -0.035, 0.088, 0, '#3a424e'),
      makeBox(0.004, 0.062, 0.050, -0.099, 0.054, 0, '#1a1f28'),
      ...makeCabinInterior([0.056], 0.033, '#333944', 0.080),
      ...makeVehicleDetails({
        frontX: 0.100, rearX: -0.100, lightY: 0.025, spreadZ: 0.019,
        mirrorX: 0.076, mirrorY: 0.050, mirrorZ: 0.032, grilleY: 0.024, grilleW: 0.028,
        bodyHalfW: 0.0285, doorY: 0.030, doorH: 0.024,
        doorSeamXs: [0.082, 0.040], handleXs: [0.048],
        wiperX: 0.088, wiperY: 0.048,
      }),
    ]), truckTaper),
    ...makeWheelSet(0.068, -0.062, 0.027, 0.0145, 0.010),
  ]);
  const truckGlass = taperGeometry(
    extrudeProfile([[0.086, 0.048], [0.068, 0.067], [0.038, 0.067], [0.038, 0.048]], 0.049, '#ffffff', 0.001),
    truckTaper,
  );

  // 3: Sports Coupe (sleek tapered nose/tail + dark carbon roof & racing stripe)
  const coupeTaper = { beltY: 0.028, topY: 0.046, roofNarrow: 0.28, noseStart: 0.045, frontTip: 0.098, noseNarrow: 0.20, tailStart: -0.048, rearTip: -0.096, tailNarrow: 0.14 };
  const coupeBody = taperGeometry(mergeGeometries([
    extrudeProfile([
      [-0.093, 0.012], [0.095, 0.012], [0.097, 0.020], [0.082, 0.027],
      [0.035, 0.029], [-0.078, 0.029], [-0.092, 0.032], [-0.095, 0.020],
    ], 0.046, '#ffffff', 0.003),
  ]), coupeTaper);
  const coupeTrim = mergeGeometries([
    taperGeometry(mergeGeometries([
      extrudeProfile([[-0.096, 0.008], [0.098, 0.008], [0.099, 0.013], [-0.097, 0.013]], 0.050, trim, 0.0012),
      extrudeProfile([[0.004, 0.043], [-0.044, 0.043], [-0.045, 0.0465], [0.005, 0.0465]], 0.044, secDark, 0.0015), // Carbon roof
      makeBox(0.052, 0.0018, 0.012, 0.062, 0.0295, 0, secDark), // Hood center stripe
      makeBox(0.014, 0.004, 0.048, -0.088, 0.039, 0, trim),
      makeBox(0.006, 0.007, 0.004, -0.087, 0.035, 0.014, trim),
      makeBox(0.006, 0.007, 0.004, -0.087, 0.035, -0.014, trim),
      makeBox(0.024, 0.008, 0.003, -0.038, 0.021, 0.0255, trim),
      makeBox(0.024, 0.008, 0.003, -0.038, 0.021, -0.0255, trim),
      makeBox(0.005, 0.016, 0.004, 0.018, 0.037, 0.020, trim),
      makeBox(0.005, 0.016, 0.004, 0.018, 0.037, -0.020, trim),
      makeBox(0.005, 0.015, 0.004, -0.056, 0.036, 0.020, trim),
      makeBox(0.005, 0.015, 0.004, -0.056, 0.036, -0.020, trim),
      ...makeBodySculpt({ bodyLen: 0.175, halfW: 0.0255, beltY: 0.025, skirtY: 0.012, hoodX: 0.062, hoodY: 0.029, rearX: -0.095, exhaustY: 0.011, wheelXs: [0.056, -0.056], wheelY: 0.012, archW: 0.026 }),
      ...makeCabinInterior([-0.014], 0.020, '#6e2d2d', 0.018),
      ...makeVehicleDetails({
        frontX: 0.097, rearX: -0.095, lightY: 0.019, spreadZ: 0.016,
        mirrorX: 0.026, mirrorY: 0.031, mirrorZ: 0.028, grilleY: 0.015,
        bodyHalfW: 0.0255, doorY: 0.021, doorH: 0.014,
        doorSeamXs: [0.030, -0.026], handleXs: [-0.016],
        wiperX: 0.035, wiperY: 0.030,
      }),
    ]), coupeTaper),
    ...makeWheelSet(0.056, -0.056, 0.024, 0.011, 0.008),
  ]);
  const coupeGlass = taperGeometry(
    extrudeProfile([[0.032, 0.029], [0.003, 0.044], [-0.042, 0.043], [-0.072, 0.029]], 0.043, '#ffffff', 0.001),
    coupeTaper,
  );

  // 4: Hatchback (tapered body + contrasting white/silver roof)
  const hatchTaper = { beltY: 0.033, topY: 0.055, roofNarrow: 0.24, noseStart: 0.042, frontTip: 0.086, noseNarrow: 0.16, tailStart: -0.050, rearTip: -0.086, tailNarrow: 0.10 };
  const hatchBody = taperGeometry(mergeGeometries([
    extrudeProfile([
      [-0.083, 0.013], [0.083, 0.013], [0.085, 0.025], [0.074, 0.033],
      [0.033, 0.035], [-0.076, 0.035], [-0.081, 0.028],
    ], 0.046, '#ffffff', 0.003),
  ]), hatchTaper);
  const hatchTrim = mergeGeometries([
    taperGeometry(mergeGeometries([
      extrudeProfile([[-0.086, 0.009], [0.086, 0.009], [0.087, 0.015], [-0.087, 0.015]], 0.050, trim, 0.0015),
      extrudeProfile([[0.008, 0.051], [-0.062, 0.051], [-0.063, 0.055], [0.009, 0.055]], 0.044, secLight, 0.0015), // Two-tone light roof
      makeBox(0.005, 0.018, 0.004, 0.020, 0.044, 0.020, trim),
      makeBox(0.005, 0.018, 0.004, 0.020, 0.044, -0.020, trim),
      makeBox(0.005, 0.018, 0.004, -0.065, 0.044, 0.020, trim),
      makeBox(0.005, 0.018, 0.004, -0.065, 0.044, -0.020, trim),
      ...makeBodySculpt({ bodyLen: 0.155, halfW: 0.0255, beltY: 0.029, skirtY: 0.013, hoodX: 0.056, hoodY: 0.034, rearX: -0.084, exhaustY: 0.012, wheelXs: [0.052, -0.052], wheelY: 0.013, archW: 0.026 }),
      ...makeCabinInterior([-0.002, -0.036], 0.023, '#3c434f', 0.022),
      ...makeVehicleDetails({
        frontX: 0.085, rearX: -0.084, lightY: 0.022, spreadZ: 0.016,
        mirrorX: 0.026, mirrorY: 0.036, mirrorZ: 0.028, grilleY: 0.017,
        bodyHalfW: 0.0255, doorY: 0.024, doorH: 0.018,
        doorSeamXs: [0.028, -0.010, -0.048], handleXs: [-0.002, -0.038],
        wiperX: 0.033, wiperY: 0.036,
      }),
    ]), hatchTaper),
    ...makeWheelSet(0.052, -0.052, 0.024, 0.0115, 0.008),
  ]);
  const hatchGlass = taperGeometry(
    extrudeProfile([[0.030, 0.035], [0.007, 0.052], [-0.058, 0.052], [-0.072, 0.035]], 0.043, '#ffffff', 0.001),
    hatchTaper,
  );

  // 5: City Transit Bus (gentle upper tumblehome + two-tone livery stripe)
  const busTaper = { beltY: 0.044, topY: 0.085, roofNarrow: 0.10, noseStart: 0.085, frontTip: 0.116, noseNarrow: 0.08, tailStart: -0.090, rearTip: -0.116, tailNarrow: 0.05 };
  const busBody = taperGeometry(mergeGeometries([
    extrudeProfile([[-0.113, 0.016], [0.113, 0.016], [0.115, 0.045], [-0.115, 0.045]], 0.056, '#ffffff', 0.003),
    extrudeProfile([[0.104, 0.079], [-0.109, 0.079], [-0.110, 0.085], [0.105, 0.085]], 0.054, secLight, 0.0015),
  ]), busTaper);
  const busTrim = mergeGeometries([
    taperGeometry(mergeGeometries([
      extrudeProfile([[-0.116, 0.012], [0.116, 0.012], [0.117, 0.018], [-0.117, 0.018]], 0.058, trim, 0.0015),
      makeBox(0.228, 0.007, 0.059, 0, 0.036, 0, '#cfd7e3'),
      makeBox(0.228, 0.003, 0.059, 0, 0.022, 0, '#1e232c'),
      makeBox(0.046, 0.007, 0.034, -0.025, 0.088, 0, chrome),
      makeBox(0.038, 0.007, 0.034, 0.045, 0.088, 0, chrome),
      makeBox(0.005, 0.006, 0.032, 0.112, 0.078, 0, '#2c3542'),
      ...[-0.085, -0.035, 0.015, 0.065].flatMap((px) => ([
        makeBox(0.006, 0.034, 0.004, px, 0.062, 0.026, trim),
        makeBox(0.006, 0.034, 0.004, px, 0.062, -0.026, trim),
      ])),
      ...makeCabinInterior([0.082, 0.038, -0.006, -0.050, -0.088], 0.040, '#2c466b', 0.100),
      ...makeVehicleDetails({
        frontX: 0.115, rearX: -0.115, lightY: 0.025, spreadZ: 0.020,
        mirrorX: 0.108, mirrorY: 0.052, mirrorZ: 0.033, grilleY: 0.020, grilleW: 0.030,
        bodyHalfW: 0.0305, doorY: 0.030, doorH: 0.026,
        doorSeamXs: [0.095, 0.068, -0.020], handleXs: [0.075],
        wiperX: 0.113, wiperY: 0.045,
      }),
    ]), busTaper),
    ...makeWheelSet(0.072, -0.072, 0.027, 0.014, 0.009),
  ]);
  const busGlass = taperGeometry(
    extrudeProfile([[0.111, 0.045], [0.103, 0.080], [-0.106, 0.080], [-0.111, 0.045]], 0.053, '#ffffff', 0.001),
    busTaper,
  );

  return [
    { name: 'Sedan', bodyGeom: sedanBody, trimGeom: sedanTrim, glassGeom: sedanGlass, halfLen: 0.105, lightY: 0.024, spreadZ: 0.017, speedBias: 1.0 },
    { name: 'SUV', bodyGeom: suvBody, trimGeom: suvTrim, glassGeom: suvGlass, halfLen: 0.105, lightY: 0.028, spreadZ: 0.018, speedBias: 0.96 },
    { name: 'Box Truck', bodyGeom: truckBody, trimGeom: truckTrim, glassGeom: truckGlass, halfLen: 0.102, lightY: 0.025, spreadZ: 0.019, speedBias: 0.72 },
    { name: 'Sports Coupe', bodyGeom: coupeBody, trimGeom: coupeTrim, glassGeom: coupeGlass, halfLen: 0.098, lightY: 0.019, spreadZ: 0.016, speedBias: 1.24 },
    { name: 'Hatchback', bodyGeom: hatchBody, trimGeom: hatchTrim, glassGeom: hatchGlass, halfLen: 0.086, lightY: 0.022, spreadZ: 0.016, speedBias: 1.05 },
    { name: 'City Bus', bodyGeom: busBody, trimGeom: busTrim, glassGeom: busGlass, halfLen: 0.116, lightY: 0.025, spreadZ: 0.020, speedBias: 0.68 },
  ];
}

export const VEHICLE_PALETTE = [
  '#a8b2bf', // Silver metallic
  '#cfd6e0', // Pearl white
  '#5f7591', // Steel blue
  '#7d8794', // Satin grey
  '#9e4b4d', // Crimson metallic
  '#507365', // Sage metallic
  '#b8a47a', // Champagne
  '#46566e', // Slate navy
  '#8f7a66', // Bronze metallic
  '#c99846', // Warm amber
];
