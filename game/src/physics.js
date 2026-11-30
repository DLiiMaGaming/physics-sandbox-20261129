// physics.js — a small verlet physics engine for Rubble Yard.
// One job: move particles, satisfy constraints, resolve collisions, break
// over-stressed joints. No DOM, no rendering here, so it can be unit-tested
// in plain Node. All units are pixels, seconds and (for mass) arbitrary units.

export const GRAVITY = 1500; // px / s^2, feels weighty on a 1280x800 stage

let nextParticleId = 1;
let nextConstraintId = 1;
let nextBodyId = 1;

/** A point mass. px/py hold the previous position (verlet integration). */
export class Particle {
  constructor(x, y, mass = 1, radius = 5) {
    this.id = nextParticleId++;
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.mass = mass;
    this.invMass = mass > 0 ? 1 / mass : 0;
    this.radius = radius;
    this.fixed = false; // anchored in the world (nails, crane anchors)
    this.fx = 0; // extra force accumulated this step (wind, buoyancy, blast)
    this.fy = 0;
    this.bodyId = 0; // the body this particle belongs to (0 = loose)
    this.resting = false; // touching ground or a slow surface this step
    this.sleep = 0; // frames spent nearly still, used to calm jitter
  }
  addForce(fx, fy) {
    this.fx += fx;
    this.fy += fy;
  }
}

/**
 * A link between two particles.
 * type 'rigid'  — a beam or frame edge: holds its length, snaps when strained.
 * type 'spring' — stretches and pulls back, never snaps.
 * type 'rope'   — only pulls when stretched past its rest length (goes slack).
 */
export class Constraint {
  constructor(a, b, type = 'rigid', stiffness = 1, breakStrain = 0) {
    this.id = nextConstraintId++;
    this.a = a;
    this.b = b;
    this.type = type;
    this.stiffness = stiffness;
    this.rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.breakStrain = breakStrain; // 0 = unbreakable; else strain fraction that snaps it
    this.broken = false;
    this.strain = 0; // strain measured on the last solve, for break + sound cues
    this.bodyId = 0;
  }
  currentLength() {
    return Math.hypot(this.b.x - this.a.x, this.b.y - this.a.y);
  }
}

/** A rendered shape: a set of particles + constraints + a draw recipe. */
export class Body {
  constructor(kind, material) {
    this.id = nextBodyId++;
    this.kind = kind; // 'beam' | 'block' | 'wheel' | 'ball' | 'balloon' | 'bomb' | 'crate'
    this.material = material; // 'wood' | 'steel' | 'stone' | 'rubber' | 'cloth' | 'iron'
    this.particles = [];
    this.constraints = [];
    this.radius = 0; // for round bodies
    this.width = 0; // for blocks (local x size)
    this.height = 0; // for blocks (local y size)
    this.length = 0; // for beams
    this.thickness = 0; // for beams
    this.dead = false; // removed from the world
    this.spawnedBy = 'player'; // 'player' | 'challenge' | 'demo'
    this.bornAt = 0; // sim time, for fade-in / age effects
    this.spin = 0; // wheel spoke angle, advanced from rolling
    this.flash = 0; // hit flash timer, drives the impact glow
  }
}

/** The world: particles, constraints, bodies, ground, wind and blast events. */
export class World {
  constructor(width, height, groundY) {
    this.width = width;
    this.height = height;
    this.groundY = groundY;
    this.particles = [];
    this.constraints = [];
    this.bodies = [];
    this.time = 0;
    this.iterations = 12; // constraint solver passes per step (stiff towers need them)
    this.wind = 0; // horizontal wind force, px/s^2, set by the player
    this.paused = false;
    this.gap = null; // {x0, x1} in bridge mode: a real hole in the ground;
    // null elsewhere. Particles over the gap fall into the water below.
    this.events = []; // {type:'break'|'impact'|'explode', x, y, strength, ...}
    this.stats = { breaks: 0, impacts: 0, explosions: 0 };
    this.gravityScale = 1;
  }

  addBody(body) {
    body.bornAt = this.time;
    for (const p of body.particles) {
      p.bodyId = body.id;
      this.particles.push(p);
    }
    for (const c of body.constraints) {
      c.bodyId = body.id;
      this.constraints.push(c);
    }
    this.bodies.push(body);
    return body;
  }

  removeBody(body) {
    body.dead = true;
    const ids = new Set(body.particles.map((p) => p.id));
    this.particles = this.particles.filter((p) => !ids.has(p.id));
    this.constraints = this.constraints.filter((c) => !c.broken && !ids.has(c.a.id) && !ids.has(c.b.id));
    this.bodies = this.bodies.filter((b) => b !== body);
  }

