import { PALETTE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../config/constants';
import {
  getUpgradeCost,
  isUpgradeUnlocked,
  MOTHERBOARD_CENTER,
  UPGRADE_DEFINITIONS,
  UPGRADE_MAP
} from '../config/upgrades';
import { dist, formatCompactNumber, lerp } from '../core/MathUtils';
import type { FloatingTextPool } from '../effects/FloatingTextPool';
import type { ParticlePool } from '../effects/ParticlePool';
import type { SaveDataV1, UpgradeDefinition, UpgradeId } from '../types/game';

const CORE_CHIP_RADIUS = 33;
const SYNERGY_CHIP_RADIUS = 36;

/**
 * Procedural Canvas 2D renderer and hit-tester for the 24-node interactive PCB Motherboard
 * (12 Core Upgrades + 12 distinct visual Synergy Upgrades) with smooth animated tooltips.
 */
export class MotherboardRenderer {
  private animTime = 0;
  public hoveredId: UpgradeId | null = null;

  // Smooth hover tooltip interpolation
  private tooltipAlpha = 0;
  private tooltipX = 0;
  private tooltipY = 0;
  private lastTooltipId: UpgradeId | null = null;

  public hitTest(x: number, y: number): UpgradeDefinition | null {
    for (let i = 0; i < UPGRADE_DEFINITIONS.length; i++) {
      const def = UPGRADE_DEFINITIONS[i];
      const hitR = (def.isSynergy ? SYNERGY_CHIP_RADIUS : CORE_CHIP_RADIUS) + 8;
      if (dist(x, y, def.x, def.y) <= hitR) {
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

    this.drawSmoothTooltipCard(ctx, save, Math.max(dt, 1 / 60));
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

    ctx.fillStyle = 'rgba(0, 240, 255, 0.08)';
    for (let x = 48; x < VIRTUAL_WIDTH; x += 48) {
      for (let y = 112; y < VIRTUAL_HEIGHT - 96; y += 48) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 102, VIRTUAL_WIDTH - 72, VIRTUAL_HEIGHT - 196);
  }

  private drawHeader(ctx: CanvasRenderingContext2D, save: SaveDataV1): void {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 11, 24, 0.94)';
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, 86);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 86);
    ctx.lineTo(VIRTUAL_WIDTH, 86);
    ctx.stroke();

    // Count active synergy unlocks
    let activeSynergies = 0;
    for (let i = 0; i < UPGRADE_DEFINITIONS.length; i++) {
      const def = UPGRADE_DEFINITIONS[i];
      if (def.isSynergy && (save.upgrades[def.id] ?? 0) > 0) {
        activeSynergies++;
      }
    }

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = "900 26px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('MOTHERBOARD // CORE & SYNERGY SKILL TREE', 40, 32);

    ctx.font = "600 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(
      `DIAMOND CHIPS = VISUAL SYNERGIES (${activeSynergies}/12 ACTIVE)  •  VICTORIES: ${save.stats.runsWon}/${save.stats.runsPlayed}`,
      40,
      62
    );

    // Data Bits Wallet Pill
    const wx = 965;
    const wy = 15;
    const ww = 285;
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
    ctx.font = "900 14px 'JetBrains Mono', Consolas, monospace";
    ctx.globalAlpha = 0.68;
    ctx.textBaseline = 'middle';

    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('// OFFENSE BUS + SYNERGIES', 58, 130);
    ctx.fillStyle = PALETTE.emerald;
    ctx.fillText('// ECONOMY BUS + SYNERGIES', 58, 938);

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.magenta;
    ctx.fillText('NETWORK BUS + SYNERGIES //', VIRTUAL_WIDTH - 58, 130);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillText('DEFENSE BUS + SYNERGIES //', VIRTUAL_WIDTH - 58, 938);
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
        ctx.lineWidth = def.isSynergy ? 11 : 9;
        ctx.stroke();

        ctx.strokeStyle = def.color;
        ctx.lineWidth = def.isSynergy ? 3.5 : 2.8;
        ctx.stroke();

        const pulseT = (this.animTime * 0.48 + i * 0.13) % 1;
        const pos = this.samplePolyline(pts, pulseT);
        ctx.fillStyle = PALETTE.white;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (unlocked) {
        ctx.strokeStyle = `${def.color}55`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([7, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(100, 120, 150, 0.2)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawCentralCpuHub(ctx: CanvasRenderingContext2D): void {
    const { x, y } = MOTHERBOARD_CENTER;
    ctx.save();
    ctx.translate(x, y);

    const grad = ctx.createRadialGradient(0, 0, 10, 0, 0, 88);
    grad.addColorStop(0, 'rgba(0, 240, 255, 0.36)');
    grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 88, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 60, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.38)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.lineDashOffset = -this.animTime * 24;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.shadowColor = PALETTE.cyan;
    ctx.shadowBlur = 20;
    this.tracePolygon(ctx, 8, 48, Math.PI / 8);
    ctx.fillStyle = '#081830';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = "900 17px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.white;
    ctx.fillText('CPU', 0, -8);
    ctx.font = "800 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText('OVERCLOCK', 0, 11);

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
      const r = def.isSynergy ? SYNERGY_CHIP_RADIUS : CORE_CHIP_RADIUS;

      ctx.save();
      ctx.translate(def.x, def.y);

      // Affordable shimmering ring
      if (affordable) {
        const pulse = 0.55 + 0.45 * Math.sin(this.animTime * 5 + i);
        ctx.beginPath();
        ctx.arc(0, 0, r + 7 + pulse * 3.5, 0, Math.PI * 2);
        ctx.strokeStyle = `${def.color}${Math.round((0.32 + pulse * 0.48) * 255)
          .toString(16)
          .padStart(2, '0')}`;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }

      if (isHovered) {
        ctx.scale(1.1, 1.1);
      }

      if (def.isSynergy) {
        // Distinct Glowing Diamond-Hex Synergy Housing!
        if (unlocked && (level > 0 || isHovered)) {
          ctx.shadowColor = def.color;
          ctx.shadowBlur = isHovered ? 24 : 14;
        }
        this.tracePolygon(ctx, 4, r + 3, 0);
        ctx.fillStyle = !unlocked ? '#0b101d' : level > 0 ? '#111e38' : '#0a1428';
        ctx.fill();
        ctx.strokeStyle = !unlocked
          ? 'rgba(115, 130, 155, 0.32)'
          : isMax
            ? PALETTE.emerald
            : affordable || level > 0
              ? def.color
              : `${def.color}70`;
        ctx.lineWidth = isHovered ? 3.2 : 2.5;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Inner synergy diamond trim
        this.tracePolygon(ctx, 4, r - 6, 0);
        ctx.strokeStyle = unlocked ? `${def.color}55` : 'rgba(115, 130, 155, 0.16)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        // Classic Octagonal Core Chip with PCB pins
        ctx.strokeStyle = unlocked ? `${def.color}88` : 'rgba(95, 112, 138, 0.25)';
        ctx.lineWidth = 1.8;
        for (let p = -14; p <= 14; p += 14) {
          ctx.beginPath();
          ctx.moveTo(p, -r - 4);
          ctx.lineTo(p, r + 4);
          ctx.moveTo(-r - 4, p);
          ctx.lineTo(r + 4, p);
          ctx.stroke();
        }

        if (unlocked && (level > 0 || isHovered)) {
          ctx.shadowColor = def.color;
          ctx.shadowBlur = isHovered ? 20 : 10;
        }
        this.tracePolygon(ctx, 8, r, Math.PI / 8);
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
        ctx.lineWidth = isHovered ? 3 : 2.2;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }

      // Icon glyph
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${def.isSynergy ? 20 : 18}px 'JetBrains Mono', Consolas, monospace`;
      ctx.fillStyle = !unlocked ? 'rgba(120, 136, 160, 0.45)' : isMax ? PALETTE.emerald : def.color;
      ctx.fillText(def.icon, 0, -5);

      // Level readout inside chip
      ctx.font = "800 11px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = unlocked ? PALETTE.white : PALETTE.textMuted;
      ctx.fillText(`${level}/${def.maxLevel}`, 0, 14);

      // Name label above chip
      ctx.font = "800 11px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = unlocked ? (def.isSynergy ? def.color : PALETTE.textMain) : 'rgba(127, 155, 184, 0.45)';
      ctx.fillText(
        `${def.isSynergy ? '★ ' : ''}${def.name.toUpperCase()}`,
        0,
        -r - 13
      );

      // Cost / status badge below chip
      const badgeText = !unlocked ? 'LOCKED' : isMax ? 'MAXED' : `${formatCompactNumber(cost)} ◆`;
      const badgeColor = !unlocked
        ? PALETTE.textMuted
        : isMax
          ? PALETTE.emerald
          : affordable
            ? PALETTE.emerald
            : PALETTE.crimson;

      ctx.font = "900 11px 'JetBrains Mono', Consolas, monospace";
      const bw = Math.max(62, ctx.measureText(badgeText).width + 14);
      ctx.fillStyle = 'rgba(5, 10, 22, 0.94)';
      ctx.fillRect(-bw * 0.5, r + 6, bw, 19);
      ctx.strokeStyle = `${badgeColor}88`;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(-bw * 0.5, r + 6, bw, 19);
      ctx.fillStyle = badgeColor;
      ctx.fillText(badgeText, 0, r + 15.5);

      ctx.restore();
    }
  }

  private drawSmoothTooltipCard(
    ctx: CanvasRenderingContext2D,
    save: SaveDataV1,
    dt: number
  ): void {
    const fadeSpeed = 10;
    if (this.hoveredId) {
      this.lastTooltipId = this.hoveredId;
      this.tooltipAlpha = Math.min(1, this.tooltipAlpha + dt * fadeSpeed);
    } else {
      this.tooltipAlpha = Math.max(0, this.tooltipAlpha - dt * fadeSpeed * 1.2);
      if (this.tooltipAlpha <= 0.01) {
        this.lastTooltipId = null;
        return;
      }
    }

    if (!this.lastTooltipId) return;
    const def = UPGRADE_MAP[this.lastTooltipId];
    const level = save.upgrades[def.id] ?? 0;
    const unlocked = isUpgradeUnlocked(def, save.upgrades);
    const isMax = level >= def.maxLevel;
    const cost = isMax ? 0 : getUpgradeCost(def, level);
    const affordable = unlocked && !isMax && save.dataBits >= cost;

    const cardW = 396;
    const cardH = def.isSynergy ? 226 : 198;
    let desiredX = def.x + 62;
    let desiredY = def.y - cardH * 0.5;
    if (desiredX + cardW > VIRTUAL_WIDTH - 42) {
      desiredX = def.x - cardW - 62;
    }
    if (desiredY < 104) desiredY = 104;
    if (desiredY + cardH > VIRTUAL_HEIGHT - 102) desiredY = VIRTUAL_HEIGHT - 102 - cardH;

    if (this.tooltipAlpha < 0.2) {
      this.tooltipX = desiredX;
      this.tooltipY = desiredY + 10;
    } else {
      const f = Math.min(1, dt * 18);
      this.tooltipX = lerp(this.tooltipX, desiredX, f);
      this.tooltipY = lerp(this.tooltipY, desiredY, f);
    }

    const tx = this.tooltipX;
    const ty = this.tooltipY + (1 - this.tooltipAlpha) * 8;

    ctx.save();
    ctx.globalAlpha = this.tooltipAlpha;

    ctx.shadowColor = def.color;
    ctx.shadowBlur = 18;
    ctx.fillStyle = 'rgba(6, 13, 28, 0.97)';
    ctx.fillRect(tx, ty, cardW, cardH);
    ctx.shadowBlur = 0;

    ctx.strokeStyle = def.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(tx, ty, cardW, cardH);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    let cursorY = ty + 24;

    if (def.isSynergy && def.synergyTag) {
      ctx.fillStyle = `${def.color}28`;
      ctx.fillRect(tx + 18, ty + 14, 198, 20);
      ctx.strokeStyle = `${def.color}88`;
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 18, ty + 14, 198, 20);
      ctx.font = "900 10px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = def.color;
      ctx.fillText(`★ SYNERGY // ${def.synergyTag}`, tx + 24, ty + 24);
      cursorY = ty + 52;
    }

    ctx.font = "900 18px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = def.color;
    ctx.fillText(def.name.toUpperCase(), tx + 18, cursorY);

    ctx.textAlign = 'right';
    ctx.font = "800 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(`LVL ${level} / ${def.maxLevel}`, tx + cardW - 18, cursorY);

    // Visual level bar pips
    const pipW = Math.min(26, (cardW - 36 - (def.maxLevel - 1) * 4) / def.maxLevel);
    for (let k = 0; k < def.maxLevel; k++) {
      ctx.fillStyle = k < level ? def.color : 'rgba(255, 255, 255, 0.12)';
      ctx.fillRect(tx + 18 + k * (pipW + 4), cursorY + 14, pipW, 4);
    }

    ctx.textAlign = 'left';
    ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = PALETTE.textMuted;
    const descEndY = this.drawWrappedLine(ctx, def.shortDesc, tx + 18, cursorY + 36, cardW - 36, 17);

    const statY = Math.max(cursorY + 86, descEndY + 10);
    ctx.font = "800 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMain;
    ctx.fillText(`CURRENT: ${def.formatValue(level)}`, tx + 18, statY);

    if (!isMax) {
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText(`NEXT:    ${def.formatValue(level + 1)}`, tx + 18, statY + 21);
    }

    ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
    const footerY = ty + cardH - 20;
    if (!unlocked && def.parentId) {
      const parentName = UPGRADE_MAP[def.parentId].name.toUpperCase();
      ctx.fillStyle = PALETTE.crimson;
      ctx.fillText(`REQUIRES ${parentName} LVL 1`, tx + 18, footerY);
    } else if (isMax) {
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText('★ MAXIMUM OVERCLOCK INSTALLED', tx + 18, footerY);
    } else if (affordable) {
      ctx.fillStyle = PALETTE.emerald;
      ctx.fillText(`CLICK TO INSTALL (${formatCompactNumber(cost)} ◆)`, tx + 18, footerY);
    } else {
      ctx.fillStyle = PALETTE.crimson;
      ctx.fillText(`NEED ${formatCompactNumber(cost)} ◆ DATA BITS`, tx + 18, footerY);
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
  ): number {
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
    if (line) {
      ctx.fillText(line, x, cy);
      cy += lineHeight;
    }
    return cy;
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

  private tracePolygon(
    ctx: CanvasRenderingContext2D,
    sides: number,
    radius: number,
    rotation = 0
  ): void {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rotation + (i * Math.PI * 2) / sides;
      const px = Math.cos(a) * radius;
      const py = Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }
}
