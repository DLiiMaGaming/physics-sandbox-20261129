// world.js — the game state of Rubble Yard: the world, the challenges,
// the scrap budget, the score, and the demo scenes the screenshots use.
// One job: know what is in the yard and whether the player is winning.

import { World, seededRandom, Constraint, GRAVITY } from './physics.js';
import {
  buildBeam, buildBlock, buildWheel, buildSpring, buildRope, buildBalloon,
  buildBall, buildBomb, buildWrecker, buildCrate, buildPartFromDrag,
} from './parts.js';

export const STAGE_W = 1280;
export const STAGE_H = 800;
export const GROUND_Y = 668;
export const TOOLBAR_H = 64;

/** The three challenges plus free play. */
export const MODES = [
  {
    id: 'bridge',
    name: 'Bridge the Gap',
    goal: 'Span the gap so the crate rolls to the flag. Deck ends nail to the banks — one long beam spans it; overlap beams for a stronger deck. Budget: 12 parts.',
    budget: 12,
    winText: 'The crate crossed! Bridge holds!',
  },
  {
    id: 'topple',
    name: 'Topple the Tower',
    goal: 'Knock 8 of 10 tower blocks out of the tower. 12 scrap: wreckers 6, kegs 5.',
    budget: 12,
    winText: 'Tower down! Demolition complete!',
  },
  {
    id: 'tower',
    name: 'Reach the Star',
    goal: 'Build up and touch the star. Columns with rungs hold — a plain stack sags. Budget: 24 parts. Wood is light — use it.',
    budget: 24,
    winText: 'Star touched! What a tower!',
  },
  {
    id: 'free',
    name: 'Free Play',
    goal: 'No budget, no timer. Build, break, rebuild. Wind is yours to command.',
    budget: 999,
    winText: '',
  },
];

export function modeById(id) {
  return MODES.find((m) => m.id === id) || MODES[0];
}

/**
 * Weld a body's joints to nearby bodies: when a beam end lands within a few
 * pixels of another part's joint, a rigid link joins them, so structures the
 * player builds actually hold together (and can still snap under strain).
 * Only the body's end joints weld — middles stay free, so a beam laid across
 * two posts joins at its ends, not along its length.
 */
export function weldBody(world, body, maxDist = 26) {
  const ends =
    body.kind === 'beam'
      ? [body.particles[0], body.particles[body.particles.length - 1]]
      : body.kind === 'block' || body.kind === 'crate'
        ? body.particles.slice(0, 4)
        : body.kind === 'spring' || body.kind === 'rope'
          ? [body.particles[0], body.particles[body.particles.length - 1]]
          : [];
  for (const ep of ends) {
    let welds = 0;
    for (const other of world.bodies) {
      if (other === body || other.dead) continue;
      for (const op of other.particles) {
        if (op.fixed) continue;
        const d = Math.hypot(op.x - ep.x, op.y - ep.y);
        if (d < maxDist && d > 0.01) {
          // Welds are bolted joints: stronger than the wood around them —
          // unbreakable, so a deck holds together at its joints (v2: with
          // the gap now a real hole, the ground no longer props the deck
          // up; the wood links themselves still snap under strain).
          world.constraints.push(new Constraint(ep, op, 'rigid', 1, 0));
          welds++;
          if (welds >= 2) break;
        }
      }
      if (welds >= 2) break;
    }
  }
}

/** Add a body to the world and weld its joints to whatever it touches. */
export function addBodyWelded(world, body) {
  world.addBody(body);
  weldBody(world, body);
  return body;
}

export class Game {
  constructor() {
    this.world = new World(STAGE_W, STAGE_H, GROUND_Y);
    this.mode = modeById('bridge');
    this.scrap = 0; // parts placed this round, against the mode budget
    this.score = 0;
    this.stars = { bridge: 0, topple: 0, tower: 0, free: 0 };
    this.won = false;
    this.winShownAt = 0;
    this.placed = []; // bodies the player placed this round
    this.shake = 0; // screen shake strength, decays in render
    this.flash = 0; // white flash on big explosions
    this.message = ''; // one-line toast shown under the toolbar
    this.messageAt = 0;
    this.soundOn = true;
    this.gravityOn = true;
    this.windLevel = 0; // -2..2, set by the player in free play
    this.crateSent = false;
    this.crate = null;
    this.towerBlocks = []; // blocks of the topple tower, for the win count
    this.star = { x: STAGE_W / 2, y: 150, r: 30, touched: false };
    this.starTouchFrames = 0; // consecutive frames a slow part touches the star
    this.gap = { x0: 560, x1: 760 }; // the bridge gap in the ground
    this.demo = false; // a ?shot= scene is staged (frozen for the screenshot)
    this.reset(this.mode.id);
  }

