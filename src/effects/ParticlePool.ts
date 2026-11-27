import { randRange } from '../core/MathUtils';

export type ParticleShape = 'spark' | 'dot' | 'diamond' | 'square';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  shape: ParticleShape;
  rotation: number;
  spin: number;
}

/**
 * Zero-GC object-pooled particle system rendered with additive neon glow.
 */
export class ParticlePool {
  private readonly pool: ParticleSlot[] = [];
  private cursor = 0;

  constructor(capacity = 720) {
    for (let i = 0; i < capacity; i++) {
      this.pool.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#00f0ff',
        drag: 0.94,
        shape: 'spark',
        rotation: 0,
        spin: 0
      });
    }
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i].active = false;
    }
  }

  public spawn(
    x: number,
    y: number,
    vx: number,
    vy: number,
    color: string,
    size: number,
    maxLife: number,
    shape: ParticleShape = 'spark',
    drag = 0.93
  ): void {
    const len = this.pool.length;
    let slot = this.pool[this.cursor];
    for (let i = 0; i < len; i++) {
      const idx = (this.cursor + i) % len;
      if (!this.pool[idx].active) {
        slot = this.pool[idx];
        this.cursor = (idx + 1) % len;
        break;
      }
    }

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.vx = vx;
    slot.vy = vy;
    slot.color = color;
    slot.size = size;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.shape = shape;
    slot.drag = drag;
    slot.rotation = Math.atan2(vy, vx);
    slot.spin = randRange(-7, 7);
  }

  public emitBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    minSpeed: number,
    maxSpeed: number,
    minSize = 2.5,
    maxSize = 5.5,
    shape: ParticleShape = 'spark'
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(minSpeed, maxSpeed);
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        color,
        randRange(minSize, maxSize),
        randRange(0.24, 0.62),
        shape,
        randRange(0.88, 0.95)
      );
    }
  }

  public emitDirectional(
    x: number,
    y: number,
    baseAngle: number,
    spread: number,
    color: string,
    count: number,
    minSpeed: number,
    maxSpeed: number
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = baseAngle + randRange(-spread, spread);
      const speed = randRange(minSpeed, maxSpeed);
      this.spawn(
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        color,
        randRange(2.2, 4.8),
        randRange(0.18, 0.45),
        'spark',
        0.91
      );
    }
  }

  public emitWireSparks(x1: number, y1: number, x2: number, y2: number, color: string): void {
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      const angle = Math.random() * Math.PI * 2;
      const speed = randRange(40, 170);
      this.spawn(
        px,
        py,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        color,
        randRange(2.2, 4.2),
        randRange(0.22, 0.48),
        'diamond',
        0.9
      );
    }
  }

  public update(dt: number): void {
    const dragPow = dt * 60;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }

      const damping = Math.pow(p.drag, dragPow);
      p.vx *= damping;
      p.vy *= damping;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      const t = p.life / p.maxLife;
      const alpha = t < 0.35 ? t / 0.35 : 1;
      const sz = p.size * (0.4 + 0.6 * t);

      ctx.globalAlpha = alpha * 0.92;
      ctx.fillStyle = p.color;

      if (p.shape === 'spark') {
        const speedAngle = Math.atan2(p.vy, p.vx);
        const len = Math.max(sz * 2.4, Math.hypot(p.vx, p.vy) * 0.028);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(speedAngle);
        ctx.fillRect(-len * 0.5, -sz * 0.38, len, sz * 0.76);
        ctx.restore();
      } else if (p.shape === 'diamond') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(0, -sz * 1.2);
        ctx.lineTo(sz * 0.85, 0);
        ctx.lineTo(0, sz * 1.2);
        ctx.lineTo(-sz * 0.85, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (p.shape === 'square') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillRect(-sz * 0.65, -sz * 0.65, sz * 1.3, sz * 1.3);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
