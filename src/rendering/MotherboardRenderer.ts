import { PALETTE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../config/constants';
import {
  getUpgradeCost,
  isUpgradeUnlocked,
  MOTHERBOARD_CENTER,
  UPGRADE_DEFINITIONS,
  UPGRADE_MAP
} from '../config/upgrades';
import { dist, formatCompactNumber } from '../core/MathUtils';
import type { FloatingTextPool } from '../effects/FloatingTextPool';
import type { ParticlePool } from '../effects/ParticlePool';
import type { SaveDataV1, UpgradeDefinition, UpgradeId } from '../types/game';

const NODE_RADIUS = 44;

/**
 * Procedural Canvas 2D renderer and hit-tester for the interactive PCB Motherboard Skill Tree.
 */
export class MotherboardRenderer {
  private animTime = 0;
  public hoveredId: UpgradeId | null = null;

  public hitTest(x: number, y: number): UpgradeDefinition | null {
    for (let i = 0; i < UPGRADE_DEFINITIONS.length; i++) {
      const def = UPGRADE_DEFINITIONS[i];
      if (dist(x, y, def.x, def.y) <= NODE_RADIUS + 8) {
        return def;
      }
    }
    return null;
  }

  public updateHover(x: number, y: number): UpgradeDefinition | null {
    const hit = this.hitTest(x, y);
    this.hoveredId = hit ? hit.id : null;
    return hit;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    save: SaveDataV1,
    particles: ParticlePool,
    floatingText: FloatingTextPool,
    dt: number
  ): void {
    this.animTime += dt;

    this.drawPcbBackground(ctx);
    this.drawHeader(ctx, save);
    this.drawBranchLabels(ctx);
    this.drawTraces(ctx, save);
    this.drawCentralCpuHub(ctx);
    this.drawUpgradeChips(ctx, save);

    particles.render(ctx);
    floatingText.render(ctx);

    if (this.hoveredId) {
      this.drawTooltipCard(ctx, UPGRADE_MAP[this.hoveredId], save);
    }
  }

  private drawPcbBackground(ctx: CanvasRenderingContext2D): void {
    const grad = ctx.createRadialGradient(
      MOTHERBOARD_CENTER.x,
      MOTHERBOARD_CENTER.y,
      80,
      MOTHERBOARD_CENTER.x,
      MOTHERBOARD_CENTER.y,
      1150
    );
    grad.addColorStop(0, '#0a1c2c');
    grad.addColorStop(0.6, '#050d1a');
    grad.addColorStop(1, '#02050c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    // Solder pad dot grid
    ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
    for (let x = 48; x < VIRTUAL_WIDTH; x += 48) {
      for (let y = 112; y < VIRTUAL_HEIGHT - 96; y += 48) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    // Outer PCB mounting frame
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(42, 108, VIRTUAL_WIDTH - 84, VIRTUAL_HEIGHT - 210);
  }

  private drawHeader(ctx: CanvasRenderingContext2D, save: SaveDataV1): void {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 11, 24, 0.94)';
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, 88);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 88);
    ctx.lineTo(VIRTUAL_WIDTH, 88);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = "900 28px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('MOTHERBOARD // PERMANENT UPGRADES', 44, 34);

    ctx.font = "600 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(
      `CLICK ANY UNLOCKED CHIP TO INSTALL WITH DATA BITS  •  RUNS COMPLETED: ${save.stats.runsWon}/${save.stats.runsPlayed}`,
      44,
      64
    );

    // Data Bits Wallet Pill
    const wx = 930;
    const wy = 16;
    const ww = 290;
    const wh = 56;
    ctx.fillStyle = 'rgba(0, 255, 157, 0.1)';
    ctx.fillRect(wx, wy, ww, wh);
    ctx.strokeStyle = PALETTE.emerald;
    ctx.lineWidth = 2;
    ctx.strokeRect(wx, wy, ww, wh);

    ctx.font = "700 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText('AVAILABLE DATA BITS', wx + 16, wy + 17);

    ctx.font = "900 26px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.emerald;
    ctx.fillText(`${formatCompactNumber(save.dataBits)} ◆`, wx + 16, wy + 40);
    ctx.restore();
  }

  private drawBranchLabels(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = "900 15px 'JetBrains Mono', Consolas, monospace";
    ctx.globalAlpha = 0.65;
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('// OFFENSE BUS', 84, 152);
    ctx.fillStyle = PALETTE.emerald;
    ctx.fillText('// ECONOMY BUS', 84, 868);

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.magenta;
    ctx.fillText('NETWORK BUS //', VIRTUAL_WIDTH - 84, 152);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText('DEFENSE BUS //', VIRTUAL_WIDTH - 84, 868);
    ctx.restore();
  }

  private drawTraces(ctx: CanvasRenderingContext2D, save: SaveDataV1): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < UPGRADE_DEFINITIONS.length; i++) {
      const def = UPGRADE_DEFINITIONS[i];
      const parent = def.parentId ? UPGRADE_MAP[def.parentId] : MOTHERBOARD_CENTER;
      const unlocked = isUpgradeUnlocked(def, save.upgrades);
      const level = save.upgrades[def.id] ?? 0;

      // Orthogonal + 45° chamfered PCB trace path
      const midX = parent.x + (def.x - parent.x) * 0.5;
      const pts = [
        { x: parent.x, y: parent.y },
        { x: midX, y: parent.y },
        { x: midX, y: def.y },
        { x: def.x, y: def.y }
      ];

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let k = 1; k < pts.length; k++) {
        ctx.lineTo(pts[k].x, pts[k].y);
      }

      if (level > 0) {
        ctx.strokeStyle = `${def.color}38`;
        ctx.lineWidth = 10;
        ctx.stroke();

        ctx.strokeStyle = def.color;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        // Traveling signal bead along active PCB trace
        const pulseT = (this.animTime * 0.45 + i * 0.17) % 1;
        const pos = this.samplePolyline(pts, pulseT);
        ctx.fillStyle = PALETTE.white;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (unlocked) {
        ctx.strokeStyle = `${def.color}55`;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([8, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(100, 120, 150, 0.22)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawCentralCpuHub(ctx: CanvasRenderingContext2D): void {
    const { x, y } = MOTHERBOARD_CENTER;
    ctx.save();
    ctx.translate(x, y);

    const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, 100);
    grad.addColorStop(0, 'rgba(0, 240, 255, 0.35)');
    grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 100, 0, Math.PI * 2);
    ctx.fill();

    // Rotating ring
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.lineDashOffset = -this.animTime * 26;
    ctx.stroke();
    ctx.setLineDash([]);

    // Octagon CPU Socket
    ctx.shadowColor = PALETTE.cyan;
    ctx.shadowBlur = 20;
    this.traceOctagon(ctx, 56);
    ctx.fillStyle = '#081830';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "900 18px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.white;
    ctx.fillText('CPU', 0, -9);
    ctx.font = "800 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('OVERCLOCK', 0, 12);

    ctx.restore();
  }

  private drawUpgradeChips(ctx: CanvasRenderingContext2D, save: SaveDataV1): void {
    for (let i = 0; i < UPGRADE_DEFINITIONS.length; i++) {
      const def = UPGRADE_DEFINITIONS[i];
      const level = save.upgrades[def.id] ?? 0;
      const unlocked = isUpgradeUnlocked(def, save.upgrades);
      const isMax = level >= def.maxLevel;
      const cost = isMax ? 0 : getUpgradeCost(def, level);
      const affordable = unlocked && !isMax && save.dataBits >= cost;
      const isHovered = this.hoveredId === def.id;

      ctx.save();
      ctx.translate(def.x, def.y);

      // Affordable shimmering pulse ring
      if (affordable) {
        const pulse = 0.55 + 0.45 * Math.sin(this.animTime * 5 + i);
        ctx.beginPath();
        ctx.arc(0, 0, NODE_RADIUS + 8 + pulse * 4, 0, Math.PI * 2);
        ctx.strokeStyle = `${def.color}${Math.round((0.35 + pulse * 0.45) * 255)
          .toString(16)
          .padStart(2, '0')}`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }

      if (isHovered) {
        ctx.scale(1.08, 1.08);
      }

      // Chip pins
      ctx.strokeStyle = unlocked ? `${def.color}88` : 'rgba(95, 112, 138, 0.25)';
      ctx.lineWidth = 2;
      for (let p = -18; p <= 18; p += 12) {
        ctx.beginPath();
        ctx.moveTo(p, -NODE_RADIUS - 5);
        ctx.lineTo(p, NODE_RADIUS + 5);
        ctx.moveTo(-NODE_RADIUS - 5, p);
        ctx.lineTo(NODE_RADIUS + 5, p);
        ctx.stroke();
      }

      // Chip housing
      if (unlocked && (level > 0 || isHovered)) {
        ctx.shadowColor = def.color;
        ctx.shadowBlur = isHovered ? 22 : 12;
      }
      this.traceOctagon(ctx, NODE_RADIUS);
      ctx.fillStyle = !unlocked
        ? '#0a101d'
        : isMax
          ? '#0b2220'
          : level > 0
            ? '#0c1c36'
            : '#091428';
      ctx.fill();
      ctx.strokeStyle = !unlocked
        ? 'rgba(110, 126, 150, 0.32)'
        : isMax
          ? PALETTE.emerald
          : affordable || level > 0
            ? def.color
            : `${def.color}66`;
      ctx.lineWidth = isHovered ? 3.2 : 2.4;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Icon glyph
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = "900 22px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = !unlocked ? 'rgba(120, 136, 160, 0.45)' : isMax ? PALETTE.emerald : def.color;
      ctx.fillText(def.icon, 0, -6);

      // Level indicator inside chip
      ctx.font = "800 12px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = unlocked ? PALETTE.white : PALETTE.textMuted;
      ctx.fillText(`${level}/${def.maxLevel}`, 0, 19);

      // Name label above chip
      ctx.font = "800 14px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = unlocked ? PALETTE.textMain : 'rgba(127, 155, 184, 0.48)';
      ctx.fillText(def.name.toUpperCase(), 0, -NODE_RADIUS - 18);

      // Cost / status badge below chip
      const badgeText = !unlocked
        ? 'LOCKED'
        : isMax
          ? 'MAXED'
          : `${formatCompactNumber(cost)} ◆`;
      const badgeColor = !unlocked
        ? PALETTE.textMuted
        : isMax
          ? PALETTE.emerald
          : affordable
            ? PALETTE.emerald
            : PALETTE.crimson;

      ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
      const bw = Math.max(76, ctx.measureText(badgeText).width + 18);
      ctx.fillStyle = 'rgba(5, 10, 22, 0.94)';
      ctx.fillRect(-bw * 0.5, NODE_RADIUS + 8, bw, 22);
      ctx.strokeStyle = `${badgeColor}88`;
      ctx.lineWidth = 1.3;
      ctx.strokeRect(-bw * 0.5, NODE_RADIUS + 8, bw, 22);
      ctx.fillStyle = badgeColor;
      ctx.fillText(badgeText, 0, NODE_RADIUS + 19);

      ctx.restore();
    }
  }

  private drawTooltipCard(
    ctx: CanvasRenderingContext2D,
    def: UpgradeDefinition,
    save: SaveDataV1
  ): void {
    const level = save.upgrades[def.id] ?? 0;
    const unlocked = isUpgradeUnlocked(def, save.upgrades);
    const isMax = level >= def.maxLevel;
    const cost = isMax ? 0 : getUpgradeCost(def, level);
    const affordable = unlocked && !isMax && save.dataBits >= cost;

    const cardW = 368;
    const cardH = 186;
    let tx = def.x + 68;
    let ty = def.y - cardH * 0.5;
    if (tx + cardW > VIRTUAL_WIDTH - 48) {
      tx = def.x - cardW - 68;
    }
    if (ty < 108) ty = 108;
    if (ty + cardH > VIRTUAL_HEIGHT - 110) ty = VIRTUAL_HEIGHT - 110 - cardH;

    ctx.save();
    ctx.fillStyle = 'rgba(6, 13, 28, 0.97)';
    ctx.fillRect(tx, ty, cardW, cardH);
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(tx, ty, cardW, cardH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    ctx.font = "900 18px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = def.color;
    ctx.fillText(def.name.toUpperCase(), tx + 18, ty + 28);

    ctx.textAlign = 'right';
    ctx.font = "800 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(`LVL ${level} / ${def.maxLevel}`, tx + cardW - 18, ty + 28);

    ctx.textAlign = 'left';
    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = PALETTE.textMuted;
    this.drawWrappedLine(ctx, def.shortDesc, tx + 18, ty + 58, cardW - 36, 18);

    ctx.font = "800 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillText(`CURRENT: ${def.formatValue(level)}`, tx + 18, ty + 108);

    if (!isMax) {
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText(`NEXT:    ${def.formatValue(level + 1)}`, tx + 18, ty + 132);
    }

    // Bottom CTA status
    ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
    if (!unlocked && def.parentId) {
      const parentName = UPGRADE_MAP[def.parentId].name.toUpperCase();
      ctx.fillStyle = PALETTE.crimson;
      ctx.fillText(`REQUIRES ${parentName} LVL 1`, tx + 18, ty + 162);
    } else if (isMax) {
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText('★ MAXIMUM OVERCLOCK INSTALLED', tx + 18, ty + 162);
    } else if (affordable) {
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText(`CLICK TO INSTALL (${formatCompactNumber(cost)} ◆)`, tx + 18, ty + 162);
    } else {
      ctx.fillStyle = PALETTE.crimson;
      ctx.fillText(`NEED ${formatCompactNumber(cost)} ◆ DATA BITS`, tx + 18, ty + 162);
    }

    ctx.restore();
  }

  private drawWrappedLine(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number
  ): void {
    const words = text.split(' ');
    let line = '';
    let cy = y;
    for (let i = 0; i < words.length; i++) {
      const test = line ? `${line} ${words[i]}` : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, cy);
        line = words[i];
        cy += lineHeight;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, cy);
  }

  private samplePolyline(pts: { x: number; y: number }[], t: number): { x: number; y: number } {
    let total = 0;
    const segLens: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const l = dist(pts[i].x, pts[i].y, pts[i + 1].x, pts[i + 1].y);
      segLens.push(l);
      total += l;
    }
    let target = t * total;
    for (let i = 0; i < segLens.length; i++) {
      if (target <= segLens[i] || i === segLens.length - 1) {
        const local = segLens[i] > 0 ? target / segLens[i] : 0;
        return {
          x: pts[i].x + (pts[i + 1].x - pts[i].x) * local,
          y: pts[i].y + (pts[i + 1].y - pts[i].y) * local
        };
      }
      target -= segLens[i];
    }
    return pts[pts.length - 1];
  }

  private traceOctagon(ctx: CanvasRenderingContext2D, r: number): void {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI * 2) / 8;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}