  reset(modeId) {
    this.mode = modeById(modeId);
    this.world = new World(STAGE_W, STAGE_H, GROUND_Y);
    // Bridge mode has a real gap in the ground (the water floor is in
    // physics.js); other modes have solid ground all the way across.
    this.world.gap = this.mode.id === 'bridge' ? { ...this.gap } : null;
    this.scrap = 0;
    this.won = false;
    this.placed = [];
    this.crateSent = false;
    this.crate = null;
    this.towerBlocks = [];
    this.star.touched = false;
    this.starTouchFrames = 0;
    this.shake = 0;
    this.flash = 0;
    this.message = '';
    this.setupMode();
  }

  /** Build the fixed furniture of the current mode: platforms, tower, star. */
  setupMode() {
    const w = this.world;
    if (this.mode.id === 'topple') {
      // A stone platform and a ten-block tower to knock down.
      const platform = buildBlock(980, GROUND_Y - 14, 180, 28, 'stone');
      platform.spawnedBy = 'challenge';
      w.addBody(platform);
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 2; col++) {
          const b = buildBlock(930 + col * 62, GROUND_Y - 48 - row * 56, 56, 50, 'stone');
          b.spawnedBy = 'challenge';
          // Home position: a block counts as toppled once it has moved well
          // away from where the tower stood.
          const c = b.particles[4];
          b.homeX = c.x;
          b.homeY = c.y;
          this.towerBlocks.push(b);
          w.addBody(b);
        }
      }
      // A flag on the platform so the player sees the target zone.
      this.flag = { x: 980, y: GROUND_Y - 300 };
    }
    if (this.mode.id === 'tower') {
      this.star = { x: STAGE_W / 2, y: 220, r: 30, touched: false };
      // Two starter blocks so the first beam has somewhere to sit.
      for (const x of [STAGE_W / 2 - 90, STAGE_W / 2 + 90]) {
        const b = buildBlock(x, GROUND_Y - 24, 64, 48, 'stone');
        b.spawnedBy = 'challenge';
        w.addBody(b);
      }
    }
    if (this.mode.id === 'bridge') {
      this.crate = null;
      this.crateSent = false;
      this.flag = { x: 830, y: GROUND_Y - 90 };
    }
  }

  /** Snap a drag endpoint to the nearest existing joint (within 40 px),
   *  so beams land exactly on joints and structures connect instead of
   *  hovering a few pixels off. Returns the snapped (or original) point. */
  snapPoint(x, y, maxDist = 40) {
    let best = null;
    let bestD = maxDist;
    for (const b of this.world.bodies) {
      for (const p of b.particles) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }
    return best ? { x: best.x, y: best.y } : { x, y };
  }

  /** Nail a beam/block end to solid ground: an end particle that rests on
   *  the grass becomes fixed, so a bridge deck stays put on its banks and
   *  a tower base stands firm. Ends over the bridge gap do not nail.
   *  Nailed parts can still be erased; they just cannot be dragged away. */
  nailToGround(body) {
    if (body.kind !== 'beam' && body.kind !== 'block' && body.kind !== 'crate') return;
    const ends =
      body.kind === 'beam'
        ? [body.particles[0], body.particles[body.particles.length - 1]]
        : body.particles.slice(0, 4);
    for (const p of ends) {
      const overGap =
        this.mode.id === 'bridge' && p.x > this.gap.x0 && p.x < this.gap.x1;
      if (!overGap && p.y >= GROUND_Y - 12) {
        p.fixed = true;
      }
    }
  }

  /** Place a part the player dragged. Returns the body or null (over budget). */
  placePart(partId, x1, y1, x2, y2) {
    const cost = partCost(partId);
    if (this.scrap + cost > this.mode.budget) {
      this.say('Not enough scrap for that part — erase something first.');
      return null;
    }
    // Drag parts snap their ends to nearby joints; point parts stay put.
    // Blocks are placed by their box, not snapped (their corners weld anyway).
    const dragParts = ['beam-wood', 'beam-steel', 'spring', 'rope'];
    if (dragParts.includes(partId)) {
      const s = this.snapPoint(x1, y1);
      const e = this.snapPoint(x2, y2);
      x1 = s.x;
      y1 = s.y;
      x2 = e.x;
      y2 = e.y;
    }
    const body = buildPartFromDrag(partId, x1, y1, x2, y2);
    body.spawnedBy = 'player';
    this.world.addBody(body);
    weldBody(this.world, body);
    this.nailToGround(body);
    this.placed.push(body);
    this.scrap += cost;
    return body;
  }

  eraseAt(x, y) {
    let best = null;
    let bestD = 30;
    for (const b of this.world.bodies) {
      if (b.spawnedBy !== 'player') continue;
      for (const p of b.particles) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
    }
    if (best) {
      const cost = partCostForBody(best);
      this.world.removeBody(best);
      this.placed = this.placed.filter((b) => b !== best);
      this.scrap = Math.max(0, this.scrap - cost);
      return true;
    }
    return false;
  }

  /** Grab the nearest player body particle for dragging. */
  grabAt(x, y) {
    let best = null;
    let bestD = 26;
    for (const b of this.world.bodies) {
      for (const p of b.particles) {
        if (p.fixed) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
    }
    return best;
  }

  say(text) {
    this.message = text;
    this.messageAt = this.world.time;
  }

  /** Send the bridge crate rolling from the left bank. */
  sendCrate() {
    if (this.mode.id !== 'bridge' || this.crateSent) return;
    this.crateSent = true;
    const crate = buildCrate(480, GROUND_Y - 60);
    for (const p of crate.particles) p.px -= 7; // a running start to the right
    this.crate = crate;
    this.world.addBody(crate);
    this.say('Crate rolling! Hold your breath…');
  }

  /** One fixed step of the simulation, plus challenge win checks. */
  step(dt) {
    this.world.wind = this.windLevel * 260;
    // Balloons float (v2): a balloon particle gets lift 32x its own weight.
    // A free balloon rises to the 4 px/step cap; a balloon roped to one wood
    // block lifts it slowly; roped to a beam (or a 3-block tower) it cannot
    // lift the load — the honest limit the balloon tip promises.
    for (const b of this.world.bodies) {
      if (b.kind !== 'balloon') continue;
      for (const p of b.particles) {
        if (!p.fixed) p.fy -= p.mass * GRAVITY * 32;
      }
    }
    // Bombs need their pre-step speed: the ground clamp eats it afterwards.
    const bombSpeed = new Map();
    for (const b of this.world.bodies) {
      if (b.kind !== 'bomb') continue;
      const p = b.particles[0];
      bombSpeed.set(b.id, Math.hypot(p.x - p.px, p.y - p.py) / dt);
    }
    this.world.step(dt);
    // Cap the balloon rise speed so a free balloon does not rocket away:
    // clamp the actual per-step displacement (the lift re-applies every
    // step, so clamping only the inherited velocity would not hold).
    for (const b of this.world.bodies) {
      if (b.kind !== 'balloon') continue;
      for (const p of b.particles) {
        if (p.y - p.py < -4) p.y = p.py - 4;
      }
    }
    // Bombs go off on a hard hit.
    for (const b of [...this.world.bodies]) {
      if (b.kind !== 'bomb' || b.dead) continue;
      const p = b.particles[0];
      const speed = bombSpeed.get(b.id) || 0;
      const hitGround = p.y >= GROUND_Y - p.radius - 1 && speed > 240;
      if (hitGround) {
        const x = p.x;
        const y = p.y;
        this.world.removeBody(b);
        this.world.explode(x, y, 190, 900);
        this.shake = Math.max(this.shake, 14);
        this.flash = 0.25;
        this.say('BOOM!');
      }
    }
    // Impact shake + dust hooks are read from world.events by render/audio.
    for (const e of this.world.events) {
      if (e.type === 'explode') this.shake = Math.max(this.shake, 16);
      else if (e.type === 'impact' && e.strength > 14) this.shake = Math.max(this.shake, 4);
    }
    this.checkWin();
    this.shake *= 0.88;
    this.flash = Math.max(0, this.flash - dt);
  }

  checkWin() {
    if (this.won) return;
    if (this.mode.id === 'bridge' && this.crate && !this.crate.dead) {
      const c = this.crate.particles[2];
      // The crate must LAND on the right bank (corner near the ground): a
      // crate catapulted or lobbed over the gap no longer counts (v2).
      if (c.x > 830 && c.y > GROUND_Y - 40) {
        this.win('bridge');
      } else if (c.y > GROUND_Y + 40 || c.x < 0) {
        // The crate fell in the gap: let the player rebuild and try again.
        this.world.removeBody(this.crate);
        this.crate = null;
        this.crateSent = false;
        this.say('Splash! The crate fell in. Rebuild the bridge and try again.');
      }
    }
    if (this.mode.id === 'topple') {
      // Toppled = moved well away from where the tower stood (knocked flat,
      // flung off, or buried). Blocks still stacked in place do not count.
      const down = this.towerBlocks.filter((b) => {
        if (b.dead) return true;
        const c = b.particles[4];
        return Math.hypot(c.x - b.homeX, c.y - b.homeY) > 45;
      }).length;
      if (down >= 8) this.win('topple');
    }
    if (this.mode.id === 'tower' && !this.star.touched) {
      // The star counts only when touched by a nearly still part for 30
      // frames in a row (~0.5 s): a tower that falls THROUGH the star on
      // its way down sweeps the zone while still slow, but exits it within
      // a few dozen frames; a genuinely resting tower top stays (v2).
      let touching = false;
      for (const b of this.world.bodies) {
        for (const p of b.particles) {
          const speed = Math.hypot(p.x - p.px, p.y - p.py);
          if (speed < 4 && Math.hypot(p.x - this.star.x, p.y - this.star.y) < this.star.r + 12) {
            touching = true;
            break;
          }
        }
        if (touching) break;
      }
      if (touching) {
        this.starTouchFrames++;
        if (this.starTouchFrames >= 30) {
          this.star.touched = true;
          this.win('tower');
        }
      } else {
        this.starTouchFrames = 0;
      }
    }
  }

  win(modeId) {
    this.won = true;
    this.winShownAt = this.world.time;
    const stars = Math.max(1, 3 - Math.floor(this.scrap / 6));
    this.stars[modeId] = Math.max(this.stars[modeId], stars);
    this.score += 100 * stars;
    this.say(`${this.mode.winText}  +${100 * stars} pts · ${'★'.repeat(stars)}`);
  }

  /** Parts the player placed, for the HUD budget bar. */
  budgetLeft() {
    return this.mode.budget - this.scrap;
  }
}

