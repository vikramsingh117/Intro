// Pixel-block mascot artwork and CSS steps(1, end) animation compiler
// modeled after https://github.com/Harriszed/mascot-studio.
// Preserves the 85x65 torso, 4x 11px legs, 11x11 eyes, 22x23 resting arms,
// and [-20, -40, 240, 220] crispEdges SVG canvas.

export const CORAL = '#DD775B';
export const CORAL_LIGHT = '#ED9474';
export const INK = '#000000';
export const PAPER = '#FFFDF5';
export const GREEN = '#3AAB7C';
export const GOLD = '#D9A441';
export const RED = '#B94236';
export const STEEL = '#65757E';
export const SLATE_DARK = '#15232D';
export const SLATE_MID = '#344C5C';
export const SWEAT = '#6EC1E4';
export const SHADOW = 'rgba(0, 0, 0, 0.14)';

export const VIEW_BOX = [-20, -40, 240, 220];

const rect = (x, y, w, h, fill = INK) => ({ x, y, w, h, fill });

// Base mascot geometry in the [-20, -40, 240, 220] canvas.
// Resting torso: (55, 70, 85, 65)
// Resting legs (x): 55, 76, 108, 129, y: 130, w: 11, h: 26 (ground line y = 156)
// Resting eyes: (65, 86) & (119, 86), 11x11
// Resting arms: left (33, 98, 22, 23), right (140, 98, 22, 23)
function drawMascot(options = {}) {
  const {
    dx = 0,
    dy = 0,
    squashY = 0, // positive compresses torso slightly & lowers top
    gazeX = 0,
    gazeY = 0,
    eyes = 'open', // 'open' | 'closed' | 'happy' | 'effort'
    left = 'rest', // 'rest' | 'down' | 'up' | 'high' | 'back' | 'forward' | 'curl-mid' | 'curl-top' | 'none'
    right = 'rest',
    legOffsets = [0, 0, 0, 0], // vertical lift per leg (negative = lifted)
    legXOffsets = [0, 0, 0, 0], // horizontal shift per leg
    legHeightDelta = 0,
    headband = false,
    sweat = false,
  } = options;

  const torsoX = 55 + dx;
  const torsoY = 70 + dy + squashY;
  const torsoH = 65 - squashY;

  const legXs = [55, 76, 108, 129];
  const baseLegY = 130 + dy;
  const baseLegH = Math.max(12, 26 + legHeightDelta);

  const shapes = [];

  // Legs
  legXs.forEach((lx, i) => {
    const lift = legOffsets[i] || 0;
    const shiftX = legXOffsets[i] || 0;
    shapes.push(rect(lx + dx + shiftX, baseLegY + lift, 11, baseLegH - Math.max(0, -lift * 0.25), CORAL));
  });

  // Torso
  shapes.push(rect(torsoX, torsoY, 85, torsoH, CORAL));

  // Arms
  const drawArm = (side, pose) => {
    if (pose === 'none') return;
    const isLeft = side === 'left';
    const shoulderX = isLeft ? 33 + dx : 140 + dx;
    const shoulderY = 98 + dy + Math.round(squashY * 0.5);

    if (pose === 'rest') {
      shapes.push(rect(shoulderX, shoulderY, 22, 23, CORAL));
    } else if (pose === 'down') {
      shapes.push(rect(isLeft ? 38 + dx : 140 + dx, shoulderY + 12, 17, 24, CORAL));
    } else if (pose === 'back') {
      shapes.push(rect(isLeft ? 28 + dx : 145 + dx, shoulderY + 4, 22, 18, CORAL));
    } else if (pose === 'forward') {
      shapes.push(rect(isLeft ? 22 + dx : 140 + dx, shoulderY - 4, 33, 17, CORAL));
    } else if (pose === 'up') {
      // Raised diagonally out-and-up
      shapes.push(rect(isLeft ? 33 + dx : 140 + dx, shoulderY - 6, 22, 18, CORAL));
      shapes.push(rect(isLeft ? 22 + dx : 151 + dx, shoulderY - 22, 22, 22, CORAL));
    } else if (pose === 'high') {
      // Straight up overhead (jumping / jumping-jacks apex)
      shapes.push(rect(isLeft ? 33 + dx : 140 + dx, shoulderY - 14, 22, 18, CORAL));
      shapes.push(rect(isLeft ? 33 + dx : 140 + dx, shoulderY - 38, 17, 28, CORAL));
    } else if (pose === 'curl-mid') {
      shapes.push(rect(isLeft ? 27 + dx : 140 + dx, shoulderY - 4, 28, 17, CORAL));
      shapes.push(rect(isLeft ? 22 + dx : 156 + dx, shoulderY - 20, 17, 20, CORAL));
    } else if (pose === 'curl-top') {
      shapes.push(rect(isLeft ? 33 + dx : 140 + dx, shoulderY - 12, 22, 17, CORAL));
      shapes.push(rect(isLeft ? 33 + dx : 140 + dx, shoulderY - 38, 17, 28, CORAL));
    }
  };

  drawArm('left', left);
  drawArm('right', right);

  // Eyes
  const eyeY = 86 + dy + Math.round(squashY * 0.6) + gazeY;
  const lx = 65 + dx + gazeX;
  const rx = 119 + dx + gazeX;

  if (eyes === 'open') {
    shapes.push(rect(lx, eyeY, 11, 11, INK));
    shapes.push(rect(rx, eyeY, 11, 11, INK));
  } else if (eyes === 'closed') {
    shapes.push(rect(lx, eyeY + 5, 11, 4, INK));
    shapes.push(rect(rx, eyeY + 5, 11, 4, INK));
  } else if (eyes === 'happy') {
    // ^ ^ pixel arcs
    shapes.push(rect(lx + 2, eyeY, 7, 4, INK));
    shapes.push(rect(lx - 1, eyeY + 4, 4, 4, INK));
    shapes.push(rect(lx + 8, eyeY + 4, 4, 4, INK));
    shapes.push(rect(rx + 2, eyeY, 7, 4, INK));
    shapes.push(rect(rx - 1, eyeY + 4, 4, 4, INK));
    shapes.push(rect(rx + 8, eyeY + 4, 4, 4, INK));
  } else if (eyes === 'effort') {
    // > < determined squint
    shapes.push(rect(lx, eyeY + 2, 7, 4, INK));
    shapes.push(rect(lx + 4, eyeY + 5, 7, 4, INK));
    shapes.push(rect(rx + 4, eyeY + 2, 7, 4, INK));
    shapes.push(rect(rx, eyeY + 5, 7, 4, INK));
  }

  // Optional sweatband for exercise states
  if (headband) {
    shapes.push(rect(torsoX - 2, torsoY + 3, 89, 8, RED));
    shapes.push(rect(torsoX + 6, torsoY + 5, 73, 3, PAPER));
  }

  // Optional pixel sweat drop
  if (sweat) {
    shapes.push(rect(torsoX + 92, torsoY + 12, 5, 5, SWEAT));
    shapes.push(rect(torsoX + 90, torsoY + 17, 9, 7, SWEAT));
  }

  return shapes;
}

