// main.js — the entry point of Rubble Yard.
// One job: boot the game, run the fixed-step loop, and wire world events to
// sound and dust. Played with mouse + keyboard, no network, no libraries.

import { Game, STAGE_W, STAGE_H } from './world.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { stageShot, shotTitle } from './shots.js';

const canvas = document.getElementById('yard');
canvas.width = STAGE_W;
canvas.height = STAGE_H;

const staged = stageShot(window.location.href);
const game = staged ? staged.game : new Game();
if (staged) document.title = shotTitle(staged.shot);

const renderer = new Renderer(canvas);
const audio = new SoundBank();
const input = new Input(canvas, game, audio);

// First gesture unlocks audio (browsers block sound before interaction).
window.addEventListener('pointerdown', () => audio.ensure(), { once: true });
window.addEventListener('keydown', () => audio.ensure(), { once: true });

// Exposed for playtesting in headless Chrome: window.__rubble holds the live
// game, the input state and a snapshot of the world for automated checks.
window.__rubble = {
  game,
  input,
  snapshot() {
    return {
      mode: game.mode.id,
      bodies: game.world.bodies.length,
      particles: game.world.particles.length,
      constraints: game.world.constraints.length,
      score: game.score,
      scrap: game.scrap,
      won: game.won,
      paused: game.world.paused,
    };
  },
};

let last = performance.now();
let acc = 0;
const STEP = 1 / 60;
let lastWinState = false;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let steps = 0;
  while (acc >= STEP && steps < 5) {
    game.step(STEP);
    acc -= STEP;
    steps++;
  }
  // World events -> sound + dust, once per frame.
  for (const e of game.world.events) {
    if (e.type === 'break') {
      renderer.spawnSplinters(e.x, e.y, 10, '#b07a3e');
      audio.playEvent(e);
    } else if (e.type === 'impact' && e.strength > 9) {
      renderer.spawnDust(e.x, e.y, Math.min(10, Math.round(e.strength / 2)));
      if (e.strength > 16) audio.playEvent(e);
    } else if (e.type === 'explode') {
      renderer.spawnSparks(e.x, e.y, 26);
      renderer.spawnDust(e.x, e.y, 18, '#8a8a8a');
      audio.playEvent(e);
    }
  }
  if (game.won && !lastWinState) audio.win();
  lastWinState = game.won;
  renderer.draw(game, input.ui, dt);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
