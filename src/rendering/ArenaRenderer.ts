import {
  CELL_SIZE,
  CORE_BASE_STATS,
  DOCK_HEIGHT,
  DOCK_TOP_Y,
  GRID_COLS,
  GRID_HEIGHT,
  GRID_ORIGIN_X,
  GRID_ORIGIN_Y,
  GRID_ROWS,
  GRID_WIDTH,
  HUD_TOP_HEIGHT,
  NODE_BLUEPRINTS,
  PALETTE,
  RUN_DURATION_SECONDS,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH
} from '../config/constants';
import { clamp, easeOutBack, formatCompactNumber, formatTimeMMSS, lerp } from '../core/MathUtils';
import type { CameraShake } from '../effects/CameraShake';
import type { FloatingTextPool } from '../effects/FloatingTextPool';
import type { ParticlePool } from '../effects/ParticlePool';
import type { RunSession } from '../gameplay/RunSession';
import type { Enemy, GridNode, HoverTooltipData, NodeKind, PlaceableNodeKind } from '../types/game';

/**
 * 100% Procedural Canvas 2D Renderer for NEON OVERCLOCK's tactical arena,
 * all 12 visual Synergy Upgrades, Multi-Phase 3:00 Omega Boss, and smooth DPS tooltips.
 */
export class ArenaRenderer {
  private bgTime = 0;

  // Smooth hover tooltip interpolation state
  private tooltipAlpha = 0;
  private tooltipDrawX = 0;
  private tooltipDrawY = 0;
  private cachedTooltip: HoverTooltipData | null = null;

  public renderTitleBackdrop(ctx: CanvasRenderingContext2D, dt: number): void {
    this.bgTime += dt;
    this.drawBackground(ctx, this.bgTime);
    this.drawTacticalGrid(ctx, null, null);

    const cx = VIRTUAL_WIDTH * 0.5;
    const cy = GRID_ORIGIN_Y + GRID_HEIGHT * 0.5;
    ctx.save();
    ctx.globalAlpha = 0.65;
    for (let i = 0; i < 3; i++) {
      const r = 90 + i * 75 + Math.sin(this.bgTime * 1.4 + i) * 8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(0, 240, 255, 0.22)' : 'rgba(232, 121, 249, 0.16)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([12, 16]);
      ctx.lineDashOffset = -this.bgTime * (18 + i * 12);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    this.drawCoreGraphics(ctx, cx, cy, this.bgTime * 0.7, 1, 1);
    ctx.restore();
  }

  public renderRun(
    ctx: CanvasRenderingContext2D,
    session: RunSession,
    particles: ParticlePool,
    floatingText: FloatingTextPool,
    camera: CameraShake,
    dt: number,
    tutorialWiredOnce: boolean,
    timeScale: 1 | 2
  ): void {
    this.bgTime += dt;

    // 1. Background (unshaken)
    this.drawBackground(ctx, this.bgTime);

    // 2. World Layer (with trauma camera shake)
    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);

    this.drawTacticalGrid(ctx, session, session.draggingNode?.hoverCell ?? session.hoverCell);
    this.drawSelectedOrHoveredRanges(ctx, session);
    this.drawIonFields(ctx, session);
    this.drawAmplifierLinks(ctx, session);
    this.drawPowerWires(ctx, session);
    this.drawTutorialWireGuide(ctx, session, tutorialWiredOnce);
    this.drawShockwaves(ctx, session);
    this.drawNodes(ctx, session);
    this.drawCoreAegisBlades(ctx, session);
    this.drawHarvesterDrones(ctx, session);
    this.drawDataBits(ctx, session);
    this.drawEnemies(ctx, session);
    this.drawBossBolts(ctx, session);
    this.drawProjectiles(ctx, session);
    this.drawMissiles(ctx, session);
    this.drawHyperbeams(ctx, session);
    this.drawLightningArcs(ctx, session);

    particles.render(ctx);
    floatingText.render(ctx);

    this.drawWireDragPreview(ctx, session);
    this.drawNodeDragGhost(ctx, session);
    this.drawCursorMagnetRing(ctx, session);

    ctx.restore();

    // 3. Screen-Space Overlays (Flashes, HUD, Boss Bar, Banners, Dock, Smooth Hover Tooltip)
    this.drawScreenFlashes(ctx, camera);
    this.drawTopHud(ctx, session, timeScale);
    this.drawBossPhaseBar(ctx, session);
    this.drawBossAndStatusBanners(ctx, session);
    this.drawBottomDock(ctx, session);
    this.drawSmoothHoverTooltip(ctx, session, Math.max(dt, 1 / 60));
  }

  private drawBackground(ctx: CanvasRenderingContext2D, time: number): void {
    const grad = ctx.createRadialGradient(
      VIRTUAL_WIDTH * 0.5,
      VIRTUAL_HEIGHT * 0.48,
      60,
      VIRTUAL_WIDTH * 0.5,
      VIRTUAL_HEIGHT * 0.5,
      1150
    );
    grad.addColorStop(0, '#0a162c');
    grad.addColorStop(0.55, '#050a17');
    grad.addColorStop(1, '#02040a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    ctx.save();
    ctx.strokeStyle = 'rgba(0, 210, 255, 0.045)';
    ctx.lineWidth = 1;
    const step = 64;
    for (let x = 0; x <= VIRTUAL_WIDTH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, HUD_TOP_HEIGHT);
      ctx.lineTo(x, DOCK_TOP_Y);
      ctx.stroke();
    }
    for (let y = HUD_TOP_HEIGHT; y <= DOCK_TOP_Y; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VIRTUAL_WIDTH, y);
      ctx.stroke();
    }