function drawDumbbell(cx, cy) {
  return [
    rect(cx - 15, cy - 3, 30, 6, STEEL),
    rect(cx - 19, cy - 10, 9, 20, SLATE_DARK),
    rect(cx - 23, cy - 6, 4, 12, SLATE_DARK),
    rect(cx + 10, cy - 10, 9, 20, SLATE_DARK),
    rect(cx + 19, cy - 6, 4, 12, SLATE_DARK),
    rect(cx - 17, cy - 8, 3, 14, SLATE_MID),
    rect(cx + 12, cy - 8, 3, 14, SLATE_MID),
    rect(cx - 5, cy - 5, 10, 10, CORAL_LIGHT),
  ];
}

function drawGroundShadow(width = 96, cx = 97) {
  return [rect(Math.round(cx - width / 2), 156, width, 5, SHADOW)];
}

function drawDustPuffs(spread = 0) {
  return [
    rect(40 - spread, 150, 8, 6, PAPER),
    rect(34 - spread, 152, 6, 4, STEEL),
    rect(146 + spread, 150, 8, 6, PAPER),
    rect(154 + spread, 152, 6, 4, STEEL),
  ];
}

function makeFrames(duration, poses) {
  const step = duration / poses.length;
  return poses.map((shapes, i) => ({
    time: +(i * step).toFixed(4),
    shapes,
  }));
}

// ---------------------------------------------------------------------------
// Animation definitions (Idle, Walk, Jump, Exercise x3)
// ---------------------------------------------------------------------------