function partCost(partId) {
  const table = { 'beam-wood': 2, 'beam-steel': 4, block: 3, wheel: 3, spring: 3, rope: 1, balloon: 3, ball: 2, bomb: 5, wrecker: 6 };
  return table[partId] ?? 2;
}

function partCostForBody(body) {
  const table = { beam: 2, block: 3, wheel: 3, spring: 3, rope: 1, balloon: 3, ball: 2, bomb: 5, wrecker: 6, crate: 0 };
  let cost = table[body.kind] ?? 2;
  if (body.kind === 'beam' && body.material === 'steel') cost = 4;
  return cost;
}

// ---------------------------------------------------------------------------
// Demo scenes: deterministic builds used by ?shot= for the screenshots.
// Each builds a lively scene, then runs a fixed number of sim steps so the
// frame a screenshot takes is a real render of the game's own simulation.
// ---------------------------------------------------------------------------

/** Build a tall wooden tower with a crane wrecker mid-swing (cover shot). */
export function demoCover(game) {
  const rng = seededRandom(20261129);
  const w = game.world;
  // A wooden tower, slightly imperfect so it leans as it falls.
  for (let row = 0; row < 7; row++) {
    const y = GROUND_Y - 26 - row * 52;
    const lean = row * 3;
    const left = buildBlock(880 + lean - 30, y, 58, 46, 'wood');
    const right = buildBlock(880 + lean + 30, y, 58, 46, 'wood');
    left.spawnedBy = 'demo';
    right.spawnedBy = 'demo';
    addBodyWelded(w, left);
    addBodyWelded(w, right);
    if (row % 2 === 0) {
      const beam = buildBeam(820 + lean, y - 26, 940 + lean, y - 26, 'wood', 12);
      beam.spawnedBy = 'demo';
      addBodyWelded(w, beam);
    }
  }
  // A steel cart on the left, a balloon lifting a plank, a crane wrecker.
  const cartBeam = buildBeam(300, GROUND_Y - 70, 470, GROUND_Y - 70, 'wood', 12);
  cartBeam.spawnedBy = 'demo';
  addBodyWelded(w, cartBeam);
  const wl = buildWheel(330, GROUND_Y - 30, 24);
  const wr = buildWheel(440, GROUND_Y - 30, 24);
  wl.spawnedBy = 'demo';
  wr.spawnedBy = 'demo';
  addBodyWelded(w, wl);
  addBodyWelded(w, wr);
  const balloon = buildBalloon(560, 300, 22);
  balloon.spawnedBy = 'demo';
  addBodyWelded(w, balloon);
  // A single wood block for the balloon to lift: light enough for one
  // balloon (a beam is not — see the balloon tip). Added before the rope
  // so the rope's bottom end welds to the block's centre particle.
  const liftBlock = buildBlock(560, 450, 56, 50, 'wood');
  liftBlock.spawnedBy = 'demo';
  addBodyWelded(w, liftBlock);
  const rope = buildRope(560, 325, 560, 438, 5);
  rope.spawnedBy = 'demo';
  addBodyWelded(w, rope);
  const wrecker = buildWrecker(880, 120, 700, 300, 26);
  wrecker.spawnedBy = 'demo';
  // Give the ball a swing so it is mid-flight in the shot (~420 px/s).
  wrecker.particles[wrecker.particles.length - 1].px += 7;
  addBodyWelded(w, wrecker);
  // A few loose balls mid-bounce for motion.
  for (let i = 0; i < 3; i++) {
    const b = buildBall(180 + rng() * 200, 200 + rng() * 120, 15);
    b.spawnedBy = 'demo';
    addBodyWelded(w, b);
  }
  runSteps(game, 150);
}

