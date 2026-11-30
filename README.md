[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/DLiiMaGaming/physics-sandbox-20261129/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/DLiiMaGaming/physics-sandbox-20261129/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# Rubble Yard — a physics sandbox game

Build, break, rebuild. Rubble Yard is a 2D physics sandbox that runs
entirely offline in a desktop browser from its own static files: no network
requests, no libraries, just a canvas and a small verlet physics engine
written for this game.

## Play

Open `game/index.html` (or serve the `game/` folder with any static server)
and play with mouse and keyboard:

- **Build** — pick a part in the toolbar (keys 1–0) and drag to place it.
  Beam ends snap to nearby joints, and ends resting on the grass nail down,
  so bridges and towers actually hold together.
- **Break** — drop steel balls and powder kegs, swing the wrecking ball,
  or just watch a tower you built lean too far and come down.
- **Grab** — right-drag any part to pick it up and fling it.
- **Erase** — press E and click a part to remove it (and refund its scrap).

## Parts

Wood Beam, Steel Beam, Stone Block, Wheel, Spring, Rope, Balloon,
Steel Ball, Powder Keg, Wrecking Ball. Wood is light and springy, steel is
stiff, stone is heavy and brittle, ropes hold only when pulled, balloons
lift light loads.

## Challenges

- **Bridge the Gap** — span the water so the crate rolls to the flag.
- **Topple the Tower** — knock 8 of 10 tower blocks out of the tower.
- **Reach the Star** — build up and touch the star.
- **Free Play** — no budget, no timer. Wind is yours (Q/W).

## Screenshots

The four screenshots in `screenshots/` are real renders of the game's own
code in a browser (`?shot=cover|collapse|bridge|build` stages each scene
and freezes it for the shot).

## Entry

This repository is an entry for [make.fun's "Make the best physics sandbox
game" bounty](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
(`best-physics-sandbox-game-20261129-0300`). `main.ts` hands
the game in: it copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` with the kit's `vendor/makefun-game.ts` library.

Run it locally with:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```