  /** Apply a radial blast: pushes particles away, strains nearby joints. */
  explode(x, y, radius, power) {
    this.events.push({ type: 'explode', x, y, strength: power });
    this.stats.explosions++;
    for (const p of this.particles) {
      if (p.fixed || p.invMass === 0) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d < radius && d > 0.01) {
        const fall = 1 - d / radius;
        const push = power * fall;
        p.px -= (dx / d) * push * 0.016;
        p.py -= (dy / d) * push * 0.016;
      }
    }
  }

  step(dt) {
    if (this.paused) return;
    this.time += dt;
    this.events.length = 0;
    const g = GRAVITY * this.gravityScale;

    // 1. Integrate: verlet with gravity, wind and accumulated forces.
    for (const p of this.particles) {
      if (p.fixed) {
        p.px = p.x;
        p.py = p.y;
        p.fx = 0;
        p.fy = 0;
        continue;
      }
      const vx = (p.x - p.px) * 0.9975;
      const vy = (p.y - p.py) * 0.9975;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + (p.fx * p.invMass + this.wind) * dt * dt;
      p.y += vy + (p.fy * p.invMass + g) * dt * dt;
      p.fx = 0;
      p.fy = 0;
      p.resting = false;
    }

    // 2. Satisfy constraints, several passes for a stiff, fair structure.
    for (let iter = 0; iter < this.iterations; iter++) {
      for (const c of this.constraints) {
        if (c.broken) continue;
        solveConstraint(c);
      }
    }

    // 3. Break joints strained past their limit (only checked once per step).
    for (const c of this.constraints) {
      if (c.broken || c.breakStrain <= 0) continue;
      const len = c.currentLength();
      const strain = Math.abs(len - c.rest) / c.rest;
      c.strain = strain;
      if (strain > c.breakStrain) {
        c.broken = true;
        this.stats.breaks++;
        this.events.push({
          type: 'break',
          x: (c.a.x + c.b.x) / 2,
          y: (c.a.y + c.b.y) / 2,
          strength: strain,
        });
      }
    }
    if (this.constraints.some((c) => c.broken)) {
      this.constraints = this.constraints.filter((c) => !c.broken);
    }

    // 4. Collisions: ground, walls, particle-vs-particle (round bodies).
    collideParticles(this);
  }
}

/** One constraint solve pass: pull the two ends toward their rest length. */
function solveConstraint(c) {
  const { a, b } = c;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.0001) return;
  if (c.type === 'rope' && dist <= c.rest) return; // slack rope does nothing
  const diff = (dist - c.rest) / dist;
  const wSum = a.invMass + b.invMass;
  if (wSum === 0) return;
  const k = c.stiffness * (c.type === 'spring' ? 0.35 : 1);
  const offX = dx * diff * k;
  const offY = dy * diff * k;
  if (!a.fixed) {
    a.x += offX * (a.invMass / wSum);
    a.y += offY * (a.invMass / wSum);
  }
  if (!b.fixed) {
    b.x -= offX * (b.invMass / wSum);
    b.y -= offY * (b.invMass / wSum);
  }
}

/** Ground, side walls, ceiling and round-particle collisions. */
function collideParticles(world) {
  const ps = world.particles;
  // Ground + walls.
  for (const p of ps) {
    if (p.fixed) continue;
    // In bridge mode the gap is a real hole: a particle over it falls into
    // the water and sinks to the water floor (groundY + 100) instead of
    // rolling on invisible ground. Elsewhere the floor is the grass line.
    const overGap = world.gap && p.x > world.gap.x0 && p.x < world.gap.x1;
    const floor = overGap ? world.groundY + 100 - p.radius : world.groundY - p.radius;
    if (p.y > floor) {
      const impact = p.y - p.py; // how fast it hit, for sound + dust
      p.y = floor;
      p.py = p.y + impact * 0.25; // small bounce keeps the landing readable
      p.resting = true;
      // Static friction: a slow particle stops drifting on the ground.
      const vx = p.x - p.px;
      if (Math.abs(vx) < 2) p.px = p.x;
      if (impact > 6) {
        world.events.push({ type: 'impact', x: p.x, y: floor, strength: impact });
        world.stats.impacts++;
      }
    }
    if (p.x < p.radius) {
      p.x = p.radius;
    } else if (p.x > world.width - p.radius) {
      p.x = world.width - p.radius;
    }
    if (p.y < p.radius) p.y = p.radius;
  }
  // Round bodies push each other apart (cheap O(n^2) over loose particles;
  // structural particles are kept apart by their own constraints).
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i];
    for (let j = i + 1; j < ps.length; j++) {
      const b = ps[j];
      if (a.bodyId !== 0 && a.bodyId === b.bodyId) continue; // same body, constrained already
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minD = a.radius + b.radius;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD || d2 < 0.0001) continue;
      const d = Math.sqrt(d2);
      const push = (minD - d) / d;
      const wSum = a.invMass + b.invMass;
      if (wSum === 0) continue;
      const ax = dx * push * (a.invMass / wSum);
      const ay = dy * push * (a.invMass / wSum);
      const bx = dx * push * (b.invMass / wSum);
      const by = dy * push * (b.invMass / wSum);
      if (!a.fixed) {
        a.x -= ax;
        a.y -= ay;
      }
      if (!b.fixed) {
        b.x += bx;
        b.y += by;
      }
      // Static friction between slow bodies: keeps stacked blocks from
      // creeping off each other on their round corners.
      const rvx = (b.x - b.px) - (a.x - a.px);
      const rvy = (b.y - b.py) - (a.y - a.py);
      if (Math.abs(rvx) < 2 && Math.abs(rvy) < 2) {
        for (const p of [a, b]) {
          if (p.fixed) continue;
          p.px = p.x - (p.x - p.px) * 0.5;
          p.py = p.y - (p.y - p.py) * 0.5;
        }
      }
      if (Math.abs(a.x - a.px) + Math.abs(b.x - b.px) > 4) {
        world.events.push({
          type: 'impact',
          x: (a.x + b.x) / 2,
          y: (a.y + b.y) / 2,
          strength: 4,
        });
      }
    }
  }
}

/** Seeded random (mulberry32) so demo scenes render the same every time. */
export function seededRandom(seed) {
  let s = seed >>> 0;
  return function () {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Clamp helper used by builders and the UI. */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
