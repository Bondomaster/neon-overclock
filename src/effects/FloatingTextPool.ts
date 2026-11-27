import { easeOutBack, easeOutCubic } from '../core/MathUtils';

interface FloatingTextSlot {
  active: boolean;
  x: number;
  startY: number;
  y: number;
  riseDistance: number;
  text: string;
  color: string;
  fontSize: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

/**
 * Object-pooled floating damage numbers and currency labels with ease-out curves.
 */
export class FloatingTextPool {
  private readonly pool: FloatingTextSlot[] = [];
  private cursor = 0;

  constructor(capacity = 128) {
    for (let i = 0; i < capacity; i++) {
      this.pool.push({
        active: false,
        x: 0,
        startY: 0,
        y: 0,
        riseDistance: 46,
        text: '',
        color: '#ffffff',
        fontSize: 18,
        life: 0,
        maxLife: 0.75,
        isCrit: false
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
    text: string,
    color: string,
    fontSize = 18,
    isCrit = false,
    maxLife = 0.78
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
    slot.x = x + (Math.random() - 0.5) * 18;
    slot.startY = y;
    slot.y = y;
    slot.riseDistance = isCrit ? 62 : 42;
    slot.text = text;
    slot.color = color;
    slot.fontSize = fontSize;
    slot.life = maxLife;
    slot.maxLife = maxLife;
    slot.isCrit = isCrit;
  }

  public update(dt: number): void {
    for (let i = 0; i < this.pool.length; i++) {
      const item = this.pool[i];
      if (!item.active) continue;

      item.life -= dt;
      if (item.life <= 0) {
        item.active = false;
        continue;
      }

      const progress = 1 - item.life / item.maxLife;
      item.y = item.startY - easeOutCubic(progress) * item.riseDistance;
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < this.pool.length; i++) {
      const item = this.pool[i];
      if (!item.active) continue;

      const progress = 1 - item.life / item.maxLife;
      const pop = progress < 0.22 ? easeOutBack(progress / 0.22) : 1;
      const alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1;
      const scale = item.isCrit ? pop * 1.15 : pop;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(item.x, item.y);
      ctx.scale(scale, scale);

      ctx.font = `900 ${item.fontSize}px 'JetBrains Mono', Consolas, monospace`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(4, 7, 17, 0.88)';
      ctx.strokeText(item.text, 0, 0);

      ctx.fillStyle = item.color;
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }
}
