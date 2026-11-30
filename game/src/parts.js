// parts.js — the buildable part catalog of Rubble Yard.
// One job: know every part's material, cost, strength and shape, and build
// the verlet bodies for it. Rendering lives in render.js; physics in physics.js.

import { Particle, Constraint, Body } from './physics.js';

/** Material table: density (mass per particle), break strain, look. */
export const MATERIALS = {
  wood: {
    label: 'Wood',
    density: 1.0,
    breakStrain: 0.16, // wooden joints snap under a hard strain
    fill: '#b07a3e',
    dark: '#7d5426',
    light: '#d9a55f',
  },
  steel: {
    label: 'Steel',
    density: 2.2,
    breakStrain: 0.12, // stiffer, but snaps sooner once it yields
    fill: '#8d99a8',
    dark: '#5b6673',
    light: '#c3cedb',
  },
  stone: {
    label: 'Stone',
    density: 2.6,
    breakStrain: 0.05, // heavy and brittle: strong in compression, weak in pull
    fill: '#9a938a',
    dark: '#6e6862',
    light: '#c4beb4',
  },
  rubber: {
    label: 'Rubber',
    density: 0.9,
    breakStrain: 0, // tyres never snap
    fill: '#2e2e33',
    dark: '#17171a',
    light: '#55555e',
  },
  cloth: {
    label: 'Cloth',
    density: 0.4,
    breakStrain: 0,
    fill: '#e2574c',
    dark: '#a83a32',
    light: '#f28b80',
  },
  iron: {
    label: 'Iron',
    density: 3.4,
    breakStrain: 0,
    fill: '#4a4a52',
    dark: '#2c2c33',
    light: '#7a7a88',
  },
};

/**
 * The toolbar catalog. Each entry: id, name, short key, cost in scrap,
 * a one-line tip the HUD shows, and which builder makes it.
 * Order here is the toolbar order on screen.
 */
export const PART_CATALOG = [
  { id: 'beam-wood', name: 'Wood Beam', key: '1', cost: 2, tip: 'Light and springy. Drag between two points to span a gap.', builder: 'beam', material: 'wood' },
  { id: 'beam-steel', name: 'Steel Beam', key: '2', cost: 4, tip: 'Heavy and stiff. Holds a load, snaps if it bends too far.', builder: 'beam', material: 'steel' },
  { id: 'block', name: 'Stone Block', key: '3', cost: 3, tip: 'A solid brick. Stack it, stand on it, drop it on things.', builder: 'block', material: 'stone' },
  { id: 'wheel', name: 'Wheel', key: '4', cost: 3, tip: 'Rolls downhill. Pin it under a beam to make a cart.', builder: 'wheel', material: 'rubber' },
  { id: 'spring', name: 'Spring', key: '5', cost: 3, tip: 'Bouncy link. Drag between two points to join them with a spring.', builder: 'spring', material: 'steel' },
  { id: 'rope', name: 'Rope', key: '6', cost: 1, tip: 'Holds when pulled, goes slack when pushed. Hang things from it.', builder: 'rope', material: 'cloth' },
  { id: 'balloon', name: 'Balloon', key: '7', cost: 3, tip: 'Floats up. Tie it on with a rope to lift light things — one balloon will not lift a beam.', builder: 'balloon', material: 'cloth' },
  { id: 'ball', name: 'Steel Ball', key: '8', cost: 2, tip: 'A heavy ball. Drop it from high up and watch things fall apart.', builder: 'ball', material: 'iron' },
  { id: 'bomb', name: 'Powder Keg', key: '9', cost: 5, tip: 'Explodes on a hard hit. One keg clears a whole wall.', builder: 'bomb', material: 'iron' },
  { id: 'wrecker', name: 'Wrecking Ball', key: '0', cost: 6, tip: 'A crane ball on a chain. Swing it into the tower.', builder: 'wrecker', material: 'iron' },
];

export function partById(id) {
  return PART_CATALOG.find((p) => p.id === id) || PART_CATALOG[0];
}

/** Make a particle that belongs to a body, with the material's density. */
function makeParticle(x, y, material, radius = 5) {
  return new Particle(x, y, MATERIALS[material].density, radius);
}