/** A bridge across the gap with the crate halfway over it. */
export function demoBridge(game) {
  game.reset('bridge');
  const w = game.world;
  const rng = seededRandom(77);
  // One long beam spans the gap (v2): its ends nail to the banks, so the
  // crate cannot shove the deck into the water. A single beam reads as a
  // flat deck and holds — a row of short pin-jointed beams sags and snaps
  // now that the gap is a real hole (v1's deck only stood on invisible
  // ground). The beam's dense particles (see parts.js) let the wheels
  // roll smoothly across its whole length.
  const deck = buildBeam(540, GROUND_Y - 2, 760, GROUND_Y - 2, 'wood', 11);
  deck.spawnedBy = 'demo';
  addBodyWelded(w, deck);
  game.nailToGround(deck);
  // The crate starts on the left bank (like a real player sends it) and
  // rolls onto the deck, so the shot catches it mid-crossing.
  const crate = buildCrate(480, GROUND_Y - 60);
  for (const p of crate.particles) p.px -= 7;
  w.addBody(crate);
  game.crate = crate;
  game.crateSent = true;
  const balloon = buildBalloon(980, 430, 20);
  balloon.spawnedBy = 'demo';
  addBodyWelded(w, balloon);
  const ball = buildBall(300 + rng() * 80, 260, 15);
  ball.spawnedBy = 'demo';
  addBodyWelded(w, ball);
  // Freeze early (v2): at ~23 steps the crate is caught mid-span, on the
  // deck, centre-frame — not already crossed and half off-screen. (The
  // crate rolls ~20 px/step, so the mid-span frame is step ~22, not ~62.)
  runSteps(game, 23);
}