const RAW_ANIMATIONS = [
  {
    name: 'idle',
    title: 'Idle',
    category: 'Base',
    description: 'Calm resting pose with a natural blink and subtle weight settle.',
    label: 'Mascot idle',
    duration: 3.6,
    loop: true,
    reducedFrame: 0,
    frames: [
      { time: 0, shapes: [...drawGroundShadow(96), ...drawMascot()] },
      { time: 1.5, shapes: [...drawGroundShadow(96), ...drawMascot({ eyes: 'closed' })] },
      { time: 1.66, shapes: [...drawGroundShadow(96), ...drawMascot()] },
      { time: 2.5, shapes: [...drawGroundShadow(96), ...drawMascot({ dy: 2, squashY: 2 })] },
      { time: 2.9, shapes: [...drawGroundShadow(96), ...drawMascot()] },
    ],
  },
  {
    name: 'walk',
    title: 'Walk',
    category: 'Locomotion',
    description: 'Crisp 4-leg pixel gait with alternating stride, 3px torso bob, and arm swing.',
    label: 'Mascot walking',
    duration: 0.64,
    loop: true,
    reducedFrame: 0,
    frames: makeFrames(0.64, [
      // Frame 0: Contact A (outer-left & inner-right forward, inner-left & outer-right back)
      [
        ...drawGroundShadow(98),
        ...drawMascot({
          dy: 0,
          gazeX: 3,
          left: 'forward',
          right: 'back',
          legXOffsets: [-5, 4, -4, 5],
          legOffsets: [0, -3, -3, 0],
        }),
      ],
      // Frame 1: Passing A (torso rises, lifted legs tuck higher)
      [
        ...drawGroundShadow(90),
        ...drawMascot({
          dy: -3,
          gazeX: 3,
          left: 'rest',
          right: 'rest',
          legXOffsets: [0, 0, 0, 0],
          legOffsets: [-7, 0, 0, -7],
        }),
      ],
      // Frame 2: Contact B (swapped stride)
      [
        ...drawGroundShadow(98),
        ...drawMascot({
          dy: 0,
          gazeX: 3,
          left: 'back',
          right: 'forward',
          legXOffsets: [5, -4, 4, -5],
          legOffsets: [-3, 0, 0, -3],
        }),
      ],
      // Frame 3: Passing B
      [
        ...drawGroundShadow(90),
        ...drawMascot({
          dy: -3,
          gazeX: 3,
          left: 'rest',
          right: 'rest',
          legXOffsets: [0, 0, 0, 0],
          legOffsets: [0, -7, -7, 0],
        }),
      ],
    ]),
  },
  {
    name: 'jump',
    title: 'Jump',
    category: 'Locomotion',
    description: 'Anticipation crouch, explosive launch, happy apex hang, and cushioned landing.',
    label: 'Mascot jumping',
    duration: 1.6,
    loop: true,
    reducedFrame: 3,
    frames: [
      // Rest
      { time: 0.0, shapes: [...drawGroundShadow(96), ...drawMascot()] },
      // Anticipation crouch
      {
        time: 0.16,
        shapes: [
          ...drawGroundShadow(106),
          ...drawMascot({ dy: 8, squashY: 6, legHeightDelta: -8, left: 'back', right: 'back', gazeY: 3 }),
        ],
      },
      // Launch
      {
        time: 0.34,
        shapes: [
          ...drawGroundShadow(76),
          ...drawDustPuffs(0),
          ...drawMascot({ dy: -16, left: 'up', right: 'up', gazeY: -3 }),
        ],
      },
      // Apex hang
      {
        time: 0.50,
        shapes: [
          ...drawGroundShadow(54),
          ...drawMascot({ dy: -34, left: 'high', right: 'high', eyes: 'happy', legOffsets: [-4, -2, -2, -4] }),
        ],
      },
      // Peak hold
      {
        time: 0.68,
        shapes: [
          ...drawGroundShadow(56),
          ...drawMascot({ dy: -32, left: 'high', right: 'high', eyes: 'happy', legOffsets: [-2, -2, -2, -2] }),
        ],
      },
      // Descent
      {
        time: 0.84,
        shapes: [
          ...drawGroundShadow(76),
          ...drawMascot({ dy: -12, left: 'up', right: 'up', gazeY: 3 }),
        ],
      },
      // Landing squash
      {
        time: 0.98,
        shapes: [
          ...drawGroundShadow(110),
          ...drawDustPuffs(6),
          ...drawMascot({ dy: 7, squashY: 5, legHeightDelta: -7, left: 'down', right: 'down' }),
        ],
      },
      // Recovery settle
      { time: 1.16, shapes: [...drawGroundShadow(96), ...drawMascot()] },
    ],
  },
  {
    name: 'exercise-jacks',
    title: 'Jumping Jacks',
    category: 'Exercise',
    description: 'Rhythmic star-jump workout with headband, splayed stance, and overhead clap.',
    label: 'Mascot doing jumping jacks',
    duration: 0.96,
    loop: true,
    reducedFrame: 2,
    frames: makeFrames(0.96, [
      // Closed stance, arms down
      [
        ...drawGroundShadow(84),
        ...drawMascot({
          headband: true,
          left: 'down',
          right: 'down',
          legXOffsets: [8, 4, -4, -8],
        }),
      ],
      // Push off
      [
        ...drawGroundShadow(76),
        ...drawMascot({
          headband: true,
          dy: -6,
          left: 'forward',
          right: 'forward',
          legXOffsets: [0, 0, 0, 0],
        }),
      ],
      // Star apex: arms high, legs wide
      [
        ...drawGroundShadow(106),
        ...drawMascot({
          headband: true,
          dy: -18,
          left: 'high',
          right: 'high',
          eyes: 'happy',
          legXOffsets: [-10, -4, 4, 10],
          sweat: true,
        }),
      ],
      // Landing back in
      [
        ...drawGroundShadow(92),
        ...drawMascot({
          headband: true,
          dy: 3,
          squashY: 3,
          legHeightDelta: -3,
          left: 'rest',
          right: 'rest',
          legXOffsets: [4, 2, -2, -4],
        }),
      ],
    ]),
  },
  {
    name: 'exercise-press',
    title: 'Dumbbell Press',
    category: 'Exercise',
    description: 'Overhead pixel dumbbell presses with headband, effort squint, and sweat drop.',
    label: 'Mascot doing dumbbell presses',
    duration: 1.8,
    loop: true,
    reducedFrame: 2,
    frames: [
      // Ready at waist
      {
        time: 0.0,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ headband: true, left: 'rest', right: 'rest' }),
          ...drawDumbbell(36, 118),
          ...drawDumbbell(158, 118),
        ],
      },
      // Curl to shoulder
      {
        time: 0.28,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ headband: true, left: 'curl-mid', right: 'curl-mid', gazeY: -2 }),
          ...drawDumbbell(28, 76),
          ...drawDumbbell(166, 76),
        ],
      },
      // Overhead press lockout
      {
        time: 0.56,
        shapes: [
          ...drawGroundShadow(92),
          ...drawMascot({
            headband: true,
            dy: -4,
            left: 'curl-top',
            right: 'curl-top',
            eyes: 'effort',
            sweat: true,
          }),
          ...drawDumbbell(38, 40),
          ...drawDumbbell(156, 40),
        ],
      },
      // Hold at top
      {
        time: 0.96,
        shapes: [
          ...drawGroundShadow(92),
          ...drawMascot({
            headband: true,
            dy: -3,
            left: 'curl-top',
            right: 'curl-top',
            eyes: 'happy',
            sweat: true,
          }),
          ...drawDumbbell(38, 42),
          ...drawDumbbell(156, 42),
        ],
      },
      // Lower to shoulder
      {
        time: 1.24,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ headband: true, left: 'curl-mid', right: 'curl-mid' }),
          ...drawDumbbell(28, 76),
          ...drawDumbbell(166, 76),
        ],
      },
      // Settle at waist
      {
        time: 1.48,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ headband: true, dy: 2, squashY: 2, left: 'rest', right: 'rest' }),
          ...drawDumbbell(36, 120),
          ...drawDumbbell(158, 120),
        ],
      },
    ],
  },
  {
    name: 'exercise-squats',
    title: 'Deep Squats',
    category: 'Exercise',
    description: 'Controlled tempo squats with forward counterbalance arms and strong drive up.',
    label: 'Mascot doing squats',
    duration: 1.6,
    loop: true,
    reducedFrame: 2,
    frames: [
      // Standing tall
      {
        time: 0.0,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ headband: true, left: 'rest', right: 'rest' }),
        ],
      },
      // Descending
      {
        time: 0.25,
        shapes: [
          ...drawGroundShadow(104),
          ...drawMascot({
            headband: true,
            dy: 8,
            squashY: 4,
            legHeightDelta: -8,
            left: 'forward',
            right: 'forward',
            gazeY: 2,
          }),
        ],
      },
      // Bottom of squat
      {
        time: 0.50,
        shapes: [
          ...drawGroundShadow(114),
          ...drawMascot({
            headband: true,
            dy: 16,
            squashY: 8,
            legHeightDelta: -16,
            legXOffsets: [-4, -2, 2, 4],
            left: 'forward',
            right: 'forward',
            eyes: 'effort',
            sweat: true,
          }),
        ],
      },
      // Hold at bottom
      {
        time: 0.85,
        shapes: [
          ...drawGroundShadow(114),
          ...drawMascot({
            headband: true,
            dy: 16,
            squashY: 8,
            legHeightDelta: -16,
            legXOffsets: [-4, -2, 2, 4],
            left: 'forward',
            right: 'forward',
            eyes: 'effort',
            sweat: true,
          }),
        ],
      },
      // Drive up
      {
        time: 1.10,
        shapes: [
          ...drawGroundShadow(102),
          ...drawMascot({
            headband: true,
            dy: 6,
            squashY: 2,
            legHeightDelta: -6,
            left: 'down',
            right: 'down',
            eyes: 'happy',
          }),
        ],
      },
      // Lockout
      {
        time: 1.32,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ headband: true, dy: -2, left: 'rest', right: 'rest', eyes: 'happy' }),
        ],
      },
    ],
  },
  // Quick one-shot ending / transition animations for DesktopMascot state switches
  {
    name: 'outro-walk-stop',
    title: 'Walk Stop',
    category: 'Transition',
    description: 'Quick braking step and settle when interrupting a walk.',
    label: 'Mascot stopping walk',
    duration: 0.26,
    loop: false,
    reducedFrame: 2,
    frames: [
      {
        time: 0.0,
        shapes: [
          ...drawGroundShadow(98),
          ...drawMascot({
            dy: 2,
            squashY: 2,
            left: 'back',
            right: 'down',
            legXOffsets: [-3, 2, -2, 3],
            eyes: 'open',
          }),
        ],
      },
      {
        time: 0.09,
        shapes: [
          ...drawGroundShadow(100),
          ...drawMascot({
            dy: 3,
            squashY: 3,
            legHeightDelta: -3,
            left: 'rest',
            right: 'rest',
            eyes: 'closed',
          }),
        ],
      },
      {
        time: 0.18,
        shapes: [...drawGroundShadow(96), ...drawMascot()],
      },
    ],
  },
  {
    name: 'outro-packup',
    title: 'Tool Pack-Up',
    category: 'Transition',
    description: 'Quick arm-lower and happy settle when closing an active app.',
    label: 'Mascot finishing app work',
    duration: 0.34,
    loop: false,
    reducedFrame: 2,
    frames: [
      {
        time: 0.0,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ dy: 3, squashY: 3, left: 'curl-mid', right: 'curl-mid', eyes: 'closed' }),
        ],
      },
      {
        time: 0.11,
        shapes: [
          ...drawGroundShadow(96),
          ...drawMascot({ dy: -2, left: 'down', right: 'down', eyes: 'happy' }),
        ],
      },
      {
        time: 0.23,
        shapes: [...drawGroundShadow(96), ...drawMascot({ left: 'rest', right: 'rest', eyes: 'open' })],
      },
    ],
  },
  {
    name: 'outro-ready',
    title: 'Quick Ready Hop',
    category: 'Transition',
    description: 'Brisk acknowledgement hop when switching from idle/greet/think to an app.',
    label: 'Mascot getting ready',
    duration: 0.30,
    loop: false,
    reducedFrame: 2,
    frames: [
      {
        time: 0.0,
        shapes: [
          ...drawGroundShadow(100),
          ...drawMascot({ dy: 4, squashY: 4, legHeightDelta: -4, left: 'down', right: 'down', eyes: 'closed' }),
        ],
      },
      {
        time: 0.09,
        shapes: [
          ...drawGroundShadow(86),
          ...drawMascot({ dy: -5, left: 'up', right: 'up', eyes: 'happy' }),
        ],
      },
      {
        time: 0.20,
        shapes: [
          ...drawGroundShadow(98),
          ...drawMascot({ dy: 2, squashY: 2, left: 'rest', right: 'rest', eyes: 'open' }),
        ],
      },
    ],
  },
];