/** A beam between two points: particles along its length (so wheels roll
 *  smoothly over it), rigid joints that can snap, and an end-to-end tie.
 *  Particle spacing stays ~12 px no matter the length (v2): a 220 px beam
 *  built from 7 particles has 36 px gaps that a wheel falls straight
 *  through, so the count scales with length (7 for a short beam, ~19 for
 *  a full-span one). */
export function buildBeam(x1, y1, x2, y2, material, thickness = 10) {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const body = new Body('beam', material);
  const n = Math.min(25, Math.max(7, Math.ceil(len / 12) + 1));
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    pts.push(makeParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, material, thickness / 2));
  }
  body.particles = pts;
  const br = MATERIALS[material].breakStrain;
  const link = (a, b, k = 1) => new Constraint(a, b, 'rigid', k, br);
  body.constraints = [];
  for (let i = 0; i < n - 1; i++) body.constraints.push(link(pts[i], pts[i + 1]));
  const mid = Math.floor((n - 1) / 2);
  body.constraints.push(
    link(pts[0], pts[n - 1], 0.6),
    link(pts[0], pts[mid], 0.8),
    link(pts[mid], pts[n - 1], 0.8),
  );
  body.length = len;
  body.thickness = thickness;
  return body;
}

/** A solid block (a rectangle of four corner particles + a centre one). */
export function buildBlock(cx, cy, w, h, material) {
  const body = new Body('block', material);
  const hw = w / 2;
  const hh = h / 2;
  const tl = makeParticle(cx - hw, cy - hh, material, 6);
  const tr = makeParticle(cx + hw, cy - hh, material, 6);
  const br = makeParticle(cx + hw, cy + hh, material, 6);
  const bl = makeParticle(cx - hw, cy + hh, material, 6);
  const c = makeParticle(cx, cy, material, 6);
  body.particles = [tl, tr, br, bl, c];
  const bs = MATERIALS[material].breakStrain;
  const edge = (p, q) => new Constraint(p, q, 'rigid', 1, bs);
  body.constraints = [
    edge(tl, tr), edge(tr, br), edge(br, bl), edge(bl, tl),
    edge(tl, br), edge(tr, bl),
    edge(tl, c), edge(tr, c), edge(br, c), edge(bl, c),
  ];
  body.width = w;
  body.height = h;
  return body;
}

/** A rolling wheel: one heavy particle with a radius, spokes drawn by spin. */
export function buildWheel(cx, cy, radius = 22) {
  const body = new Body('wheel', 'rubber');
  const p = new Particle(cx, cy, MATERIALS.rubber.density * 2.4, radius);
  body.particles = [p];
  body.radius = radius;
  return body;
}

/** A spring link between two points: stretches, never snaps. */
export function buildSpring(x1, y1, x2, y2) {
  const body = new Body('spring', 'steel');
  const a = makeParticle(x1, y1, 'steel', 5);
  const b = makeParticle(x2, y2, 'steel', 5);
  body.particles = [a, b];
  body.constraints = [new Constraint(a, b, 'spring', 1, 0)];
  body.length = Math.hypot(x2 - x1, y2 - y1);
  return body;
}

/** A rope between two points: a chain of small links, slack when pushed. */
export function buildRope(x1, y1, x2, y2, links = 6) {
  const body = new Body('rope', 'cloth');
  const pts = [];
  for (let i = 0; i <= links; i++) {
    const t = i / links;
    pts.push(makeParticle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 'cloth', 3));
  }
  body.particles = pts;
  body.constraints = [];
  for (let i = 0; i < links; i++) {
    body.constraints.push(new Constraint(pts[i], pts[i + 1], 'rope', 1, 0));
  }
  body.length = Math.hypot(x2 - x1, y2 - y1);
  return body;
}

/** A steel ball: one heavy round particle. */
export function buildBall(cx, cy, radius = 16) {
  const body = new Body('ball', 'iron');
  const p = new Particle(cx, cy, MATERIALS.iron.density * 2.2, radius);
  body.particles = [p];
  body.radius = radius;
  return body;
}