/** A tower mid-collapse: blocks flying, dust everywhere, keg just blown. */
export function demoCollapse(game) {
  game.reset('topple');
  const w = game.world;
  // Knock the tower over: a wrecker swung in from the left, and a keg tucked
  // into the tower's base so the blast splits it from the inside.
  const wrecker = buildWrecker(760, 110, 870, 330, 26);
  wrecker.spawnedBy = 'demo';
  const ball = wrecker.particles[wrecker.particles.length - 1];
  ball.px -= 10; // hard swing into the tower (~600 px/s)
  w.addBody(wrecker);
  const keg = buildBomb(960, GROUND_Y - 120, 15);
  keg.spawnedBy = 'demo';
  w.addBody(keg);
  runSteps(game, 20);
  // The keg goes off right as the shot is taken; blocks are still mid-air.
  w.explode(960, GROUND_Y - 120, 250, 1200);
  // The keg is spent: remove it so the shot never shows an unexploded keg
  // sitting in the blast site (v2).
  w.removeBody(keg);
  game.shake = 12;
  // Freeze early (v2): ~16 steps after the blast the blocks are still
  // airborne and the dust is still up — not settled rubble.
  runSteps(game, 16);
  // The tower blocks are the challenge's own; the blast threw them.
  void w;
}

/** A half-built tower with the crane and tools out — the builder's view. */
export function demoBuild(game) {
  game.reset('tower');
  const w = game.world;
  const rng = seededRandom(4242);
  // A half-finished tower: four floors done (v2: one more than v1, so the
  // top reaches visibly closer to the star), the next beam mid-air.
  for (let row = 0; row < 4; row++) {
    const y = GROUND_Y - 50 - row * 56;
    for (const dx of [-62, 0, 62]) {
      const b = buildBlock(640 + dx, y, 56, 50, 'wood');
      b.spawnedBy = 'demo';
      addBodyWelded(w, b);
    }
    const beam = buildBeam(560, y - 28, 720, y - 28, 'steel', 9);
    beam.spawnedBy = 'demo';
    addBodyWelded(w, beam);
  }
  // Loose beams and a wheel waiting to be placed, a balloon overhead.
  const spare1 = buildBeam(300, GROUND_Y - 8, 420, GROUND_Y - 8, 'wood', 12);
  const spare2 = buildBeam(310, GROUND_Y - 60, 430, GROUND_Y - 40, 'steel', 9);
  spare1.spawnedBy = 'demo';
  spare2.spawnedBy = 'demo';
  addBodyWelded(w, spare1);
  addBodyWelded(w, spare2);
  const wheel = buildWheel(470, GROUND_Y - 24, 22);
  wheel.spawnedBy = 'demo';
  addBodyWelded(w, wheel);
  const balloon = buildBalloon(950, 430, 22);
  balloon.spawnedBy = 'demo';
  addBodyWelded(w, balloon);
  // The balloon lifts a single spare wood block on a rope (v2): the shot
  // shows a block being carried up mid-air. Block first, so the rope's
  // bottom end welds to the block's centre particle.
  const liftBlock = buildBlock(950, 525, 56, 50, 'wood');
  liftBlock.spawnedBy = 'demo';
  addBodyWelded(w, liftBlock);
  const liftRope = buildRope(950, 455, 950, 513, 5);
  liftRope.spawnedBy = 'demo';
  addBodyWelded(w, liftRope);
  // The spring stands upright against the tower (v2), welded at its top to
  // the starter block's corner, instead of lying on the ground.
  const spring = buildSpring(715, GROUND_Y, 715, GROUND_Y - 46);
  spring.spawnedBy = 'demo';
  addBodyWelded(w, spring);
  const ball = buildBall(200 + rng() * 60, 300, 15);
  ball.spawnedBy = 'demo';
  addBodyWelded(w, ball);
  runSteps(game, 70);
}

/** Run the simulation a fixed number of 1/60s steps (deterministic-ish). */
function runSteps(game, n) {
  const dt = 1 / 60;
  for (let i = 0; i < n; i++) game.step(dt);
}
