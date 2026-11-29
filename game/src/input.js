// input.js — mouse and keyboard for Rubble Yard.
// One job: turn pointer and key events into game actions (pick a tool, drag
// a part into place, grab and fling a body, erase, pause, switch mode).
// Coordinates are in stage space (1280x800), converted from the canvas box.

import { PART_CATALOG, partById } from './parts.js';
import { STAGE_W, STAGE_H, GROUND_Y, TOOLBAR_H } from './world.js';

export class Input {
  constructor(canvas, game, audio) {
    this.canvas = canvas;
    this.game = game;
    this.audio = audio;
    // UI state the renderer reads (toolbar highlight, drag ghost line).
    this.ui = {
      selectedPart: 'beam-wood',
      selectedTool: 'build', // 'build' | 'grab' | 'erase'
      mouse: { x: STAGE_W / 2, y: 300 },
      dragging: false,
      dragStart: null,
      grabbed: null, // particle being dragged by the pointer
      grabOffset: { x: 0, y: 0 },
    };
    this.prevMouse = null; // last pointer spot, for the release flick
    this.prevMouseTime = 0;
    this.attach(canvas);
  }

  attach(canvas) {
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    canvas.addEventListener('pointermove', (e) => this.onMove(e));
    canvas.addEventListener('pointerup', (e) => this.onUp(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => this.onKeyUp(e));
  }

  /** Canvas pixels -> stage coordinates (the canvas is scaled by CSS). */
  toStage(e) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * STAGE_W,
      y: ((e.clientY - r.top) / r.height) * STAGE_H,
    };
  }

  onDown(e) {
    const p = this.toStage(e);
    this.ui.mouse = p;
    // Toolbar clicks pick a part.
    if (p.y < TOOLBAR_H) {
      for (const part of PART_CATALOG) {
        if (part._bx !== undefined && p.x >= part._bx && p.x <= part._bx + part._bw) {
          this.ui.selectedPart = part.id;
          this.ui.selectedTool = 'build';
          this.audio.blip(660, 0.05);
          return;
        }
      }
      return;
    }
    // Side panel: mode tabs and action buttons.
    if (this.clickPanelButton(p)) return;
    // Right-drag (or G tool) grabs and flings bodies.
    if (e.button === 2 || this.ui.selectedTool === 'grab') {
      const grabbed = this.game.grabAt(p.x, p.y);
      if (grabbed) {
        this.ui.grabbed = grabbed;
        this.ui.grabOffset = { x: grabbed.x - p.x, y: grabbed.y - p.y };
        this.ui.dragging = true;
      }
      return;
    }
    // Eraser tool.
    if (this.ui.selectedTool === 'erase') {
      if (this.game.eraseAt(p.x, p.y)) this.audio.blip(220, 0.08);
      return;
    }
    // Build drag starts here (clamped above the ground line).
    this.ui.dragging = true;
    this.ui.dragStart = { x: p.x, y: Math.min(p.y, GROUND_Y - 4) };
  }

  onMove(e) {
    const p = this.toStage(e);
    if (this.ui.grabbed) {
      this.prevMouse = this.ui.mouse;
      this.prevMouseTime = performance.now();
    }
    this.ui.mouse = p;
    if (this.ui.grabbed) {
      const g = this.ui.grabbed;
      const tx = p.x + this.ui.grabOffset.x;
      const ty = p.y + this.ui.grabOffset.y;
      // Drag the particle toward the pointer; its verlet history makes it fling.
      g.px = g.x;
      g.py = g.y;
      g.x += (tx - g.x) * 0.45;
      g.y += (ty - g.y) * 0.45;
    }
  }

  onUp(e) {
    const p = this.toStage(e);
    if (this.ui.grabbed) {
      // Let go with a flick: the particle keeps the pointer's velocity.
      const g = this.ui.grabbed;
      if (this.prevMouse) {
        const dt = Math.max(8, performance.now() - this.prevMouseTime) / 1000;
        const vx = Math.max(-2200, Math.min(2200, (p.x - this.prevMouse.x) / dt));
        const vy = Math.max(-2200, Math.min(2200, (p.y - this.prevMouse.y) / dt));
        g.px = g.x - vx * (1 / 60);
        g.py = g.y - vy * (1 / 60);
      } else {
        g.px = g.x;
        g.py = g.y;
      }
      this.ui.grabbed = null;
      this.ui.dragging = false;
      return;
    }
    this.ui.mouse = p;
    if (this.ui.dragging && this.ui.dragStart) {
      const s = this.ui.dragStart;
      const len = Math.hypot(p.x - s.x, p.y - s.y);
      const part = partById(this.ui.selectedPart);
      const needsDrag = part.builder === 'beam' || part.builder === 'spring' || part.builder === 'rope' || part.builder === 'block';
      if (!needsDrag || len > 24) {
        const body = this.game.placePart(this.ui.selectedPart, s.x, s.y, p.x, Math.min(p.y, GROUND_Y - 4));
        if (body) this.audio.place();
      } else {
        // A click (no drag) drops a point part at the click spot.
        const body = this.game.placePart(this.ui.selectedPart, p.x, p.y, p.x, p.y);
        if (body) this.audio.place();
      }
    }
    this.ui.dragging = false;
    this.ui.dragStart = null;
  }

  /** Mode tabs + action buttons in the left panel. Returns true if handled. */
  clickPanelButton(p) {
    const game = this.game;
    for (const b of game._modeButtons || []) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        if (b.id !== game.mode.id) {
          game.reset(b.id);
          this.audio.blip(520, 0.07);
        }
        return true;
      }
    }
    for (const b of game._actionButtons || []) {
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        if (b.id === 'send') game.sendCrate();
        if (b.id === 'pause') game.world.paused = !game.world.paused;
        if (b.id === 'reset') game.reset(game.mode.id);
        this.audio.blip(520, 0.07);
        return true;
      }
    }
    return false;
  }

  onKey(e) {
    const game = this.game;
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    // Number keys pick a part (the [n] shown under each toolbar button).
    for (const part of PART_CATALOG) {
      if (k === part.key) {
        this.ui.selectedPart = part.id;
        this.ui.selectedTool = 'build';
        return;
      }
    }
    if (k === ' ') {
      game.world.paused = !game.world.paused;
      e.preventDefault();
    } else if (k === 'e') {
      this.ui.selectedTool = this.ui.selectedTool === 'erase' ? 'build' : 'erase';
    } else if (k === 'g') {
      this.ui.selectedTool = this.ui.selectedTool === 'grab' ? 'build' : 'grab';
    } else if (k === 'r') {
      game.reset(game.mode.id);
    } else if (k === 'q') {
      game.windLevel = Math.max(-2, game.windLevel - 1);
    } else if (k === 'w') {
      game.windLevel = Math.min(2, game.windLevel + 1);
    } else if (k === 'm') {
      game.soundOn = !game.soundOn;
      this.audio.enabled = game.soundOn;
    } else if (k === 'enter' && game.mode.id === 'bridge') {
      game.sendCrate();
    }
  }

  onKeyUp() {
    // Nothing held: all keys act on press.
  }
}
