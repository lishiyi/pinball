import type { CombatEventSlot } from '../combatEvents';
import type { RoomSimulation } from '../roomSimulation';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
}

interface FloatingTextSlot {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  life: number;
  maxLife: number;
  text: string;
  color: string;
  scale: number;
}

/**
 * Pooled particles, floating combat numbers, hit-ring flashes, and ?debug=1 wireframe overlay.
 */
export class HudEffectsRenderer {
  private readonly particles: ParticleSlot[];
  private readonly texts: FloatingTextSlot[];
  private skillFlash = 0;

  constructor(particleCapacity = 64, textCapacity = 24) {
    this.particles = Array.from({ length: particleCapacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      maxLife: 0.35,
      radius: 3,
      color: '#ffbe55',
    }));
    this.texts = Array.from({ length: textCapacity }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -42,
      life: 0,
      maxLife: 0.65,
      text: '',
      color: '#fff8ec',
      scale: 1,
    }));
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius: number,
    color: string,
    life = 0.34,
  ): void {
    for (let i = 0; i < this.particles.length; i += 1) {
      const slot = this.particles[i]!;
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.vx = vx;
        slot.vy = vy;
        slot.life = life;
        slot.maxLife = life;
        slot.radius = radius;
        slot.color = color;
        return;
      }
    }
  }

  private spawnText(x: number, y: number, text: string, color: string, scale = 1): void {
    for (let i = 0; i < this.texts.length; i += 1) {
      const slot = this.texts[i]!;
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.vy = -46;
        slot.life = 0.65;
        slot.maxLife = 0.65;
        slot.text = text;
        slot.color = color;
        slot.scale = scale;
        return;
      }
    }
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed = 130): void {
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + 0.3;
      this.spawnParticle(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed, 3.2, color, 0.32);
    }
  }

  onCombatEvent(event: Readonly<CombatEventSlot>): void {
    switch (event.kind) {
      case 'bumper-hit':
        this.spawnBurst(event.x, event.y, 7, '#ffbe55', 145);
        break;
      case 'slingshot-hit':
        this.spawnBurst(event.x, event.y, 6, '#5bd1a4', 150);
        break;
      case 'enemy-hit':
        this.spawnBurst(event.x, event.y, event.secondaryValue > 0 ? 10 : 6, '#ff7b6b', 160);
        this.spawnText(
          event.x,
          event.y - 16,
          `-${Math.round(event.value)}`,
          event.secondaryValue > 0 ? '#ffbe55' : '#fff8ec',
          event.secondaryValue > 0 ? 1.25 : 1,
        );
        break;
      case 'enemy-defeated':
        this.spawnBurst(event.x, event.y, 12, '#ffbe55', 190);
        this.spawnText(event.x, event.y - 18, 'KO!', '#5bd1a4', 1.3);
        break;
      case 'flipper-hit':
        if (event.secondaryValue === 2) {
          this.spawnBurst(event.x, event.y, 6, '#ff7b6b', 120);
          this.spawnText(event.x, event.y - 20, '尖端抽射!', '#ffbe55', 1.05);
        }
        break;
      case 'breeze-nudge':
        this.spawnBurst(event.x, event.y, 6, '#6ec8ff', 95);
        this.spawnText(event.x, event.y - 14, '微风脱困', '#6ec8ff', 0.95);
        break;
      case 'bubble-saved':
        this.spawnBurst(event.x, event.y, 8, '#6ec8ff', 140);
        this.spawnText(event.x, event.y - 18, '泡泡救球!', '#6ec8ff', 1.1);
        break;
      case 'skill-pulse':
        this.skillFlash = 1;
        this.spawnBurst(event.x, event.y, 14, '#ffbe55', 220);
        this.spawnText(event.x, event.y - 12, '星光爆发!', '#ffbe55', 1.3);
        break;
      case 'wave-cleared':
        this.spawnText(event.x, event.y, '波次清空 +8HP', '#5bd1a4', 1.2);
        break;
      default:
        break;
    }
  }

  update(dt: number): void {
    if (this.skillFlash > 0) {
      this.skillFlash = Math.max(0, this.skillFlash - dt * 6);
    }
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
    }
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i]!;
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
    }
  }

  render(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
    // 0.12s skill flash tint (non-blocking)
    if (this.skillFlash > 0) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 190, 85, ${(this.skillFlash * 0.22).toFixed(3)})`;
      ctx.fillRect(0, 0, sim.layout.width, sim.layout.height);
      ctx.restore();
    }

    // Particles
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating numbers & callouts
    for (let i = 0; i < this.texts.length; i += 1) {
      const t = this.texts[i]!;
      if (!t.active) continue;
      const alpha = Math.max(0, Math.min(1, (t.life / t.maxLife) * 1.4));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `900 ${Math.round(13 * t.scale)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#2d1f36';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // Optional ?debug=1 physics wireframe overlay
    if (sim.wireframe) {
      this.renderWireframe(ctx, sim);
    }
  }

  private renderWireframe(ctx: CanvasRenderingContext2D, sim: RoomSimulation): void {
    const { layout, world } = sim;
    ctx.save();
    ctx.lineWidth = 1.2;

    // Static walls
    ctx.strokeStyle = 'rgba(91, 209, 164, 0.85)';
    for (const w of layout.walls) {
      ctx.beginPath();
      ctx.moveTo(w.ax, w.ay);
      ctx.lineTo(w.bx, w.by);
      ctx.stroke();
    }

    // One-way gate (cyan dashed)
    ctx.strokeStyle = '#6ec8ff';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(layout.oneWayGate.ax, layout.oneWayGate.ay);
    ctx.lineTo(layout.oneWayGate.bx, layout.oneWayGate.by);
    ctx.stroke();
    ctx.setLineDash([]);

    // Dynamic colliders
    for (const col of world.dynamicColliders) {
      if (col.active === false) continue;
      ctx.strokeStyle = col.isSensor ? '#b58cff' : '#ffbe55';
      ctx.beginPath();
      if (col.kind === 'circle') {
        ctx.arc(col.x, col.y, col.radius, 0, Math.PI * 2);
      } else {
        ctx.moveTo(col.ax, col.ay);
        ctx.lineTo(col.bx, col.by);
      }
      ctx.stroke();
    }

    // Ball velocity vector
    const { ball } = world;
    if (ball.respawnTimer <= 0) {
      ctx.strokeStyle = '#ff7b6b';
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x + ball.vx * 0.06, ball.y + ball.vy * 0.06);
      ctx.stroke();
    }

    ctx.restore();
  }
}
