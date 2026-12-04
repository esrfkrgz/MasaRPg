interface SeabirdSpec {
  /** Orbit center offset relative to the sea-stack thermal hub */
  hubOffsetX: number;
  hubOffsetY: number;
  /** Elliptical soaring path radii in map pixels (ground plane) */
  rx: number;
  ry: number;
  /** Orbit tilt angle in radians */
  tilt: number;
  /** Angular speed (rad/s); positive = clockwise, negative = counter-clockwise */
  omega: number;
  /** Starting phase along orbit */
  phase: number;
  /** Base altitude above sea level in map pixels */
  baseAlt: number;
  /** Vertical thermal bob amplitude */
  altAmp: number;
  /** Wingspan scale (~0.82 - 1.15) */
  scale: number;
  /** Individual wing-flap frequency & glide cycle phase */
  flapFreq: number;
  glidePhase: number;
  /** Subtle harmonic wander so paths feel alive instead of mechanical ellipses */
  wanderAmp: number;
  wanderSeed: number;
}

// Coastal headland + tall sea stack hub (~x=2412, y=542 in 2752x1536 map space)
const THERMAL_HUB_X = 2418;
const THERMAL_HUB_Y = 548;

// Loose coastal flock of 10 seabirds (gulls / martılar):
// 7 wheeling together in a cohesive drifting updraft flock + 3 wider scouts gliding over the sea stack & cliff
const SEABIRD_FLOCK: SeabirdSpec[] = [
  // Core cohesive coastal flock wheeling smoothly around the sea stack & cliff edge
  { hubOffsetX: 0, hubOffsetY: 0, rx: 86, ry: 46, tilt: -0.28, omega: 0.27, phase: 0.0, baseAlt: 54, altAmp: 9, scale: 1.05, flapFreq: 6.2, glidePhase: 0.1, wanderAmp: 7, wanderSeed: 1.1 },
  { hubOffsetX: 6, hubOffsetY: -4, rx: 92, ry: 49, tilt: -0.26, omega: 0.27, phase: 0.22, baseAlt: 58, altAmp: 8, scale: 1.0, flapFreq: 6.6, glidePhase: 1.4, wanderAmp: 8, wanderSeed: 2.3 },
  { hubOffsetX: -7, hubOffsetY: 5, rx: 80, ry: 43, tilt: -0.3, omega: 0.27, phase: 0.41, baseAlt: 50, altAmp: 7, scale: 0.94, flapFreq: 6.9, glidePhase: 2.7, wanderAmp: 6, wanderSeed: 3.7 },
  { hubOffsetX: 10, hubOffsetY: 3, rx: 98, ry: 52, tilt: -0.24, omega: 0.27, phase: 0.63, baseAlt: 62, altAmp: 10, scale: 1.08, flapFreq: 6.0, glidePhase: 4.0, wanderAmp: 9, wanderSeed: 4.9 },
  { hubOffsetX: -4, hubOffsetY: -6, rx: 75, ry: 40, tilt: -0.32, omega: 0.27, phase: 0.85, baseAlt: 47, altAmp: 6, scale: 0.9, flapFreq: 7.2, glidePhase: 5.1, wanderAmp: 6, wanderSeed: 6.1 },
  { hubOffsetX: 3, hubOffsetY: 7, rx: 88, ry: 48, tilt: -0.27, omega: 0.27, phase: 1.08, baseAlt: 56, altAmp: 8, scale: 0.97, flapFreq: 6.5, glidePhase: 0.8, wanderAmp: 7, wanderSeed: 7.4 },
  { hubOffsetX: -9, hubOffsetY: -2, rx: 83, ry: 44, tilt: -0.29, omega: 0.27, phase: 1.32, baseAlt: 52, altAmp: 7, scale: 0.92, flapFreq: 6.8, glidePhase: 3.2, wanderAmp: 7, wanderSeed: 8.8 },

  // Three high-soaring coastal scouts circling slightly wider over the open sea & cliff brow
  { hubOffsetX: 24, hubOffsetY: -12, rx: 118, ry: 60, tilt: -0.2, omega: 0.21, phase: 2.6, baseAlt: 72, altAmp: 11, scale: 1.12, flapFreq: 5.8, glidePhase: 2.0, wanderAmp: 11, wanderSeed: 10.2 },
  { hubOffsetX: -14, hubOffsetY: 14, rx: 66, ry: 36, tilt: -0.36, omega: 0.31, phase: 4.1, baseAlt: 43, altAmp: 6, scale: 0.88, flapFreq: 7.4, glidePhase: 4.6, wanderAmp: 5, wanderSeed: 11.7 },
  { hubOffsetX: 16, hubOffsetY: 8, rx: 106, ry: 55, tilt: -0.22, omega: 0.23, phase: 5.2, baseAlt: 66, altAmp: 9, scale: 1.02, flapFreq: 6.1, glidePhase: 5.5, wanderAmp: 9, wanderSeed: 13.1 },
];

