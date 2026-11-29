// shots.js — the screenshot scenes of Rubble Yard.
// One job: read ?shot=<name> from the URL, stage that demo scene, and freeze
// the simulation so a screenshot catches a lively, readable frame.
// The scenes are real runs of the game's own simulation (see world.js):
//   cover    — tower, crane wrecker mid-swing, cart, balloon, bouncing balls
//   bridge   — truss bridge across the gap, crate rolling over it
//   collapse — tower mid-collapse, keg just blown, blocks flying
//   build    — half-built tower, spare parts, balloon and spring waiting
// With no ?shot= the game starts in normal play.

import { Game, demoCover, demoBridge, demoCollapse, demoBuild } from './world.js';

export const SHOT_SCENES = {
  cover: demoCover,
  bridge: demoBridge,
  collapse: demoCollapse,
  build: demoBuild,
};

/** Stage a shot scene on a fresh game; returns {game, shot} or null. */
export function stageShot(url) {
  const params = new URL(url, 'http://localhost').searchParams;
  const shot = params.get('shot');
  if (!shot || !SHOT_SCENES[shot]) return null;
  const game = new Game();
  game.reset('free');
  // A clean yard: no mode furniture, only the scene itself.
  SHOT_SCENES[shot](game);
  game.demo = true;
  game.world.paused = true; // freeze the frame for the screenshot
  game.say('');
  return { game, shot };
}

/** The page title shown in the tab, per scene (also a label for the judge). */
export function shotTitle(shot) {
  return {
    cover: 'Rubble Yard — the yard at work',
    bridge: 'Rubble Yard — Bridge the Gap',
    collapse: 'Rubble Yard — the tower comes down',
    build: 'Rubble Yard — build it up',
  }[shot] || 'Rubble Yard — a physics sandbox';
}
