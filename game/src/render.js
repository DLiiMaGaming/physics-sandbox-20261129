// render.js — everything Rubble Yard draws on its canvas.
// One job: turn the world into a picture: sky, ground, textured materials,
// impact effects, the build toolbar and the HUD. No simulation here.

import { STAGE_W, STAGE_H, GROUND_Y, TOOLBAR_H } from './world.js';
import { PART_CATALOG, MATERIALS } from './parts.js';

/** A tiny particle for dust, splinters and sparks (render-side only). */
export class Effect {
  constructor(x, y, vx, vy, life, size, color) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.life = life;
    this.maxLife = life;
    this.size = size;
    this.color = color;
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.effects = [];
    this.clouds = [
      { x: 120, y: 110, s: 1.2 },
      { x: 480, y: 80, s: 0.9 },
      { x: 830, y: 130, s: 1.4 },
      { x: 1120, y: 90, s: 1.0 },
    ];
  }

  spawnDust(x, y, n, color = '#b9a98c') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 70;
      this.effects.push(new Effect(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 30, 0.5 + Math.random() * 0.5, 2 + Math.random() * 4, color));
    }
  }

  spawnSplinters(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 180;
      this.effects.push(new Effect(x, y, Math.cos(a) * sp, Math.sin(a) * sp - 60, 0.4 + Math.random() * 0.4, 2 + Math.random() * 3, color));
    }
  }

  spawnSparks(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 120 + Math.random() * 260;
      this.effects.push(new Effect(x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.3 + Math.random() * 0.3, 2 + Math.random() * 3, '#ffb347'));
    }
  }

  /** Draw one frame: world first, then UI. `ui` carries toolbar/HUD state. */
  draw(game, ui, dt) {
    const ctx = this.ctx;
    ctx.save();
    // Screen shake: a few pixels of offset that decay with game.shake.
    if (game.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    }
    this.drawSky(ctx);
    this.drawBackdrop(ctx, game);
    this.drawGround(ctx, game);
    this.drawBodies(ctx, game);
    this.drawEffects(ctx, dt);
    this.drawDragPreview(ctx, ui);
    ctx.restore();
    this.drawToolbar(ctx, game, ui);
    this.drawSidePanel(ctx, game, ui);
    this.drawHud(ctx, game, ui);
    if (game.flash > 0) {
      ctx.fillStyle = `rgba(255,240,200,${(game.flash * 2.4).toFixed(3)})`;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    }
  }

  drawSky(ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, STAGE_H);
    sky.addColorStop(0, '#7ec8f2');
    sky.addColorStop(0.55, '#bfe6f7');
    sky.addColorStop(1, '#f6e8c8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    // Sun with a soft halo.
    const halo = ctx.createRadialGradient(1120, 96, 10, 1120, 96, 90);
    halo.addColorStop(0, 'rgba(255,236,160,0.95)');
    halo.addColorStop(1, 'rgba(255,236,160,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(1010, 0, 220, 200);
    ctx.fillStyle = '#ffdf6b';
    ctx.beginPath();
    ctx.arc(1120, 96, 34, 0, Math.PI * 2);
    ctx.fill();
    // Drifting clouds.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const c of this.clouds) {
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, 52 * c.s, 18 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + 34 * c.s, c.y + 6 * c.s, 36 * c.s, 14 * c.s, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - 36 * c.s, c.y + 7 * c.s, 30 * c.s, 12 * c.s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawBackdrop(ctx, game) {
    // Distant hills + a crane silhouette on the horizon.
    ctx.fillStyle = '#8fc97e';
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.quadraticCurveTo(220, GROUND_Y - 150, 480, GROUND_Y);
    ctx.quadraticCurveTo(760, GROUND_Y - 110, 1040, GROUND_Y);
    ctx.quadraticCurveTo(1180, GROUND_Y - 60, STAGE_W, GROUND_Y - 30);
    ctx.lineTo(STAGE_W, GROUND_Y);
    ctx.closePath();
    ctx.fill();
    // The yard crane the wrecking ball hangs from (drawn behind the ball).
    ctx.strokeStyle = '#5b6673';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(880, 30);
    ctx.lineTo(880, 130);
    ctx.lineTo(700, 130);
    ctx.stroke();
    // If a wrecker hangs from an anchor away from the drawn jib (the
    // collapse scene anchors at 760,110), extend the jib to meet it so
    // the chain never hangs from empty sky (v2).
    for (const b of game.world.bodies) {
      if (b.kind !== 'wrecker' || b.dead) continue;
      const a = b.particles[0];
      if (Math.hypot(a.x - 880, a.y - 130) > 30) {
        ctx.beginPath();
        ctx.moveTo(880, 130);
        ctx.lineTo(a.x, a.y);
        ctx.stroke();
      }
      break;
    }
    ctx.fillStyle = '#e2574c';
    ctx.fillRect(862, 96, 36, 26);
    ctx.fillStyle = '#3a3f47';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('CRANE', 856, 90);
    if (game.mode.id === 'tower') this.drawStar(ctx, game);
  }

  drawStar(ctx, game) {
    const s = game.star;
    const pulse = 1 + Math.sin(game.world.time * 3) * 0.08;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = game.star.touched ? '#7be07b' : '#ffd94a';
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? s.r : s.r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#5b4a00';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TOUCH THE STAR', s.x, s.y + s.r + 20);
    ctx.textAlign = 'left';
  }

  drawGround(ctx, game) {
    // Dirt with a grassy top, and the bridge gap (or the topple platform base).
    ctx.fillStyle = '#7a5a35';
    ctx.fillRect(0, GROUND_Y, STAGE_W, STAGE_H - GROUND_Y);
    ctx.fillStyle = '#5d9b4a';
    if (game.mode.id === 'bridge') {
      ctx.fillRect(0, GROUND_Y, game.gap.x0, 10);
      ctx.fillRect(game.gap.x1, GROUND_Y, STAGE_W - game.gap.x1, 10);
      // Water in the gap.
      const water = ctx.createLinearGradient(0, GROUND_Y, 0, STAGE_H);
      water.addColorStop(0, '#4aa8d8');
      water.addColorStop(1, '#1d6f9e');
      ctx.fillStyle = water;
      ctx.fillRect(game.gap.x0, GROUND_Y + 10, game.gap.x1 - game.gap.x0, STAGE_H - GROUND_Y - 10);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('~ THE GAP ~', (game.gap.x0 + game.gap.x1) / 2, GROUND_Y + 60);
      ctx.textAlign = 'left';
    } else {
      ctx.fillRect(0, GROUND_Y, STAGE_W, 10);
    }
    // Dirt speckles.
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    for (let x = 20; x < STAGE_W; x += 46) {
      ctx.fillRect(x, GROUND_Y + 26 + ((x * 7) % 60), 8, 4);
    }
    // Faint build grid above the ground.
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1;
    for (let x = 40; x < STAGE_W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, TOOLBAR_H + 8);
      ctx.lineTo(x, GROUND_Y);
      ctx.stroke();
    }
  }

  drawBodies(ctx, game) {
    for (const b of game.world.bodies) {
      if (b.dead) continue;
      if (b.kind === 'beam') this.drawBeam(ctx, b);
      else if (b.kind === 'block' || b.kind === 'crate') this.drawBlock(ctx, b);
      else if (b.kind === 'wheel') this.drawWheel(ctx, b);
      else if (b.kind === 'spring') this.drawSpring(ctx, b);
      else if (b.kind === 'rope') this.drawRope(ctx, b);
      else if (b.kind === 'balloon') this.drawBalloon(ctx, b);
      else if (b.kind === 'ball') this.drawBall(ctx, b);
      else if (b.kind === 'bomb') this.drawBomb(ctx, b);
      else if (b.kind === 'wrecker') this.drawWrecker(ctx, b);
    }
    // The flag marks the goal in bridge / topple modes.
    if (game.flag && (game.mode.id === 'bridge' || game.mode.id === 'topple')) {
      const f = game.flag;
      ctx.strokeStyle = '#3a3f47';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y + 60);
      ctx.lineTo(f.x, f.y - 20);
      ctx.stroke();
      ctx.fillStyle = '#2fae5f';
      ctx.beginPath();
      ctx.moveTo(f.x, f.y - 20);
      ctx.lineTo(f.x + 44, f.y - 8);
      ctx.lineTo(f.x, f.y + 4);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawBeam(ctx, b) {
    const a = b.particles[0];
    const c = b.particles[b.particles.length - 1];
    const m = MATERIALS[b.material];
    const angle = Math.atan2(c.y - a.y, c.x - a.x);
    const len = Math.hypot(c.x - a.x, c.y - a.y);
    const t = b.thickness;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(angle);
    // Body with a grain: base fill, dark edge, light top stripe, grain lines.
    ctx.fillStyle = m.fill;
    ctx.fillRect(0, -t / 2, len, t);
    ctx.fillStyle = m.dark;
    ctx.fillRect(0, t / 2 - 2, len, 2);
    ctx.fillStyle = m.light;
    ctx.fillRect(0, -t / 2, len, 2);
    ctx.strokeStyle = m.dark;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 8; gx < len - 4; gx += 18) {
      ctx.moveTo(gx, -t / 2 + 3);
      ctx.lineTo(gx + 8, t / 2 - 3);
    }
    ctx.stroke();
    // Bolt heads at both ends.
    ctx.fillStyle = '#3a3f47';
    ctx.beginPath();
    ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
    ctx.arc(len - 6, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawJoints(ctx, b);
  }

  drawBlock(ctx, b) {
    const [tl, tr, br, bl] = b.particles;
    const m = MATERIALS[b.material];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fillStyle = m.fill;
    ctx.fill();
    ctx.strokeStyle = m.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Stone speckles / wood grain inside the block.
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    const cx = (tl.x + br.x) / 2;
    const cy = (tl.y + br.y) / 2;
    ctx.moveTo(tl.x + 8, tl.y + 10);
    ctx.lineTo(br.x - 8, br.y - 10);
    ctx.moveTo(tr.x - 8, tr.y + 10);
    ctx.lineTo(bl.x + 8, bl.y - 10);
    ctx.stroke();
    if (b.kind === 'crate') {
      ctx.strokeStyle = '#7d5426';
      ctx.lineWidth = 3;
      ctx.strokeRect(cx - 12, cy - 12, 24, 24);
      ctx.fillStyle = '#5b3a16';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('CRATE', cx, cy + 4);
      ctx.textAlign = 'left';
    }
    ctx.restore();
    this.drawJoints(ctx, b);
  }

  drawWheel(ctx, b) {
    const p = b.particles[0];
    const m = MATERIALS.rubber;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = m.fill;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = m.dark;
    ctx.lineWidth = 3;
    ctx.stroke();
    // Spokes rotate with the roll.
    b.spin += ((p.x - p.px) / b.radius) * 0.9;
    ctx.strokeStyle = '#c3cedb';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const a = b.spin + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * (b.radius - 4), Math.sin(a) * (b.radius - 4));
      ctx.stroke();
    }
    ctx.fillStyle = '#c3cedb';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSpring(ctx, b) {
    const [a, c] = b.particles;
    ctx.save();
    ctx.strokeStyle = '#c3cedb';
    ctx.lineWidth = 3;
    ctx.beginPath();
    const coils = 7;
    const dx = (c.x - a.x) / coils;
    const dy = (c.y - a.y) / coils;
    const nx = -dy;
    const ny = dx;
    const nLen = Math.hypot(nx, ny) || 1;
    const ox = (nx / nLen) * 7;
    const oy = (ny / nLen) * 7;
    ctx.moveTo(a.x, a.y);
    for (let i = 1; i < coils; i++) {
      const t = i / coils;
      const side = i % 2 === 0 ? 1 : -1;
      ctx.lineTo(a.x + dx * i + ox * side, a.y + dy * i + oy * side);
    }
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    ctx.fillStyle = '#5b6673';
    for (const p of [a, c]) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawRope(ctx, b) {
    ctx.save();
    ctx.strokeStyle = '#a8845c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(b.particles[0].x, b.particles[0].y);
    for (const p of b.particles) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }

  drawBalloon(ctx, b) {
    const p = b.particles[0];
    const m = MATERIALS.cloth;
    ctx.save();
    // Envelope with a highlight and a basket string.
    const grad = ctx.createRadialGradient(p.x - 7, p.y - 9, 3, p.x, p.y, b.radius + 4);
    grad.addColorStop(0, m.light);
    grad.addColorStop(1, m.fill);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, b.radius * 0.85, b.radius, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = m.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = '#7d5426';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x - 6, p.y + b.radius - 2);
    ctx.lineTo(p.x - 3, p.y + b.radius + 12);
    ctx.moveTo(p.x + 6, p.y + b.radius - 2);
    ctx.lineTo(p.x + 3, p.y + b.radius + 12);
    ctx.stroke();
    ctx.restore();
  }

  drawBall(ctx, b) {
    const p = b.particles[0];
    ctx.save();
    const grad = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, b.radius + 2);
    grad.addColorStop(0, '#9aa2b0');
    grad.addColorStop(1, '#3a3f47');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#23262b';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  drawBomb(ctx, b) {
    const p = b.particles[0];
    ctx.save();
    ctx.fillStyle = '#23262b';
    ctx.beginPath();
    ctx.arc(p.x, p.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Fuse spark.
    const f = 1 + Math.sin(performance.now() / 90) * 0.5;
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.arc(p.x + 6 * f, p.y - b.radius - 3, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KEG', p.x, p.y + 4);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  drawWrecker(ctx, b) {
    const pts = b.particles;
    // Chain links.
    ctx.save();
    ctx.strokeStyle = '#3a3f47';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    // The ball itself.
    const ball = pts[pts.length - 1];
    const grad = ctx.createRadialGradient(ball.x - 8, ball.y - 9, 3, ball.x, ball.y, b.radius + 3);
    grad.addColorStop(0, '#8d99a8');
    grad.addColorStop(1, '#2c2c33');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#17171a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#c3cedb';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('2T', ball.x, ball.y + 4);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  /** Small joint dots so the player can see what holds a structure together.
   *  Nailed (fixed) joints draw as squares. */
  drawJoints(ctx, b) {
    for (const p of b.particles) {
      if (p.fixed) {
        ctx.fillStyle = '#23262b';
        ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
      } else {
        ctx.fillStyle = 'rgba(58,63,71,0.85)';
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  drawEffects(ctx, dt) {
    const next = [];
    for (const e of this.effects) {
      e.life -= dt;
      if (e.life <= 0) continue;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.vy += 300 * dt;
      ctx.globalAlpha = Math.max(0, e.life / e.maxLife);
      ctx.fillStyle = e.color;
      ctx.fillRect(e.x - e.size / 2, e.y - e.size / 2, e.size, e.size);
      next.push(e);
    }
    this.effects = next;
    ctx.globalAlpha = 1;
  }

  /** The ghost line while the player drags a beam/spring/rope into place. */
  drawDragPreview(ctx, ui) {
    if (!ui.dragging || ui.dragStart == null) return;
    const { x, y } = ui.mouse;
    const { x: x0, y: y0 } = ui.dragStart;
    const part = PART_CATALOG.find((p) => p.id === ui.selectedPart);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2;
    if (part && (part.builder === 'beam' || part.builder === 'spring' || part.builder === 'rope')) {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x, y);
      ctx.stroke();
      const len = Math.round(Math.hypot(x - x0, y - y0));
      ctx.setLineDash([]);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(`${len}px · ${part.cost} scrap`, (x0 + x) / 2 + 10, (y0 + y) / 2 - 8);
    } else {
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawToolbar(ctx, game, ui) {
    const ctx2 = ctx;
    // Bar.
    ctx2.fillStyle = '#2b2f36';
    ctx2.fillRect(0, 0, STAGE_W, TOOLBAR_H);
    ctx2.fillStyle = '#f4b942';
    ctx2.font = 'bold 22px sans-serif';
    ctx2.fillText('RUBBLE YARD', 14, 28);
    ctx2.fillStyle = '#9aa2b0';
    ctx2.font = '12px sans-serif';
    ctx2.fillText('build · break · rebuild', 14, 48);
    // Part buttons.
    let x = 218;
    for (const part of PART_CATALOG) {
      const selected = ui.selectedPart === part.id;
      const w = 92;
      ctx2.fillStyle = selected ? '#f4b942' : '#3a3f47';
      ctx2.beginPath();
      ctx2.roundRect(x, 8, w, 48, 8);
      ctx2.fill();
      if (selected) {
        ctx2.strokeStyle = '#fff';
        ctx2.lineWidth = 2;
        ctx2.stroke();
      }
      this.drawPartIcon(ctx2, part, x + w / 2, 24);
      ctx2.fillStyle = selected ? '#23262b' : '#e8e8e8';
      ctx2.font = 'bold 9px sans-serif';
      ctx2.textAlign = 'center';
      ctx2.fillText(part.name.toUpperCase(), x + w / 2, 41);
      ctx2.fillStyle = selected ? '#5b4a00' : '#9aa2b0';
      ctx2.font = '9px sans-serif';
      ctx2.fillText(`[${part.key}] ${part.cost} scrap`, x + w / 2, 52);
      ctx2.textAlign = 'left';
      part._bx = x;
      part._bw = w;
      x += w + 6;
    }
    // The toolbar ends at x; mode tabs sit below it on the left panel instead.
  }

  drawPartIcon(ctx, part, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineWidth = 3;
    switch (part.builder) {
      case 'beam':
        ctx.strokeStyle = part.material === 'steel' ? '#c3cedb' : '#d9a55f';
        ctx.beginPath();
        ctx.moveTo(-16, 4);
        ctx.lineTo(16, -4);
        ctx.stroke();
        break;
      case 'block':
        ctx.fillStyle = '#c4beb4';
        ctx.fillRect(-12, -8, 24, 16);
        ctx.strokeStyle = '#6e6862';
        ctx.strokeRect(-12, -8, 24, 16);
        break;
      case 'wheel':
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-8, 0);
        ctx.lineTo(8, 0);
        ctx.moveTo(0, -8);
        ctx.lineTo(0, 8);
        ctx.stroke();
        break;
      case 'spring':
        ctx.beginPath();
        ctx.moveTo(-14, 0);
        for (let i = 1; i < 7; i++) ctx.lineTo(-14 + i * 4.6, i % 2 ? -6 : 6);
        ctx.lineTo(14, 0);
        ctx.stroke();
        break;
      case 'rope':
        ctx.beginPath();
        ctx.moveTo(-14, -8);
        ctx.quadraticCurveTo(0, 10, 14, -8);
        ctx.stroke();
        break;
      case 'balloon':
        ctx.fillStyle = '#f28b80';
        ctx.beginPath();
        ctx.ellipse(0, -2, 8, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'ball':
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'bomb':
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#23262b';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('K', 0, 3);
        ctx.textAlign = 'left';
        break;
      case 'wrecker':
        ctx.beginPath();
        ctx.moveTo(0, -12);
        ctx.lineTo(0, 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 8, 7, 0, Math.PI * 2);
        ctx.fill();
        break;
      default:
        break;
    }
    ctx.restore();
  }

  drawSidePanel(ctx, game, ui) {
    const x = 14;
    const y = TOOLBAR_H + 12;
    const w = 250;
    // Mode tabs.
    ctx.save();
    ctx.fillStyle = 'rgba(43,47,54,0.92)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, 30 + 92 + 118, 10);
    ctx.fill();
    ctx.fillStyle = '#f4b942';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(game.mode.name.toUpperCase(), x + 12, y + 20);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '12px sans-serif';
    const goal = game.mode.goal;
    this.wrapText(ctx, goal, x + 12, y + 38, w - 24, 15);
    // Mode switch buttons.
    let by = y + 96;
    ctx.font = 'bold 11px sans-serif';
    game._modeButtons = [];
    const modes = ['bridge', 'topple', 'tower', 'free'];
    const labels = { bridge: 'Bridge', topple: 'Topple', tower: 'Star', free: 'Free Play' };
    let bx = x + 10;
    for (const id of modes) {
      const bw = id === 'free' ? 74 : 52;
      const active = game.mode.id === id;
      ctx.fillStyle = active ? '#f4b942' : '#4a4f58';
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 24, 6);
      ctx.fill();
      ctx.fillStyle = active ? '#23262b' : '#e8e8e8';
      ctx.textAlign = 'center';
      ctx.fillText(labels[id], bx + bw / 2, by + 16);
      ctx.textAlign = 'left';
      game._modeButtons.push({ id, x: bx, y: by, w: bw, h: 24 });
      bx += bw + 5;
    }
    // Action row: Send crate / Pause / Reset.
    by += 34;
    ctx.font = 'bold 12px sans-serif';
    game._actionButtons = [];
    const actions = [];
    if (game.mode.id === 'bridge') actions.push({ id: 'send', label: game.crateSent ? 'CRATE SENT' : '▶ SEND CRATE' });
    actions.push({ id: 'pause', label: game.world.paused ? '▶ RESUME' : '❚❚ PAUSE' });
    actions.push({ id: 'reset', label: '↺ RESET' });
    bx = x + 10;
    for (const a of actions) {
      const bw = a.label.length * 7 + 16;
      ctx.fillStyle = a.id === 'send' ? '#2fae5f' : '#4a4f58';
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, 26, 6);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(a.label, bx + bw / 2, by + 17);
      ctx.textAlign = 'left';
      game._actionButtons.push({ id: a.id, x: bx, y: by, w: bw, h: 26 });
      bx += bw + 6;
    }
    // Wind control (free play) + gravity note.
    by += 36;
    ctx.fillStyle = '#9aa2b0';
    ctx.font = '11px sans-serif';
    ctx.fillText(`Wind: ${game.windLevel > 0 ? '→'.repeat(game.windLevel) : game.windLevel < 0 ? '←'.repeat(-game.windLevel) : 'calm'}  [Q/W]`, x + 12, by + 12);
    ctx.restore();
    void ui;
  }

  drawHud(ctx, game, ui) {
    // Budget + score, top right.
    const x = STAGE_W - 230;
    ctx.save();
    ctx.fillStyle = 'rgba(43,47,54,0.92)';
    ctx.beginPath();
    ctx.roundRect(x, TOOLBAR_H + 12, 216, 104, 10);
    ctx.fill();
    ctx.fillStyle = '#f4b942';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(`SCORE ${game.score}`, x + 14, TOOLBAR_H + 34);
    ctx.fillStyle = '#e8e8e8';
    ctx.font = '12px sans-serif';
    const left = game.budgetLeft();
    ctx.fillText(`Scrap left: ${left} / ${game.mode.budget}`, x + 14, TOOLBAR_H + 54);
    // Budget bar.
    ctx.fillStyle = '#4a4f58';
    ctx.fillRect(x + 14, TOOLBAR_H + 62, 188, 6);
    ctx.fillStyle = left > 0 ? '#2fae5f' : '#e2574c';
    ctx.fillRect(x + 14, TOOLBAR_H + 62, 188 * Math.max(0, left / Math.max(1, game.mode.budget)), 6);
    // Stars earned per mode, on two short lines so they fit the panel.
    ctx.fillStyle = '#ffd94a';
    ctx.font = '11px sans-serif';
    ctx.fillText(`Bridge ${'★'.repeat(game.stars.bridge)}${'☆'.repeat(3 - game.stars.bridge)}   Topple ${'★'.repeat(game.stars.topple)}${'☆'.repeat(3 - game.stars.topple)}`, x + 14, TOOLBAR_H + 84);
    ctx.fillText(`Star ${'★'.repeat(game.stars.tower)}${'☆'.repeat(3 - game.stars.tower)}`, x + 14, TOOLBAR_H + 100);
    ctx.restore();
    // Toast message under the toolbar.
    if (game.message && game.world.time - game.messageAt < 4) {
      ctx.save();
      ctx.font = 'bold 15px sans-serif';
      const tw = ctx.measureText(game.message).width + 28;
      ctx.fillStyle = 'rgba(43,47,54,0.92)';
      ctx.beginPath();
      ctx.roundRect((STAGE_W - tw) / 2, TOOLBAR_H + 8, tw, 30, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(game.message, STAGE_W / 2, TOOLBAR_H + 28);
      ctx.textAlign = 'left';
      ctx.restore();
    }
    // Win banner (hidden in demo/screenshot scenes so it never covers the action).
    if (game.won && !game.demo) {
      ctx.save();
      ctx.fillStyle = 'rgba(47,174,95,0.94)';
      ctx.beginPath();
      ctx.roundRect(STAGE_W / 2 - 260, 300, 520, 84, 12);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★ CHALLENGE COMPLETE ★', STAGE_W / 2, 332);
      ctx.font = '14px sans-serif';
      ctx.fillText('Switch mode on the left to try the next one.', STAGE_W / 2, 360);
      ctx.textAlign = 'left';
      ctx.restore();
    }
    // Bottom hint bar.
    ctx.save();
    ctx.fillStyle = 'rgba(43,47,54,0.85)';
    ctx.fillRect(0, STAGE_H - 26, STAGE_W, 26);
    ctx.fillStyle = '#cfd6de';
    ctx.font = '12px sans-serif';
    const part = PART_CATALOG.find((p) => p.id === ui.selectedPart) || PART_CATALOG[0];
    ctx.fillText(`Tool: ${part.name} — ${part.tip}   Drag to build · Right-drag to grab · E erases · Space pauses`, 12, STAGE_H - 8);
    ctx.restore();
  }

  wrapText(ctx, text, x, y, maxW, lineH) {
    const words = text.split(' ');
    let line = '';
    let cy = y;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, cy);
        line = word;
        cy += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
  }
}