interface BirdState {
  gx: number;
  gy: number;
  alt: number;
  vx: number;
  vy: number;
  bank: number;
  flap: number;
  scale: number;
}

function sampleBirdPosition(
  bird: SeabirdSpec,
  t: number
): { gx: number; gy: number; alt: number } {
  // Subtle whole-flock drift riding shifting coastal sea gusts
  const gustX = Math.sin(t * 0.11) * 18 + Math.cos(t * 0.065) * 10;
  const gustY = Math.cos(t * 0.09) * 11;

  const theta = t * bird.omega + bird.phase;
  const localX = Math.cos(theta) * bird.rx;
  const localY = Math.sin(theta) * bird.ry;

  const cosT = Math.cos(bird.tilt);
  const sinT = Math.sin(bird.tilt);
  const rotX = localX * cosT - localY * sinT;
  const rotY = localX * sinT + localY * cosT;

  const wanderX =
    Math.sin(t * 0.42 + bird.wanderSeed) * bird.wanderAmp +
    Math.cos(t * 0.23 + bird.wanderSeed * 1.7) * (bird.wanderAmp * 0.45);
  const wanderY =
    Math.cos(t * 0.37 + bird.wanderSeed * 1.3) * (bird.wanderAmp * 0.65);

  const gx = THERMAL_HUB_X + bird.hubOffsetX + gustX + rotX + wanderX;
  const gy = THERMAL_HUB_Y + bird.hubOffsetY + gustY + rotY + wanderY;
  const alt =
    bird.baseAlt +
    Math.sin(theta + bird.wanderSeed * 0.5) * bird.altAmp +
    Math.cos(t * 0.35 + bird.wanderSeed) * 3.5;

  return { gx, gy, alt };
}

function computeBirdState(bird: SeabirdSpec, timeSec: number): BirdState {
  const dt = 0.08;
  const pPrev = sampleBirdPosition(bird, timeSec - dt);
  const pCurr = sampleBirdPosition(bird, timeSec);
  const pNext = sampleBirdPosition(bird, timeSec + dt);

  const vx = (pNext.gx - pPrev.gx) / (2 * dt);
  const vy = (pNext.gy - pPrev.gy) / (2 * dt);
  const ax = (pNext.gx - 2 * pCurr.gx + pPrev.gx) / (dt * dt);
  const ay = (pNext.gy - 2 * pCurr.gy + pPrev.gy) / (dt * dt);

  // Banking roll proportional to turn curvature (cross product of velocity & acceleration)
  const speedSq = vx * vx + vy * vy + 12;
  const curvature = (vx * ay - vy * ax) / speedSq;
  const bank = Math.max(-0.55, Math.min(0.55, curvature * 1.4));

  // Natural alternating seabird flight: 3-4 wingbeats, then outstretched smooth glide on sea breeze
  const glideCycle = (timeSec * 0.21 + bird.glidePhase) % 1;
  // Flap smoothly during the first ~42% of the cycle, then glide serenely with minimal wingtip flex
  let flapEnvelope = 0;
  if (glideCycle < 0.44) {
    flapEnvelope = Math.sin((glideCycle / 0.44) * Math.PI);
  }
  const flap =
    Math.sin(timeSec * bird.flapFreq + bird.wanderSeed * 2.1) * flapEnvelope;

  return {
    gx: pCurr.gx,
    gy: pCurr.gy,
    alt: pCurr.alt,
    vx,
    vy,
    bank,
    flap,
    scale: bird.scale,
  };
}