function colour(fill) {
  const upper = fill.toUpperCase();
  if (upper === CORAL) return 'var(--cm-color, #DD775B)';
  if (upper === INK) return 'var(--cm-ink, #000000)';
  return fill;
}

function shapeMarkup(shapes) {
  return shapes
    .filter((s) => s.w > 0 && s.h > 0)
    .map((s) => `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${colour(s.fill)}"/>`)
    .join('');
}

export function compileAnimation(animation) {
  const { name, duration, frames } = animation;
  const poses = [];
  const indices = [];
  const lookup = new Map();

  for (const frame of frames) {
    const markup = shapeMarkup(frame.shapes);
    if (!lookup.has(markup)) {
      lookup.set(markup, poses.length);
      poses.push(markup);
    }
    indices.push(lookup.get(markup));
  }

  const selector = `.cm-root[data-state="${name}"]`;
  let css = `${selector} .cm-frame { opacity: 0; }\n${selector} .cm-frame-${indices[0]} { opacity: 1; }\n`;

  poses.forEach((_, index) => {
    const keyframes = [];
    let previous = -1;
    frames.forEach((frame, i) => {
      const visible = indices[i] === index ? 1 : 0;
      if (visible !== previous) {
        keyframes.push(`${+(100 * (frame.time / duration)).toFixed(6)}% { opacity: ${visible}; }`);
      }
      previous = visible;
    });
    const last = indices[indices.length - 1];
    keyframes.push(`100% { opacity: ${index === last ? 1 : 0}; }`);
    css += `${selector} .cm-frame-${index} { animation: cm-${name}-${index} calc(${duration}s * var(--cm-tempo, 1)) steps(1, end) var(--cm-repeat, ${animation.loop ? 'infinite' : '1'}) both; }\n`;
    css += `@keyframes cm-${name}-${index} { ${keyframes.join(' ')} }\n`;
  });

  css += `.cm-root[data-paused="true"] .cm-frame { animation-play-state: paused !important; }\n`;
  if (animation.reducedFrame !== undefined) {
    const still = indices[animation.reducedFrame];
    css += `@media (prefers-reduced-motion: reduce) { ${selector} .cm-frame { animation: none !important; opacity: 0; } ${selector} .cm-frame-${still} { opacity: 1; } }\n`;
  } else {
    css += `@media (prefers-reduced-motion: reduce) { ${selector} .cm-frame { animation: none !important; } }\n`;
  }

  const markup = poses.map((pose, i) => `<g class="cm-frame cm-frame-${i}">${pose}</g>`).join('\n');
  const { frames: _ignored, ...metadata } = animation;
  return {
    ...metadata,
    viewBox: VIEW_BOX,
    poseCount: poses.length,
    frameCount: frames.length,
    markup,
    css,
  };
}

export const MASCOT_STUDIO_STATES = RAW_ANIMATIONS.map(compileAnimation);

export function getMascotAnimation(name) {
  return MASCOT_STUDIO_STATES.find((item) => item.name === name) || MASCOT_STUDIO_STATES[0];
}

export function buildStandaloneSvg(name, { color = CORAL, eyeColor = INK } = {}) {
  const anim = getMascotAnimation(name);
  const inlineCss = anim.css
    .replaceAll('var(--cm-color, #DD775B)', color)
    .replaceAll('var(--cm-ink, #000000)', eyeColor);
  const inlineMarkup = anim.markup
    .replaceAll('var(--cm-color, #DD775B)', color)
    .replaceAll('var(--cm-ink, #000000)', eyeColor);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${anim.viewBox.join(' ')}" width="${anim.viewBox[2]}" height="${anim.viewBox[3]}" class="cm-root" data-state="${anim.name}" role="img" aria-label="${anim.label}" shape-rendering="crispEdges"><title>${anim.label}</title><style>${inlineCss}</style>${inlineMarkup}</svg>\n`;
}