/** A powder keg: a ball that explodes on a hard impact (handled in world.js). */
export function buildBomb(cx, cy, radius = 15) {
  const body = new Body('bomb', 'iron');
  const p = new Particle(cx, cy, MATERIALS.iron.density * 1.6, radius);
  body.particles = [p];
  body.radius = radius;
  return body;
}

/** A balloon: a light particle that floats up, with a short string. */
export function buildBalloon(cx, cy, radius = 20) {
  const body = new Body('balloon', 'cloth');
  const p = new Particle(cx, cy, 0.25, radius);
  body.particles = [p];
  body.radius = radius;
  return body;
}

/**
 * A wrecking ball on a chain from a fixed crane anchor: the anchor is pinned
 * to the sky, the ball swings on rope links and smashes what it hits.
 */
export function buildWrecker(anchorX, anchorY, ballX, ballY, ballRadius = 26) {
  const body = new Body('wrecker', 'iron');
  const anchor = new Particle(anchorX, anchorY, 1, 4);
  anchor.fixed = true;
  const links = 7;
  const pts = [anchor];
  for (let i = 1; i <= links; i++) {
    const t = i / links;
    pts.push(new Particle(anchorX + (ballX - anchorX) * t, anchorY + (ballY - anchorY) * t, 0.6, 3));
  }
  const ball = new Particle(ballX, ballY, MATERIALS.iron.density * 4, ballRadius);
  pts.push(ball);
  body.particles = pts;
  body.constraints = [];
  for (let i = 0; i < pts.length - 1; i++) {
    body.constraints.push(new Constraint(pts[i], pts[i + 1], 'rope', 1, 0));
  }
  body.radius = ballRadius;
  body.length = Math.hypot(ballX - anchorX, ballY - anchorY);
  return body;
}

/** A crate for the bridge challenge: a light wooden box on two wheels,
 *  so it rolls across a deck instead of snagging on every joint.
 *  It is deliberately light (hollow crate): a heavy load would crush a
 *  wooden deck, and the challenge is the bridge, not the crate. */
export function buildCrate(cx, cy, size = 34) {
  const body = buildBlock(cx, cy, size, size, 'wood');
  body.kind = 'crate';
  body.spawnedBy = 'challenge';
  // Hollow out the box: light particles, so the deck it crosses survives.
  for (const p of body.particles) {
    p.mass = 0.6;
    p.invMass = 1 / 0.6;
  }
  const hh = size / 2;
  // Wheels sit just below the box's bottom corners and carry the load.
  const wl = new Particle(cx - 13, cy + hh + 6, 0.8, 10);
  const wr = new Particle(cx + 13, cy + hh + 6, 0.8, 10);
  const bl = body.particles[3];
  const br = body.particles[2];
  const c = body.particles[4];
  body.particles.push(wl, wr);
  const axle = (p, q) => new Constraint(p, q, 'rigid', 1, 0);
  body.constraints.push(
    axle(wl, bl), axle(wl, br), axle(wl, c),
    axle(wr, bl), axle(wr, br), axle(wr, c),
  );
  return body;
}

/** Build one catalog part from a drag (x1,y1) -> (x2,y2). Point parts ignore the drag end. */
export function buildPartFromDrag(partId, x1, y1, x2, y2) {
  const part = partById(partId);
  switch (part.builder) {
    case 'beam':
      return buildBeam(x1, y1, x2, y2, part.material, part.material === 'steel' ? 9 : 12);
    case 'block': {
      const w = Math.max(28, Math.abs(x2 - x1));
      const h = Math.max(28, Math.abs(y2 - y1));
      return buildBlock((x1 + x2) / 2, (y1 + y2) / 2, Math.min(w, 120), Math.min(h, 120), 'stone');
    }
    case 'wheel':
      return buildWheel(x1, y1, 22);
    case 'spring':
      return buildSpring(x1, y1, x2, y2);
    case 'rope':
      return buildRope(x1, y1, x2, y2);
    case 'balloon':
      return buildBalloon(x1, y1, 20);
    case 'ball':
      return buildBall(x1, y1, 16);
    case 'bomb':
      return buildBomb(x1, y1, 15);
    case 'wrecker':
      return buildWrecker(x1, y1 - 190, x1, y1, 26);
    default:
      return buildBeam(x1, y1, x2, y2, 'wood', 12);
  }
}