function drawSeabirdShadow(ctx: CanvasRenderingContext2D, b: BirdState) {
  // Sunlight from upper-right casts soft shadow down-left on sea/cliff below
  const sx = b.gx - b.alt * 0.4;
  const sy = b.gy + b.alt * 0.22;
  const heading = Math.atan2(b.vy, b.vx);
  const s = b.scale * (1.0 - b.alt * 0.0025);
  const span = (4.6 - Math.abs(b.flap) * 1.1) * s;

  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(heading);
  ctx.fillStyle = 'rgba(15, 28, 36, 0.17)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 1.8 * s, span * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSeabird3D(ctx: CanvasRenderingContext2D, b: BirdState) {
  const sx = b.gx;
  const sy = b.gy - b.alt;
  const heading = Math.atan2(b.vy, b.vx);
  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  const s = b.scale;

  // Oblique 3/4 projection around the bird's airborne center
  // Local +X = forward (nose), +Y = right wing, +Z = straight UP (-Y screen)
  const projBird = (lx: number, ly: number, lz: number): [number, number] => {
    // Apply banking roll around the forward X axis
    const ry = ly * Math.cos(b.bank) - lz * Math.sin(b.bank);
    const rz = ly * Math.sin(b.bank) + lz * Math.cos(b.bank);
    const wx = lx * cosH - ry * sinH;
    const wy = lx * sinH + ry * cosH;
    return [sx + wx, sy + wy * 0.68 - rz];
  };

  // Wing articulation: slight swept gull-arch M-profile + vertical flap deflection
  const span = 5.4 * s;
  const midSpan = 2.65 * s;
  const tipZ = b.flap * 2.15 * s + 0.25 * s;
  const elbowZ = b.flap * 0.85 * s + 0.55 * s;

  const drawWing = (side: -1 | 1) => {
    const rootFront = projBird(0.85 * s, side * 0.35 * s, 0.1 * s);
    const elbowFront = projBird(0.45 * s, side * midSpan, elbowZ);
    const tip = projBird(-1.15 * s, side * span, tipZ);
    const elbowBack = projBird(-0.85 * s, side * midSpan, elbowZ - 0.18 * s);
    const rootBack = projBird(-0.95 * s, side * 0.35 * s, 0);

    // Sun comes from upper-right: wing tilted toward sun gleams crisp warm white,
    // shaded wing shows pale cool coastal gull-grey
    const wingSunlit = side * b.bank <= 0.08;
    const wingFill = wingSunlit ? '#f8f7f0' : '#cfd9df';

    // Main pale gull wing
    ctx.fillStyle = wingFill;
    ctx.strokeStyle = 'rgba(34, 48, 58, 0.42)';
    ctx.lineWidth = 0.32;
    ctx.beginPath();
    ctx.moveTo(rootFront[0], rootFront[1]);
    ctx.quadraticCurveTo(elbowFront[0], elbowFront[1], tip[0], tip[1]);
    ctx.quadraticCurveTo(elbowBack[0], elbowBack[1], rootBack[0], rootBack[1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Signature dark slate-charcoal primary wingtip feather accent
    const outerMidFront = projBird(-0.22 * s, side * (span * 0.72), (elbowZ + tipZ) * 0.52);
    const outerMidBack = projBird(-1.05 * s, side * (span * 0.7), (elbowZ + tipZ) * 0.48);
    ctx.fillStyle = '#323f49';
    ctx.beginPath();
    ctx.moveTo(outerMidFront[0], outerMidFront[1]);
    ctx.lineTo(tip[0], tip[1]);
    ctx.lineTo(outerMidBack[0], outerMidBack[1]);
    ctx.closePath();
    ctx.fill();
  };

  // Draw far wing first, then body, then near wing (proper 3/4 overlap!)
  const farSide: -1 | 1 = cosH >= 0 ? -1 : 1;
  const nearSide: -1 | 1 = farSide === -1 ? 1 : -1;

  drawWing(farSide);

  // Slender white gull torso & tucked tail
  const nose = projBird(1.85 * s, 0, 0.1 * s);
  const tail = projBird(-2.05 * s, 0, -0.05 * s);
  ctx.strokeStyle = '#fcfbf5';
  ctx.lineWidth = 1.05 * s;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tail[0], tail[1]);
  ctx.lineTo(nose[0], nose[1]);
  ctx.stroke();

  drawWing(nearSide);
}

/**
 * Renders a live flock of coastal seabirds (gulls) soaring & banking in the
 * sunlit ocean updrafts around the prominent eastern sea stack and cliff headland.
 */
export function drawAnimatedSeabirds(
  ctx: CanvasRenderingContext2D,
  timeSec: number
) {
  const states: BirdState[] = SEABIRD_FLOCK.map((spec) =>
    computeBirdState(spec, timeSec)
  );

  // 1. Soft airborne shadows projected down-left onto the sea & cliff below
  for (const b of states) {
    drawSeabirdShadow(ctx, b);
  }

  // 2. Draw lower-altitude birds first so higher soaring gulls cross cleanly above them
  states.sort((a, b) => a.alt - b.alt);

  for (const b of states) {
    drawSeabird3D(ctx, b);
  }
}