    const scanY = HUD_TOP_HEIGHT + ((time * 48) % (DOCK_TOP_Y - HUD_TOP_HEIGHT));
    const scanGrad = ctx.createLinearGradient(0, scanY - 30, 0, scanY + 30);
    scanGrad.addColorStop(0, 'rgba(0, 240, 255, 0)');
    scanGrad.addColorStop(0.5, 'rgba(0, 240, 255, 0.045)');
    scanGrad.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = scanGrad;
    ctx.fillRect(0, scanY - 30, VIRTUAL_WIDTH, 60);
    ctx.restore();
  }

  private drawTacticalGrid(
    ctx: CanvasRenderingContext2D,
    session: RunSession | null,
    hoverCell: { col: number; row: number } | null
  ): void {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 15, 31, 0.72)';
    ctx.fillRect(GRID_ORIGIN_X, GRID_ORIGIN_Y, GRID_WIDTH, GRID_HEIGHT);

    ctx.strokeStyle = PALETTE.gridLine;
    ctx.lineWidth = 1;
    for (let c = 0; c <= GRID_COLS; c++) {
      const x = GRID_ORIGIN_X + c * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(x, GRID_ORIGIN_Y);
      ctx.lineTo(x, GRID_ORIGIN_Y + GRID_HEIGHT);
      ctx.stroke();
    }
    for (let r = 0; r <= GRID_ROWS; r++) {
      const y = GRID_ORIGIN_Y + r * CELL_SIZE;
      ctx.beginPath();
      ctx.moveTo(GRID_ORIGIN_X, y);
      ctx.lineTo(GRID_ORIGIN_X + GRID_WIDTH, y);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
    for (let c = 1; c < GRID_COLS; c++) {
      for (let r = 1; r < GRID_ROWS; r++) {
        const ix = GRID_ORIGIN_X + c * CELL_SIZE;
        const iy = GRID_ORIGIN_Y + r * CELL_SIZE;
        ctx.fillRect(ix - 2, iy - 0.5, 4, 1);
        ctx.fillRect(ix - 0.5, iy - 2, 1, 4);
      }
    }

    ctx.strokeStyle = PALETTE.gridBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(GRID_ORIGIN_X, GRID_ORIGIN_Y, GRID_WIDTH, GRID_HEIGHT);

    if (hoverCell && session) {
      const cx = GRID_ORIGIN_X + hoverCell.col * CELL_SIZE;
      const cy = GRID_ORIGIN_Y + hoverCell.row * CELL_SIZE;
      if (session.draggingNode) {
        const ok = session.draggingNode.canPlace;
        ctx.fillStyle = ok ? 'rgba(0, 255, 157, 0.16)' : 'rgba(255, 51, 102, 0.18)';
        ctx.strokeStyle = ok ? PALETTE.emerald : PALETTE.crimson;
        ctx.lineWidth = 2;
        ctx.fillRect(cx + 2, cy + 2, CELL_SIZE - 4, CELL_SIZE - 4);
        ctx.strokeRect(cx + 2, cy + 2, CELL_SIZE - 4, CELL_SIZE - 4);
      } else {
        ctx.fillStyle = 'rgba(0, 240, 255, 0.06)';
        ctx.fillRect(cx + 1, cy + 1, CELL_SIZE - 2, CELL_SIZE - 2);
      }
    }

    ctx.restore();
  }

  private drawSelectedOrHoveredRanges(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const inspectId = session.draggingWire?.sourceNodeId ?? session.selectedNodeId ?? session.hoverNodeId;
    if (!inspectId) return;
    const node = session.grid.nodes.get(inspectId);
    if (!node) return;

    ctx.save();
    if (session.draggingWire || session.clickWireSourceId === node.id) {
      const reach = session.grid.getWireReach(node, session.bonuses);
      ctx.beginPath();
      ctx.arc(node.x, node.y, reach, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.34)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    let range = 0;
    let color: string = PALETTE.cyan;
    if (node.kind === 'core') {
      range = CORE_BASE_STATS.range + 60;
      color = PALETTE.cyan;
    } else if (node.kind === 'turret') {
      range = NODE_BLUEPRINTS.turret.range + (node.tier - 1) * 42;
      color = PALETTE.cyan;
    } else if (node.kind === 'splitter') {
      range = NODE_BLUEPRINTS.splitter.range + (node.tier - 1) * 30;
      color = PALETTE.magenta;
    } else if (node.kind === 'amplifier') {
      const half = (session.bonuses.ampRangeCells + 0.5) * CELL_SIZE;
      ctx.fillStyle = 'rgba(255, 184, 0, 0.08)';
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([6, 6]);
      ctx.fillRect(node.x - half, node.y - half, half * 2, half * 2);
      ctx.strokeRect(node.x - half, node.y - half, half * 2, half * 2);
      ctx.setLineDash([]);
    }

    if (range > 0) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, range, 0, Math.PI * 2);
      ctx.fillStyle = `${color}12`;
      ctx.fill();
      ctx.strokeStyle = `${color}66`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawIonFields(ctx: CanvasRenderingContext2D, session: RunSession): void {
    if (session.ionFields.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < session.ionFields.length; i++) {
      const f = session.ionFields[i];
      const alpha = clamp(f.life / Math.min(0.6, f.maxLife), 0, 1);

      const grad = ctx.createRadialGradient(f.x, f.y, 4, f.x, f.y, f.radius);
      grad.addColorStop(0, `rgba(110, 231, 255, ${0.28 * alpha})`);
      grad.addColorStop(0.7, `rgba(0, 240, 255, ${0.14 * alpha})`);
      grad.addColorStop(1, 'rgba(0, 240, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(110, 231, 255, ${0.65 * alpha})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 10]);
      ctx.lineDashOffset = -this.bgTime * 75;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius * 0.92, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  private drawAmplifierLinks(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const all = Array.from(session.grid.nodes.values());
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 184, 0, 0.32)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -this.bgTime * 28;

    for (let i = 0; i < all.length; i++) {
      const amp = all[i];
      if (amp.kind !== 'amplifier' || !amp.powered) continue;

      for (let j = 0; j < all.length; j++) {
        const other = all[j];
        if (other.id === amp.id || other.kind === 'core' || !other.powered) continue;
        if (Math.max(Math.abs(other.col - amp.col), Math.abs(other.row - amp.row)) <= session.bonuses.ampRangeCells) {
          ctx.beginPath();
          ctx.moveTo(amp.x, amp.y);
          ctx.lineTo(other.x, other.y);
          ctx.stroke();
        }
      }
    }

    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawPowerWires(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const wires = session.grid.wires;
    const isLaserWire = session.bonuses.wireLaserDps > 0;

    ctx.save();
    ctx.lineCap = 'round';

    for (let i = 0; i < wires.length; i++) {
      const w = wires[i];
      const from = session.grid.nodes.get(w.fromId);
      const to = session.grid.nodes.get(w.toId);
      if (!from || !to) continue;

      const isHovered = session.hoverWireId === w.id;
      const animT = w.createAnim;
      const ex = from.x + (to.x - from.x) * animT;
      const ey = from.y + (to.y - from.y) * animT;

      const wireColor = isHovered
        ? PALETTE.crimson
        : !w.active
          ? 'rgba(130, 150, 180, 0.45)'
          : isLaserWire
            ? '#ff52c8'
            : from.kind === 'splitter'
              ? PALETTE.magenta
              : PALETTE.cyan;

      if (w.active || isHovered) {
        ctx.save();
        ctx.strokeStyle = wireColor;
        ctx.globalAlpha = isHovered ? 0.55 : isLaserWire ? 0.42 : 0.28;
        ctx.lineWidth = isHovered ? 10 : isLaserWire ? 12 : 8;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = isLaserWire && w.active && !isHovered ? PALETTE.white : wireColor;
      ctx.lineWidth = isHovered ? 3.5 : w.active ? (isLaserWire ? 3 : 2.6) : 2;
      if (!w.active) ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      if (w.active && animT >= 0.99) {
        for (let p = 0; p < 2; p++) {
          const t = (w.pulseOffset + p * 0.5) % 1;
          const px = from.x + (to.x - from.x) * t;
          const py = from.y + (to.y - from.y) * t;

          ctx.fillStyle = PALETTE.white;
          ctx.beginPath();
          ctx.arc(px, py, 3.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = wireColor;
          ctx.globalAlpha = 0.45;
          ctx.beginPath();
          ctx.arc(px, py, 8.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    }

    ctx.restore();
  }

  private drawTutorialWireGuide(
    ctx: CanvasRenderingContext2D,
    session: RunSession,
    tutorialWiredOnce: boolean
  ): void {
    if (tutorialWiredOnce || session.draggingWire) return;
    const unpowered = session.grid.getUnpoweredNodes();
    if (unpowered.length === 0) return;

    const core = session.grid.getCore();
    const target = unpowered[0];
    const pulse = 0.65 + 0.35 * Math.sin(this.bgTime * 6);

    ctx.save();
    ctx.strokeStyle = `rgba(255, 184, 0, ${0.85 * pulse})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -this.bgTime * 48;
    ctx.beginPath();
    ctx.moveTo(core.x, core.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);

    const mx = (core.x + target.x) * 0.5;
    const my = (core.y + target.y) * 0.5 - 24;
    ctx.font = "900 14px 'JetBrains Mono', Consolas, monospace";
    const label = 'DRAG WIRE: CORE → NODE';
    const w = ctx.measureText(label).width + 20;
    ctx.fillStyle = 'rgba(8, 16, 34, 0.94)';
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 1.5;
    ctx.fillRect(mx - w * 0.5, my - 13, w, 26);
    ctx.strokeRect(mx - w * 0.5, my - 13, w, 26);
    ctx.fillStyle = PALETTE.amber;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, mx, my);
    ctx.restore();
  }

  private drawNodes(ctx: CanvasRenderingContext2D, session: RunSession): void {
    for (const node of session.grid.nodes.values()) {
      const scale = node.spawnAnim < 1 ? easeOutBack(node.spawnAnim) : 1;
      const isSelected = session.selectedNodeId === node.id;
      const isHovered = session.hoverNodeId === node.id;

      ctx.save();
      ctx.translate(node.x, node.y);
      ctx.scale(scale, scale);

      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(0, 0, node.kind === 'core' ? 46 : 38, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected ? PALETTE.white : 'rgba(0, 240, 255, 0.55)';
        ctx.lineWidth = isSelected ? 2.4 : 1.5;
        ctx.stroke();
      }

      if (node.kind === 'core') {
        const hpRatio = session.coreMaxHp > 0 ? session.coreHp / session.coreMaxHp : 0;
        this.drawCoreGraphics(ctx, 0, 0, node.angle, hpRatio, 1);

        // Hyperbeam charge pips around Core when synergy unlocked
        if (session.bonuses.coreHyperbeamLevel > 0) {
          const charges = session.coreShotCounter % 5;
          for (let c = 0; c < 5; c++) {
            const a = -Math.PI * 0.78 + c * 0.14;
            ctx.beginPath();
            ctx.arc(Math.cos(a) * 44, Math.sin(a) * 44, 3.2, 0, Math.PI * 2);
            ctx.fillStyle = c < charges ? '#fde047' : 'rgba(253, 224, 71, 0.22)';
            ctx.fill();
          }
        }
      } else {
        this.drawPlacedNodeGraphics(ctx, node, session);
      }

      const maxPorts = session.grid.getMaxOutgoingPorts(node, session.bonuses);
      const usedPorts = session.grid.getUsedOutgoingPorts(node.id);
      const pipGap = 9;
      const startX = -((maxPorts - 1) * pipGap) * 0.5;
      const pipY = node.kind === 'core' ? 44 : 34;

      for (let i = 0; i < maxPorts; i++) {
        const px = startX + i * pipGap;
        const used = i < usedPorts;
        ctx.beginPath();
        ctx.arc(px, pipY, 3.1, 0, Math.PI * 2);
        ctx.fillStyle = used ? PALETTE.cyan : 'rgba(130, 165, 200, 0.35)';
        ctx.fill();
        if (used) {
          ctx.strokeStyle = PALETTE.white;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }

      if (node.kind !== 'core' && !node.powered) {
        const pulse = 0.55 + 0.45 * Math.sin(this.bgTime * 7);
        ctx.beginPath();
        ctx.arc(0, 0, 35, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 184, 0, ${0.8 * pulse})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.font = "800 10px 'JetBrains Mono', Consolas, monospace";
        ctx.fillStyle = PALETTE.amber;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('UNPOWERED', 0, -40);
      }

      ctx.restore();
    }
  }

  private drawCoreAegisBlades(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const count = session.bonuses.coreOrbitalCount;
    if (count <= 0) return;

    const core = session.grid.getCore();
    const orbitR = 96;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(core.x, core.y, orbitR, 0, Math.PI * 2);
    ctx.stroke();

    for (let k = 0; k < count; k++) {
      const ang = session.coreOrbitalAngle + (k * Math.PI * 2) / count;
      const bx = core.x + Math.cos(ang) * orbitR;
      const by = core.y + Math.sin(ang) * orbitR;

      // Trailing arc
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(core.x, core.y, orbitR, ang - 0.35, ang);
      ctx.stroke();

      // Blade diamond
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(ang + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawHarvesterDrones(ctx: CanvasRenderingContext2D, session: RunSession): void {
    if (session.drones.length === 0) return;

    ctx.save();
    for (let i = 0; i < session.drones.length; i++) {
      const d = session.drones[i];
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);

      ctx.fillStyle = 'rgba(110, 231, 183, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-8, -7);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-8, 7);
      ctx.closePath();
      ctx.fillStyle = '#6ee7b7';
      ctx.fill();
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawCoreGraphics(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    hpRatio: number,
    glowScale: number
  ): void {
    ctx.save();
    ctx.translate(x, y);

    const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 62 * glowScale);
    aura.addColorStop(0, 'rgba(0, 240, 255, 0.42)');
    aura.addColorStop(0.55, 'rgba(0, 240, 255, 0.12)');
    aura.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 62 * glowScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.52)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 32, Math.sin(a) * 32);
      ctx.lineTo(Math.cos(a) * 40, Math.sin(a) * 40);
      ctx.stroke();
    }

    ctx.save();
    ctx.shadowColor = PALETTE.cyan;
    ctx.shadowBlur = 18;
    this.tracePolygon(ctx, 8, 34, Math.PI / 8);
    ctx.fillStyle = '#091a34';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 2.8;
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(hpRatio, 0, 1));
    ctx.strokeStyle = hpRatio > 0.35 ? PALETTE.emerald : PALETTE.crimson;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.save();
    ctx.rotate(this.bgTime * 0.9);
    this.tracePolygon(ctx, 4, 14, Math.PI / 4);
    ctx.fillStyle = 'rgba(0, 240, 255, 0.25)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.white;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.rotate(angle);
    ctx.fillStyle = PALETTE.white;
    ctx.fillRect(10, -2.5, 18, 5);
    ctx.restore();

    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawPlacedNodeGraphics(
    ctx: CanvasRenderingContext2D,
    node: GridNode,
    session: RunSession
  ): void {
    const bp = NODE_BLUEPRINTS[node.kind as PlaceableNodeKind];
    const color = node.powered ? bp.color : PALETTE.unpowered;

    if (node.powered) {
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 42);
      grad.addColorStop(0, `${color}44`);
      grad.addColorStop(1, `${color}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.fill();
    }

    if (node.powered && node.ampStacks > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, 31, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 184, 0, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    ctx.save();
    if (node.powered) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
    }

    if (node.kind === 'turret') {
      this.tracePolygon(ctx, 8, 25, Math.PI / 8);
      ctx.fillStyle = '#08172b';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.save();
      ctx.rotate(node.angle);
      const kick = node.recoil * 6;
      ctx.fillStyle = color;
      ctx.fillRect(4 - kick, -6.5, 22, 4);
      ctx.fillRect(4 - kick, 2.5, 22, 4);
      ctx.fillStyle = node.powered ? PALETTE.white : '#7a8da5';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (node.kind === 'amplifier') {
      this.tracePolygon(ctx, 6, 26 + node.recoil * 4, 0);
      ctx.fillStyle = '#1b1407';
      ctx.fill();
      ctx.strokeStyle =
        node.powered && session.bonuses.ampOverchargeLevel > 0 ? '#38f8ff' : color;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      const pulseR = 11 + Math.sin(node.pulsePhase) * 3;
      this.tracePolygon(ctx, 6, pulseR, this.bgTime * 0.9);
      ctx.fillStyle = node.powered ? `${color}55` : 'rgba(100,115,135,0.25)';
      ctx.fill();
      ctx.strokeStyle = node.powered ? PALETTE.white : color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (node.kind === 'miner') {
      this.tracePolygon(ctx, 4, 27, 0);
      ctx.fillStyle = '#061f18';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.save();
      ctx.rotate(node.powered ? this.bgTime * 2.2 : 0);
      this.tracePolygon(ctx, 4, 13, Math.PI / 4);
      ctx.fillStyle = node.powered ? color : '#5c6e85';
      ctx.fill();
      ctx.restore();
    } else if (node.kind === 'splitter') {
      this.tracePolygon(ctx, 4, 28 + node.recoil * 3, Math.PI / 4);
      ctx.fillStyle = '#1d0a24';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16, Math.sin(a) * 16, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = node.powered ? PALETTE.white : color;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 7 + node.recoil * 4, 0, Math.PI * 2);
      ctx.fillStyle = session.bonuses.splitterPrismBeams > 0 && node.powered ? '#ffffff' : color;
      ctx.fill();
    }
    ctx.restore();

    if (node.tier > 1) {
      ctx.fillStyle = PALETTE.amber;
      const count = node.tier;
      for (let i = 0; i < count; i++) {
        const ox = (i - (count - 1) * 0.5) * 9;
        ctx.beginPath();
        ctx.moveTo(ox, -35);
        ctx.lineTo(ox + 3.5, -29);
        ctx.lineTo(ox - 3.5, -29);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const enemies = session.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const baseColor = session.getEnemyColor(e.kind);
      const isFlash = e.flashTimer > 0;
      const drawColor = isFlash ? PALETTE.white : baseColor;

      ctx.save();
      ctx.translate(e.x, e.y);

      if (e.isBoss || e.kind === 'elite') {
        ctx.shadowColor = drawColor;
        ctx.shadowBlur = e.isBoss ? 26 : 14;
      }

      if (e.kind === 'minibug') {
        ctx.rotate(e.angle);
        ctx.beginPath();
        ctx.moveTo(e.radius * 1.2, 0);
        ctx.lineTo(-e.radius * 0.8, -e.radius * 0.9);
        ctx.lineTo(-e.radius * 0.3, 0);
        ctx.lineTo(-e.radius * 0.8, e.radius * 0.9);
        ctx.closePath();
        ctx.fillStyle = isFlash ? PALETTE.white : '#1b2b06';
        ctx.fill();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else if (e.kind === 'glitch') {
        ctx.rotate(e.angle);
        ctx.beginPath();
        ctx.moveTo(e.radius * 1.25, 0);
        ctx.lineTo(-e.radius * 0.9, -e.radius * 0.85);
        ctx.lineTo(-e.radius * 0.45, 0);
        ctx.lineTo(-e.radius * 0.9, e.radius * 0.85);
        ctx.closePath();
        ctx.fillStyle = isFlash ? PALETTE.white : '#2a0715';
        ctx.fill();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (e.kind === 'trojan') {
        ctx.rotate(this.bgTime * 0.85);
        this.tracePolygon(ctx, 6, e.radius, 0);
        ctx.fillStyle = isFlash ? PALETTE.white : '#2a1306';
        ctx.fill();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = 3;
        ctx.stroke();

        this.tracePolygon(ctx, 6, e.radius * 0.52, Math.PI / 6);
        ctx.strokeStyle = isFlash ? PALETTE.white : PALETTE.amber;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (e.kind === 'worm') {
        const backX = -Math.cos(e.angle);
        const backY = -Math.sin(e.angle);
        for (let s = 3; s >= 0; s--) {
          const sx = backX * s * 11;
          const sy = backY * s * 11 + Math.sin(e.wobblePhase - s * 0.9) * 4;
          const r = e.radius * (1 - s * 0.16);
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fillStyle = isFlash ? PALETTE.white : s === 0 ? '#360a2e' : 'rgba(255, 79, 216, 0.25)';
          ctx.fill();
          ctx.strokeStyle = drawColor;
          ctx.lineWidth = s === 0 ? 2.5 : 1.6;
          ctx.stroke();
        }
      } else if (e.kind === 'phage') {
        ctx.rotate(this.bgTime * 2.1);
        this.tracePolygon(ctx, 4, e.radius * 1.08, 0);
        ctx.fillStyle = isFlash ? PALETTE.white : '#1b092f';
        ctx.fill();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        this.tracePolygon(ctx, 4, e.radius * 0.62, Math.PI / 4);
        ctx.strokeStyle = isFlash ? PALETTE.white : PALETTE.magenta;
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else if (e.kind === 'elite') {
        // Armored Elite Dreadnought with visible ablative shield plates
        ctx.save();
        ctx.rotate(this.bgTime * 0.65);
        this.tracePolygon(ctx, 8, e.radius, Math.PI / 8);
        ctx.fillStyle = isFlash ? PALETTE.white : '#2c1504';
        ctx.fill();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = 3.2;
        ctx.stroke();

        this.tracePolygon(ctx, 4, e.radius * 0.56, 0);
        ctx.strokeStyle = isFlash ? PALETTE.white : PALETTE.crimson;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        // Ablative Shield Arcs while armor > 0
        if (e.armor > 0) {
          const armorRatio = clamp(e.armor / Math.max(1, e.maxArmor), 0, 1);
          const plates = Math.max(1, Math.ceil(armorRatio * 4));
          ctx.strokeStyle = '#38f8ff';
          ctx.lineWidth = 4;
          for (let p = 0; p < plates; p++) {
            const sa = this.bgTime * 1.3 + (p * Math.PI) / 2;
            ctx.beginPath();
            ctx.arc(0, 0, e.radius + 7, sa, sa + 1.05);
            ctx.stroke();
          }
        }
      } else if (e.kind === 'omega_boss') {
        // Multi-Phase 3:00 Omega Boss transforms visually per phase!
        const phaseColor =
          e.bossPhase === 1 ? '#ff3366' : e.bossPhase === 2 ? '#e879f9' : '#ff1744';

        // Phase 3 Meltdown blazing aura
        if (e.bossPhase === 3) {
          const rad = ctx.createRadialGradient(0, 0, 10, 0, 0, e.radius + 44);
          rad.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
          rad.addColorStop(0.5, 'rgba(255, 23, 68, 0.32)');
          rad.addColorStop(1, 'rgba(255, 23, 68, 0)');
          ctx.fillStyle = rad;
          ctx.beginPath();
          ctx.arc(0, 0, e.radius + 44, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.save();
        ctx.rotate(this.bgTime * (0.6 + e.bossPhase * 0.45));
        this.tracePolygon(ctx, 8, e.radius, 0);
        ctx.fillStyle = isFlash ? PALETTE.white : '#280410';
        ctx.fill();
        ctx.strokeStyle = isFlash ? PALETTE.white : phaseColor;
        ctx.lineWidth = 4.5;
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.rotate(-this.bgTime * (1.2 + e.bossPhase * 0.6));
        this.tracePolygon(ctx, 4, e.radius * 0.68, Math.PI / 4);
        ctx.strokeStyle = isFlash ? PALETTE.white : PALETTE.amber;
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.restore();

        // Phase 1 Shield Shell Arcs
        if (e.armor > 0) {
          ctx.strokeStyle = '#38f8ff';
          ctx.lineWidth = 5;
          for (let p = 0; p < 4; p++) {
            const sa = this.bgTime * 1.1 + (p * Math.PI) / 2;
            ctx.beginPath();
            ctx.arc(0, 0, e.radius + 11, sa, sa + 1.0);
            ctx.stroke();
          }
        }

        // Orbiting boss nodes (count scales with phase!)
        const orbCount = 3 + e.bossPhase;
        for (let k = 0; k < orbCount; k++) {
          const oa = this.bgTime * (2.0 + e.bossPhase * 0.5) + (k * Math.PI * 2) / orbCount;
          const ox = Math.cos(oa) * (e.radius + 20);
          const oy = Math.sin(oa) * (e.radius + 20);
          ctx.fillStyle = isFlash ? PALETTE.white : e.bossPhase === 3 ? PALETTE.white : PALETTE.amber;
          ctx.beginPath();
          ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Harmonic Resonance Mark (+30% Dmg Taken)
      if (e.resonanceTimer > 0 && !isFlash) {
        ctx.save();
        ctx.rotate(-this.bgTime * 3);
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 1.8;
        this.tracePolygon(ctx, 4, e.radius + 10, 0);
        ctx.stroke();
        ctx.restore();
      }

      // EMP Stun electric ring
      if (e.stunTimer > 0 && !isFlash) {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 7, 0, Math.PI * 2);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      } else if (e.slowTimer > 0 && !isFlash) {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();

      if (!e.isBoss && (e.hp < e.maxHp || e.armor > 0)) {
        this.drawEnemyHpBar(ctx, e);
      }
    }
  }

  private drawEnemyHpBar(ctx: CanvasRenderingContext2D, e: Enemy): void {
    const barW = Math.max(30, e.radius * 2.1);
    const barH = 4;
    const bx = e.x - barW * 0.5;
    const by = e.y - e.radius - 13;
    const ratio = clamp(e.hp / e.maxHp, 0, 1);

    ctx.fillStyle = 'rgba(4, 7, 17, 0.88)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = ratio > 0.4 ? PALETTE.amber : PALETTE.crimson;
    ctx.fillRect(bx, by, barW * ratio, barH);

    if (e.maxArmor > 0 && e.armor > 0) {
      const armorRatio = clamp(e.armor / e.maxArmor, 0, 1);
      ctx.fillStyle = '#38f8ff';
      ctx.fillRect(bx, by - 4, barW * armorRatio, 3);
    }
  }

  private drawBossBolts(ctx: CanvasRenderingContext2D, session: RunSession): void {
    if (session.bossBolts.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < session.bossBolts.length; i++) {
      const b = session.bossBolts[i];
      ctx.fillStyle = 'rgba(255, 23, 84, 0.45)';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = PALETTE.crimson;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const list = session.projectiles;
    if (list.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const tailMul = p.overcharged ? 0.036 : 0.024;
      const tailX = p.x - p.vx * tailMul;
      const tailY = p.y - p.vy * tailMul;

      if (p.overcharged) {
        // Blazing 2x Overcharge Pulse beam + plasma ring!
        ctx.strokeStyle = '#38f8ff';
        ctx.lineWidth = p.radius * 2.1;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffe066';
        ctx.lineWidth = p.radius * 1.15;
        ctx.globalAlpha = 0.9;
        ctx.stroke();

        ctx.fillStyle = PALETTE.white;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.isCrit ? 9 : 6;
        ctx.globalAlpha = 0.52;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.strokeStyle = PALETTE.white;
        ctx.lineWidth = p.isCrit ? 3.5 : 2.3;
        ctx.globalAlpha = 0.96;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawMissiles(ctx: CanvasRenderingContext2D, session: RunSession): void {
    if (session.missiles.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < session.missiles.length; i++) {
      const m = session.missiles[i];
      if (m.trail.length >= 2) {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 4;
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.moveTo(m.trail[0].x, m.trail[0].y);
        for (let t = 1; t < m.trail.length; t++) {
          ctx.lineTo(m.trail[t].x, m.trail[t].y);
        }
        ctx.stroke();
      }

      const ang = Math.atan2(m.vy, m.vx);
      ctx.save();
      ctx.globalAlpha = 1;
      ctx.translate(m.x, m.y);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-6, -5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 5);
      ctx.closePath();
      ctx.fillStyle = PALETTE.white;
      ctx.fill();
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  private drawHyperbeams(ctx: CanvasRenderingContext2D, session: RunSession): void {
    if (session.hyperbeams.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < session.hyperbeams.length; i++) {
      const b = session.hyperbeams[i];
      const t = clamp(b.life / b.maxLife, 0, 1);

      ctx.globalAlpha = t * 0.45;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * 2.2 * t;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.globalAlpha = t;
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = b.width * 0.55 * t;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawLightningArcs(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const arcs = session.lightningArcs;
    if (arcs.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let i = 0; i < arcs.length; i++) {
      const arc = arcs[i];
      const alpha = clamp(arc.life / arc.maxLife, 0, 1);

      ctx.globalAlpha = alpha * 0.55;
      ctx.strokeStyle = arc.color;
      ctx.lineWidth = arc.width * 3.2;
      ctx.beginPath();
      for (let j = 0; j < arc.points.length; j++) {
        const pt = arc.points[j];
        if (j === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = arc.width * 0.85;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawShockwaves(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const waves = session.shockwaves;
    if (waves.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < waves.length; i++) {
      const sw = waves[i];
      const alpha = clamp(sw.life / sw.maxLife, 0, 1);
      ctx.globalAlpha = alpha * 0.82;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = sw.lineWidth * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawDataBits(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const bits = session.dataBits;
    if (bits.length === 0) return;

    ctx.save();
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i];
      const fade = b.life < 2.5 ? b.life / 2.5 : 1;

      if (b.magnetized) {
        ctx.strokeStyle = `${b.color}55`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(session.pointerX, session.pointerY);
        ctx.stroke();
      }

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.spin);

      ctx.fillStyle = `${b.color}44`;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(0, -b.radius * 1.25);
      ctx.lineTo(b.radius * 0.9, 0);
      ctx.lineTo(0, b.radius * 1.25);
      ctx.lineTo(-b.radius * 0.9, 0);
      ctx.closePath();
      ctx.fillStyle = b.color;
      ctx.fill();
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawWireDragPreview(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const sourceId = session.draggingWire?.sourceNodeId ?? session.clickWireSourceId;
    if (!sourceId) return;
    const source = session.grid.nodes.get(sourceId);
    if (!source) return;

    const endX = session.draggingWire
      ? session.draggingWire.hoverTargetId
        ? (session.grid.nodes.get(session.draggingWire.hoverTargetId)?.x ?? session.draggingWire.currentX)
        : session.draggingWire.currentX
      : session.pointerX;
    const endY = session.draggingWire
      ? session.draggingWire.hoverTargetId
        ? (session.grid.nodes.get(session.draggingWire.hoverTargetId)?.y ?? session.draggingWire.currentY)
        : session.draggingWire.currentY
      : session.pointerY;

    const validation = session.draggingWire?.validation ?? null;
    const color =
      validation && !validation.valid
        ? PALETTE.crimson
        : validation && validation.valid
          ? PALETTE.emerald
          : PALETTE.cyan;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.5;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(source.x, source.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(endX, endY, validation ? 38 : 10, 0, Math.PI * 2);
    ctx.lineWidth = 2.4;
    ctx.stroke();

    if (validation && !validation.valid && validation.reason) {
      ctx.shadowBlur = 0;
      ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
      const tw = ctx.measureText(validation.reason).width + 16;
      ctx.fillStyle = 'rgba(20, 4, 12, 0.92)';
      ctx.fillRect(endX - tw * 0.5, endY - 58, tw, 24);
      ctx.strokeStyle = PALETTE.crimson;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(endX - tw * 0.5, endY - 58, tw, 24);
      ctx.fillStyle = PALETTE.crimson;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(validation.reason, endX, endY - 46);
    }
    ctx.restore();
  }

  private drawNodeDragGhost(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const drag = session.draggingNode;
    if (!drag) return;

    const bp = NODE_BLUEPRINTS[drag.kind];
    let gx = drag.x;
    let gy = drag.y;
    if (drag.hoverCell) {
      const snap = session.grid.cellToWorld(drag.hoverCell.col, drag.hoverCell.row);
      gx = snap.x;
      gy = snap.y;
    }

    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.translate(gx, gy);

    if (drag.hoverCell && drag.canPlace) {
      if (drag.kind === 'amplifier') {
        const half = (session.bonuses.ampRangeCells + 0.5) * CELL_SIZE;
        ctx.fillStyle = 'rgba(255, 184, 0, 0.08)';
        ctx.strokeStyle = 'rgba(255, 184, 0, 0.5)';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-half, -half, half * 2, half * 2);
        ctx.strokeRect(-half, -half, half * 2, half * 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, bp.range, 0, Math.PI * 2);
        ctx.fillStyle = `${bp.color}12`;
        ctx.fill();
        ctx.strokeStyle = `${bp.color}55`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    const previewColor = drag.hoverCell && !drag.canPlace ? PALETTE.crimson : bp.color;
    this.tracePolygon(ctx, drag.kind === 'turret' ? 8 : drag.kind === 'amplifier' ? 6 : 4, 26, Math.PI / 8);
    ctx.fillStyle = `${previewColor}33`;
    ctx.fill();
    ctx.strokeStyle = previewColor;
    ctx.lineWidth = 2.6;
    ctx.stroke();

    ctx.font = "800 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bp.name, 0, -40);
    ctx.restore();
  }

  private drawCursorMagnetRing(ctx: CanvasRenderingContext2D, session: RunSession): void {
    if (session.pointerY > DOCK_TOP_Y || session.pointerY < HUD_TOP_HEIGHT) return;

    const r = session.bonuses.magnetRadius;
    const isVortex = session.bonuses.magnetVortexDps > 0;

    ctx.save();
    if (isVortex) {
      const grad = ctx.createRadialGradient(
        session.pointerX,
        session.pointerY,
        6,
        session.pointerX,
        session.pointerY,
        r
      );
      grad.addColorStop(0, 'rgba(52, 211, 153, 0.14)');
      grad.addColorStop(1, 'rgba(52, 211, 153, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(session.pointerX, session.pointerY, r, 0, Math.PI * 2);
      ctx.fill();

      // Swirling orbital vortex arcs
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
      ctx.lineWidth = 2;
      for (let k = 0; k < 3; k++) {
        const a = this.bgTime * 2.8 + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(session.pointerX, session.pointerY, r * 0.72, a, a + 0.85);
        ctx.stroke();
      }

      // Active emerald siphon beams to slowed enemies inside radius
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < session.cursorSiphonTargets.length; i++) {
        const t = session.cursorSiphonTargets[i];
        ctx.beginPath();
        ctx.moveTo(session.pointerX, session.pointerY);
        ctx.lineTo(t.x, t.y);
        ctx.stroke();
      }
    }

    ctx.beginPath();
    ctx.arc(session.pointerX, session.pointerY, r, 0, Math.PI * 2);
    ctx.strokeStyle = isVortex ? 'rgba(52, 211, 153, 0.35)' : 'rgba(0, 255, 157, 0.16)';
    ctx.lineWidth = isVortex ? 1.8 : 1.4;
    ctx.setLineDash([8, 10]);
    ctx.lineDashOffset = -this.bgTime * (isVortex ? 42 : 22);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  private drawScreenFlashes(ctx: CanvasRenderingContext2D, camera: CameraShake): void {
    if (camera.coreFlashAlpha > 0.01) {
      ctx.save();
      const grad = ctx.createRadialGradient(
        VIRTUAL_WIDTH * 0.5,
        VIRTUAL_HEIGHT * 0.5,
        360,
        VIRTUAL_WIDTH * 0.5,
        VIRTUAL_HEIGHT * 0.5,
        1120
      );
      grad.addColorStop(0, 'rgba(255, 30, 80, 0)');
      grad.addColorStop(1, `rgba(255, 30, 80, ${camera.coreFlashAlpha * 0.72})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.restore();
    }

    if (camera.critFlashAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${camera.critFlashAlpha * 0.35})`;
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      ctx.restore();
    }
  }

  private drawTopHud(ctx: CanvasRenderingContext2D, session: RunSession, timeScale: 1 | 2): void {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 10, 22, 0.92)';
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, HUD_TOP_HEIGHT);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, HUD_TOP_HEIGHT);
    ctx.lineTo(VIRTUAL_WIDTH, HUD_TOP_HEIGHT);
    ctx.stroke();

    // Core Integrity Bar
    const hpRatio = clamp(session.coreHp / Math.max(1, session.coreMaxHp), 0, 1);
    const barX = 28;
    const barY = 36;
    const barW = 225;
    const barH = 22;

    ctx.font = "800 12px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CORE INTEGRITY', barX, 20);

    ctx.fillStyle = 'rgba(14, 24, 46, 0.95)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = hpRatio > 0.35 ? PALETTE.emerald : PALETTE.crimson;
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(barX, barY, barW, barH);

    ctx.font = "900 14px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.white;
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(session.coreHp)} / ${session.coreMaxHp}`, barX + barW * 0.5, barY + barH * 0.5 + 1);

    this.drawHudStatPill(ctx, 272, 16, 176, 50, 'ENERGY (WATTS)', `${Math.floor(session.energy)} ⚡`, PALETTE.cyan);
    this.drawHudStatPill(
      ctx,
      462,
      16,
      176,
      50,
      'DATA BITS',
      `${formatCompactNumber(session.bitsCollected)} ◆`,
      PALETTE.emerald
    );
    this.drawHudStatPill(ctx, 652, 16, 134, 50, 'LIVE DPS', `${Math.round(session.currentDps)}/s`, PALETTE.amber);

    // Center Timer / Boss Phase Clock
    const cx = 965;
    const activeBoss = session.getActiveBoss();
    const progress = clamp(session.elapsed / RUN_DURATION_SECONDS, 0, 1);

    ctx.font = "900 31px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = activeBoss
      ? PALETTE.crimson
      : session.timeRemaining <= 15
        ? PALETTE.amber
        : PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(activeBoss ? 'BOSS FIGHT' : formatTimeMMSS(session.timeRemaining), cx, 30);

    ctx.font = "800 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = activeBoss ? PALETTE.crimson : PALETTE.cyan;
    ctx.fillText(session.waveDirector.phaseLabel, cx, 56);

    const pw = 240;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.fillRect(cx - pw * 0.5, 68, pw, 5);
    ctx.fillStyle = activeBoss ? PALETTE.crimson : PALETTE.cyan;
    ctx.fillRect(cx - pw * 0.5, 68, pw * progress, 5);

    // Milestone tick notches at 0:45 (25%) and 1:30 (50%)
    ctx.fillStyle = PALETTE.lime;
    ctx.fillRect(cx - pw * 0.5 + pw * 0.25 - 1, 66, 2, 9);
    ctx.fillStyle = PALETTE.amber;
    ctx.fillRect(cx - pw * 0.5 + pw * 0.5 - 1, 66, 2, 9);

    // 2X Speed indicator pill right next to clock
    if (timeScale === 2) {
      ctx.fillStyle = 'rgba(255, 184, 0, 0.2)';
      ctx.fillRect(cx + 132, 20, 82, 28);
      ctx.strokeStyle = PALETTE.amber;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(cx + 132, 20, 82, 28);
      ctx.font = "900 14px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.amber;
      ctx.fillText('» 2X', cx + 173, 35);
    }

    ctx.restore();
  }

  private drawBossPhaseBar(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const boss = session.getActiveBoss();
    if (!boss) return;

    const w = 660;
    const h = 24;
    const x = VIRTUAL_WIDTH * 0.5 - w * 0.5;
    const y = 94;

    ctx.save();
    ctx.fillStyle = 'rgba(18, 5, 14, 0.92)';
    ctx.fillRect(x - 10, y - 24, w + 20, h + 38);
    ctx.strokeStyle = PALETTE.crimson;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(x - 10, y - 24, w + 20, h + 38);

    const phaseName =
      boss.bossPhase === 1
        ? 'PHASE I: FIREWALL SHELL'
        : boss.bossPhase === 2
          ? 'PHASE II: SWARM CORE'
          : 'PHASE III: OVERCLOCK MELTDOWN';

    ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.crimson;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`OMEGA DAEMON // ${phaseName}`, x, y - 10);

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.white;
    ctx.fillText(
      `${Math.max(0, Math.ceil(boss.hp))} / ${boss.maxHp} HP${boss.armor > 0 ? ` (+${Math.ceil(boss.armor)} SHD)` : ''}`,
      x + w,
      y - 10
    );

    // HP Bar
    const hpRatio = clamp(boss.hp / boss.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = boss.bossPhase === 3 ? '#ff1744' : boss.bossPhase === 2 ? PALETTE.magenta : PALETTE.crimson;
    ctx.fillRect(x, y, w * hpRatio, h);

    // Armor Overlay Bar
    if (boss.armor > 0 && boss.maxArmor > 0) {
      const shRatio = clamp(boss.armor / boss.maxArmor, 0, 1);
      ctx.fillStyle = '#38f8ff';
      ctx.fillRect(x, y + h - 5, w * shRatio, 5);
    }

    // Phase Threshold Notches (33% & 66%)
    ctx.fillStyle = PALETTE.white;
    ctx.fillRect(x + w * 0.33 - 1, y - 2, 2, h + 4);
    ctx.fillRect(x + w * 0.66 - 1, y - 2, 2, h + 4);

    ctx.restore();
  }

  private drawHudStatPill(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    value: string,
    accent: string
  ): void {
    ctx.fillStyle = 'rgba(9, 18, 36, 0.9)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = `${accent}55`;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x, y, w, h);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = "700 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(label, x + 12, y + 15);

    ctx.font = "900 19px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = accent;
    ctx.fillText(value, x + 12, y + 36);
  }

  private drawBossAndStatusBanners(ctx: CanvasRenderingContext2D, session: RunSession): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const bannerY = session.getActiveBoss() ? 166 : 118;

    if (session.bossBannerTimer > 0) {
      const alpha = Math.min(1, session.bossBannerTimer);
      const pulse = 0.72 + 0.28 * Math.sin(this.bgTime * 14);
      const toneColor =
        session.bossBannerTone === 'swarm'
          ? PALETTE.lime
          : session.bossBannerTone === 'elite'
            ? PALETTE.amber
            : PALETTE.crimson;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(14, 10, 22, 0.94)';
      ctx.fillRect(VIRTUAL_WIDTH * 0.5 - 390, bannerY - 22, 780, 44);
      ctx.strokeStyle = toneColor;
      ctx.globalAlpha = alpha * pulse;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(VIRTUAL_WIDTH * 0.5 - 390, bannerY - 22, 780, 44);

      ctx.globalAlpha = alpha;
      ctx.font = "900 20px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = toneColor;
      ctx.fillText(session.bossBannerText, VIRTUAL_WIDTH * 0.5, bannerY);
    } else if (session.statusHintTimer > 0) {
      const alpha = Math.min(1, session.statusHintTimer);
      ctx.globalAlpha = alpha;
      ctx.font = "800 13px 'JetBrains Mono', Consolas, monospace";
      const tw = ctx.measureText(session.statusHintText).width + 36;
      ctx.fillStyle = 'rgba(7, 15, 32, 0.9)';
      ctx.fillRect(VIRTUAL_WIDTH * 0.5 - tw * 0.5, bannerY - 16, tw, 30);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(VIRTUAL_WIDTH * 0.5 - tw * 0.5, bannerY - 16, tw, 30);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText(session.statusHintText, VIRTUAL_WIDTH * 0.5, bannerY - 1);
    }
    ctx.restore();
  }

  private drawBottomDock(ctx: CanvasRenderingContext2D, session: RunSession): void {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 10, 22, 0.95)';
    ctx.fillRect(0, DOCK_TOP_Y, VIRTUAL_WIDTH, DOCK_HEIGHT);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, DOCK_TOP_Y);
    ctx.lineTo(VIRTUAL_WIDTH, DOCK_TOP_Y);
    ctx.stroke();

    for (let i = 0; i < session.dockCards.length; i++) {
      const card = session.dockCards[i];
      const bp = NODE_BLUEPRINTS[card.kind];
      const affordable = session.energy >= bp.cost;
      const isArmed = session.draggingNode?.kind === card.kind;
      const isHovered = session.hoverDockKind === card.kind;

      ctx.fillStyle = isArmed
        ? `${bp.color}26`
        : isHovered && affordable
          ? 'rgba(14, 28, 54, 0.96)'
          : 'rgba(8, 16, 33, 0.92)';
      ctx.fillRect(card.x, card.y, card.w, card.h);

      ctx.strokeStyle = isArmed
        ? bp.color
        : affordable
          ? isHovered
            ? bp.color
            : `${bp.color}77`
          : 'rgba(100, 120, 148, 0.25)';
      ctx.lineWidth = isArmed || isHovered ? 2.2 : 1.4;
      ctx.strokeRect(card.x, card.y, card.w, card.h);

      ctx.fillStyle = 'rgba(0, 240, 255, 0.14)';
      ctx.fillRect(card.x + 10, card.y + 10, 24, 22);
      ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.cyan;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bp.hotkey, card.x + 22, card.y + 21);

      this.drawDockMiniIcon(
        ctx,
        card.x + 56,
        card.y + 62,
        card.kind,
        affordable ? bp.color : PALETTE.unpowered
      );

      ctx.textAlign = 'left';
      ctx.font = "900 17px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = affordable ? PALETTE.white : PALETTE.textMuted;
      ctx.fillText(bp.name, card.x + 92, card.y + 34);

      ctx.font = "900 16px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = affordable ? bp.color : PALETTE.crimson;
      ctx.fillText(`${bp.cost} ⚡`, card.x + 92, card.y + 62);

      ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(bp.tagline, card.x + 92, card.y + 88);
    }

    const panelX = 1120;
    const panelY = DOCK_TOP_Y + 14;
    const panelW = 768;
    const panelH = 118;

    ctx.fillStyle = 'rgba(8, 16, 33, 0.9)';
    ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(panelX, panelY, panelW, panelH);

    const selected = session.selectedNodeId ? session.grid.nodes.get(session.selectedNodeId) : null;
    if (selected && selected.kind !== 'core') {
      const bp = NODE_BLUEPRINTS[selected.kind];
      const usedPorts = session.grid.getUsedOutgoingPorts(selected.id);
      const maxPorts = session.grid.getMaxOutgoingPorts(selected, session.bonuses);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = "900 18px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = bp.color;
      ctx.fillText(
        `${bp.name} MK.${selected.tier === 1 ? 'I' : selected.tier === 2 ? 'II' : 'III'}`,
        panelX + 18,
        panelY + 26
      );

      ctx.font = "800 13px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = selected.powered ? PALETTE.emerald : PALETTE.amber;
      ctx.fillText(
        selected.powered ? '● POWERED' : '○ UNPOWERED — DRAG WIRE FROM CORE',
        panelX + 225,
        panelY + 26
      );

      ctx.font = "700 12px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.textMuted;
      const extraStat =
        selected.kind === 'miner'
          ? `GENERATED: ${Math.floor(selected.totalGenerated)}⚡`
          : `DMG DEALT: ${formatCompactNumber(selected.totalDamage)}`;
      ctx.fillText(
        `PORTS: ${usedPorts}/${maxPorts}   |   AMP STACKS: ${selected.ampStacks.toFixed(1)}   |   ${extraStat}`,
        panelX + 18,
        panelY + 49
      );

      for (let i = 0; i < session.inspectorButtons.length; i++) {
        const btn = session.inspectorButtons[i];
        const hov =
          session.pointerX >= btn.x &&
          session.pointerX <= btn.x + btn.w &&
          session.pointerY >= btn.y &&
          session.pointerY <= btn.y + btn.h;

        ctx.fillStyle = !btn.enabled
          ? 'rgba(30, 40, 58, 0.55)'
          : hov
            ? `${btn.color}36`
            : `${btn.color}1c`;
        ctx.fillRect(btn.x, btn.y, btn.w, btn.h);

        ctx.strokeStyle = !btn.enabled ? 'rgba(110, 125, 145, 0.3)' : btn.color;
        ctx.lineWidth = hov && btn.enabled ? 2 : 1.4;
        ctx.strokeRect(btn.x, btn.y, btn.w, btn.h);

        ctx.font = "800 13px 'JetBrains Mono', Consolas, monospace";
        ctx.fillStyle = !btn.enabled ? PALETTE.textMuted : PALETTE.white;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(btn.label, btn.x + btn.w * 0.5, btn.y + btn.h * 0.5 + 1);
      }
    } else {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = "900 15px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.cyan;
      ctx.fillText('TACTICAL SHORTCUTS & CONTROLS', panelX + 20, panelY + 26);

      ctx.font = "600 13px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText('• KEYS 1-4: Quick-Build on hovered tile (or Drag Card)', panelX + 20, panelY + 54);
      ctx.fillText('• DRAG CORE / NODE → Connect glowing power wires', panelX + 20, panelY + 78);
      ctx.fillText('• SPACE: Cycle 2x Speed / Pause  •  P: Instant Pause', panelX + 20, panelY + 101);

      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText('• HOVER ANY NODE: Live DPS', panelX + 492, panelY + 54);
      ctx.fillText('• CLICK NODE: Overclock [E]', panelX + 492, panelY + 78);
      ctx.fillText('• RIGHT-CLICK: Salvage/Cut', panelX + 492, panelY + 101);
    }

    ctx.restore();
  }

  /**
   * Smoothly interpolated glassmorphic hover tooltip displaying exact DPS & stat math.
   */
  private drawSmoothHoverTooltip(
    ctx: CanvasRenderingContext2D,
    session: RunSession,
    dt: number
  ): void {
    const targetData = session.getHoveredTooltip();
    const fadeSpeed = 9.5;

    if (targetData) {
      this.cachedTooltip = targetData;
      this.tooltipAlpha = Math.min(1, this.tooltipAlpha + dt * fadeSpeed);
    } else {
      this.tooltipAlpha = Math.max(0, this.tooltipAlpha - dt * fadeSpeed * 1.2);
      if (this.tooltipAlpha <= 0.01) {
        this.cachedTooltip = null;
        return;
      }
    }

    const data = this.cachedTooltip;
    if (!data) return;

    const cardW = 356;
    const hasFormula = Boolean(data.formula);
    const hasBadges = Boolean(data.badges && data.badges.length > 0);
    const cardH = 66 + data.lines.length * 24 + (hasFormula ? 24 : 0) + (hasBadges ? 30 : 0);

    let desiredX = data.anchorX + 58;
    let desiredY = data.anchorY - cardH * 0.5;

    // Dock tooltips pop centered directly above the card
    if (data.anchorY >= DOCK_TOP_Y - 24) {
      desiredX = data.anchorX - cardW * 0.5;
      desiredY = data.anchorY - cardH - 8;
    } else if (desiredX + cardW > VIRTUAL_WIDTH - 24) {
      desiredX = data.anchorX - cardW - 58;
    }

    desiredX = clamp(desiredX, 18, VIRTUAL_WIDTH - cardW - 18);
    desiredY = clamp(desiredY, HUD_TOP_HEIGHT + 12, DOCK_TOP_Y - cardH - 10);

    if (this.tooltipAlpha < 0.2) {
      this.tooltipDrawX = desiredX;
      this.tooltipDrawY = desiredY + 10;
    } else {
      const follow = Math.min(1, dt * 18);
      this.tooltipDrawX = lerp(this.tooltipDrawX, desiredX, follow);
      this.tooltipDrawY = lerp(this.tooltipDrawY, desiredY, follow);
    }

    const tx = this.tooltipDrawX;
    const ty = this.tooltipDrawY + (1 - this.tooltipAlpha) * 8;

    ctx.save();
    ctx.globalAlpha = this.tooltipAlpha;

    // Backdrop with subtle glow border
    ctx.shadowColor = data.accentColor;
    ctx.shadowBlur = 16;
    ctx.fillStyle = 'rgba(5, 12, 26, 0.96)';
    ctx.fillRect(tx, ty, cardW, cardH);
    ctx.shadowBlur = 0;

    ctx.strokeStyle = data.accentColor;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(tx, ty, cardW, cardH);

    // Header
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = "900 15px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = data.accentColor;
    ctx.fillText(data.title, tx + 14, ty + 22);

    ctx.font = "700 10px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.textMuted;
    ctx.fillText(data.subtitle, tx + 14, ty + 40);

    // Divider
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tx + 12, ty + 52);
    ctx.lineTo(tx + cardW - 12, ty + 52);
    ctx.stroke();

    // Exact Stat Rows
    let rowY = ty + 68;
    for (let i = 0; i < data.lines.length; i++) {
      const row = data.lines[i];
      ctx.textAlign = 'left';
      ctx.font = "700 11px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText(row.label, tx + 14, rowY);

      ctx.textAlign = 'right';
      ctx.font = "900 12px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = row.color ?? PALETTE.textMain;
      ctx.fillText(row.value, tx + cardW - 14, rowY);
      rowY += 24;
    }

    if (data.formula) {
      ctx.textAlign = 'left';
      ctx.font = "700 10px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = 'rgba(0, 240, 255, 0.75)';
      ctx.fillText(`MATH: ${data.formula}`, tx + 14, rowY + 2);
      rowY += 24;
    }

    if (data.badges && data.badges.length > 0) {
      let bx = tx + 14;
      ctx.font = "800 10px 'JetBrains Mono', Consolas, monospace";
      for (let i = 0; i < data.badges.length; i++) {
        const badge = data.badges[i];
        const bw = ctx.measureText(badge).width + 12;
        if (bx + bw > tx + cardW - 10) break;
        ctx.fillStyle = `${data.accentColor}28`;
        ctx.fillRect(bx, rowY - 7, bw, 18);
        ctx.strokeStyle = `${data.accentColor}88`;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx, rowY - 7, bw, 18);
        ctx.textAlign = 'left';
        ctx.fillStyle = PALETTE.white;
        ctx.fillText(badge, bx + 6, rowY + 2);
        bx += bw + 6;
      }
    }

    ctx.restore();
  }

  private drawDockMiniIcon(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    kind: NodeKind,
    color: string
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.fillStyle = `${color}28`;
    ctx.lineWidth = 2.2;

    if (kind === 'turret') {
      this.tracePolygon(ctx, 8, 20, Math.PI / 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(0, -4, 18, 3);
      ctx.fillRect(0, 1, 18, 3);
    } else if (kind === 'amplifier') {
      this.tracePolygon(ctx, 6, 20, 0);
      ctx.fill();
      ctx.stroke();
      this.tracePolygon(ctx, 6, 10, Math.PI / 6);
      ctx.stroke();
    } else if (kind === 'miner') {
      this.tracePolygon(ctx, 4, 21, 0);
      ctx.fill();
      ctx.stroke();
      this.tracePolygon(ctx, 4, 10, Math.PI / 4);
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      this.tracePolygon(ctx, 4, 21, Math.PI / 4);
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 12, Math.sin(a) * 12, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
    ctx.restore();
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
