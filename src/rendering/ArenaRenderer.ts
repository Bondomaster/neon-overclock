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
import { clamp, easeOutBack, formatCompactNumber, formatTimeMMSS } from '../core/MathUtils';
import type { CameraShake } from '../effects/CameraShake';
import type { FloatingTextPool } from '../effects/FloatingTextPool';
import type { ParticlePool } from '../effects/ParticlePool';
import type { RunSession } from '../gameplay/RunSession';
import type { Enemy, GridNode, NodeKind, PlaceableNodeKind } from '../types/game';

/**
 * 100% Procedural Canvas 2D Renderer for NEON OVERCLOCK's tactical arena,
 * vector neon entities, glowing power cables, and in-run HUD/dock.
 */
export class ArenaRenderer {
  private bgTime = 0;

  public renderTitleBackdrop(ctx: CanvasRenderingContext2D, dt: number): void {
    this.bgTime += dt;
    this.drawBackground(ctx, this.bgTime);
    this.drawTacticalGrid(ctx, null, null);

    // Animated ambient central CPU Core & dummy decorative circuit pulses for title screen
    const cx = VIRTUAL_WIDTH * 0.5;
    const cy = GRID_ORIGIN_Y + GRID_HEIGHT * 0.5;
    ctx.save();
    ctx.globalAlpha = 0.65;
    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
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
    tutorialWiredOnce: boolean
  ): void {
    this.bgTime += dt;

    // 1. Background (unshaken)
    this.drawBackground(ctx, this.bgTime);

    // 2. World Layer (with trauma camera shake)
    ctx.save();
    ctx.translate(camera.offsetX, camera.offsetY);

    this.drawTacticalGrid(ctx, session, session.draggingNode?.hoverCell ?? session.hoverCell);
    this.drawSelectedOrHoveredRanges(ctx, session);
    this.drawAmplifierLinks(ctx, session);
    this.drawPowerWires(ctx, session);
    this.drawTutorialWireGuide(ctx, session, tutorialWiredOnce);
    this.drawShockwaves(ctx, session);
    this.drawNodes(ctx, session);
    this.drawDataBits(ctx, session);
    this.drawEnemies(ctx, session);
    this.drawProjectiles(ctx, session);
    this.drawLightningArcs(ctx, session);

    particles.render(ctx);
    floatingText.render(ctx);

    this.drawWireDragPreview(ctx, session);
    this.drawNodeDragGhost(ctx, session);
    this.drawCursorMagnetRing(ctx, session);

    ctx.restore();

    // 3. Screen-Space Overlays (Core Damage Vignette, Boss Banner, HUD, Bottom Dock)
    this.drawScreenFlashes(ctx, camera);
    this.drawTopHud(ctx, session);
    this.drawBossAndStatusBanners(ctx, session);
    this.drawBottomDock(ctx, session);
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

    // Subtle ambient outer circuit lines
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

    // Drifting ambient scanline pulse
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

    // Tactical grid substrate
    ctx.fillStyle = 'rgba(6, 15, 31, 0.72)';
    ctx.fillRect(GRID_ORIGIN_X, GRID_ORIGIN_Y, GRID_WIDTH, GRID_HEIGHT);

    // Subtle cell lines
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

    // Intersection micro-crosshairs
    ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
    for (let c = 1; c < GRID_COLS; c++) {
      for (let r = 1; r < GRID_ROWS; r++) {
        const ix = GRID_ORIGIN_X + c * CELL_SIZE;
        const iy = GRID_ORIGIN_Y + r * CELL_SIZE;
        ctx.fillRect(ix - 2, iy - 0.5, 4, 1);
        ctx.fillRect(ix - 0.5, iy - 2, 1, 4);
      }
    }

    // Outer neon frame with corner accents
    ctx.strokeStyle = PALETTE.gridBorder;
    ctx.lineWidth = 2;
    ctx.strokeRect(GRID_ORIGIN_X, GRID_ORIGIN_Y, GRID_WIDTH, GRID_HEIGHT);

    // Highlight hovered cell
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

    // Wire reach ring when dragging a wire or clicking Core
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

    // Combat / Aura radius ring
    let range = 0;
    let color: string = PALETTE.cyan;
    if (node.kind === 'core') {
      range = CORE_BASE_STATS.range;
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
          : from.kind === 'splitter'
            ? PALETTE.magenta
            : PALETTE.cyan;

      // Soft outer glow pass
      if (w.active || isHovered) {
        ctx.save();
        ctx.strokeStyle = wireColor;
        ctx.globalAlpha = isHovered ? 0.55 : 0.28;
        ctx.lineWidth = isHovered ? 10 : 8;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();
      }

      // Crisp inner conductor line
      ctx.strokeStyle = wireColor;
      ctx.lineWidth = isHovered ? 3.5 : w.active ? 2.6 : 2;
      if (!w.active) ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      // Traveling data pulses along active wires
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
      } else {
        this.drawPlacedNodeGraphics(ctx, node);
      }

      // Draw port indicator pips along bottom edge of node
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

      // Unpowered warning halo & label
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

    // Soft radial aura
    const aura = ctx.createRadialGradient(0, 0, 10, 0, 0, 62 * glowScale);
    aura.addColorStop(0, 'rgba(0, 240, 255, 0.42)');
    aura.addColorStop(0.55, 'rgba(0, 240, 255, 0.12)');
    aura.addColorStop(1, 'rgba(0, 240, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 62 * glowScale, 0, Math.PI * 2);
    ctx.fill();

    // Outer CPU pins
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.52)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 32, Math.sin(a) * 32);
      ctx.lineTo(Math.cos(a) * 40, Math.sin(a) * 40);
      ctx.stroke();
    }

    // Octagon CPU housing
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

    // HP arc ring inside Core
    ctx.beginPath();
    ctx.arc(0, 0, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(hpRatio, 0, 1));
    ctx.strokeStyle = hpRatio > 0.35 ? PALETTE.emerald : PALETTE.crimson;
    ctx.lineWidth = 4;
    ctx.stroke();

    // Rotating internal clock die
    ctx.save();
    ctx.rotate(this.bgTime * 0.9);
    this.tracePolygon(ctx, 4, 14, Math.PI / 4);
    ctx.fillStyle = 'rgba(0, 240, 255, 0.25)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.white;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // Core defense pulse turret indicator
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

  private drawPlacedNodeGraphics(ctx: CanvasRenderingContext2D, node: GridNode): void {
    const bp = NODE_BLUEPRINTS[node.kind as PlaceableNodeKind];
    const color = node.powered ? bp.color : PALETTE.unpowered;

    // Powered ambient bloom
    if (node.powered) {
      const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 42);
      grad.addColorStop(0, `${color}44`);
      grad.addColorStop(1, `${color}00`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, 42, 0, Math.PI * 2);
      ctx.fill();
    }

    // Amplifier golden boost halo on buffed nodes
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

      // Rotating twin-rail cannon with recoil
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
      this.tracePolygon(ctx, 6, 26, 0);
      ctx.fillStyle = '#1b1407';
      ctx.fill();
      ctx.strokeStyle = color;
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

      // Spinning inner extraction prism
      ctx.save();
      ctx.rotate(node.powered ? this.bgTime * 2.2 : 0);
      this.tracePolygon(ctx, 4, 13, Math.PI / 4);
      ctx.fillStyle = node.powered ? color : '#5c6e85';
      ctx.fill();
      ctx.restore();
    } else if (node.kind === 'splitter') {
      this.tracePolygon(ctx, 4, 28, Math.PI / 4);
      ctx.fillStyle = '#1d0a24';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // 4 bus corner sockets
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 16, Math.sin(a) * 16, 3.6, 0, Math.PI * 2);
        ctx.fillStyle = node.powered ? PALETTE.white : color;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(0, 0, 7 + node.recoil * 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();

    // Tier chevrons (Mk.II / Mk.III) at top of node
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

      if (e.isBoss) {
        ctx.shadowColor = drawColor;
        ctx.shadowBlur = 22;
      }

      if (e.kind === 'glitch') {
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
        // Multi-segment trailing body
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
      } else if (e.kind === 'daemon') {
        // Boss Malware Daemon
        ctx.save();
        ctx.rotate(this.bgTime * 0.7);
        this.tracePolygon(ctx, 8, e.radius, 0);
        ctx.fillStyle = isFlash ? PALETTE.white : '#290512';
        ctx.fill();
        ctx.strokeStyle = drawColor;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();

        ctx.save();
        ctx.rotate(-this.bgTime * 1.5);
        this.tracePolygon(ctx, 4, e.radius * 0.64, Math.PI / 4);
        ctx.strokeStyle = isFlash ? PALETTE.white : PALETTE.magenta;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();

        // Orbiting defense diamonds
        for (let k = 0; k < 4; k++) {
          const oa = this.bgTime * 2.4 + (k * Math.PI) / 2;
          const ox = Math.cos(oa) * (e.radius + 14);
          const oy = Math.sin(oa) * (e.radius + 14);
          ctx.fillStyle = isFlash ? PALETTE.white : PALETTE.amber;
          ctx.beginPath();
          ctx.arc(ox, oy, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // EMP Slow halo
      if (e.slowTimer > 0 && !isFlash) {
        ctx.beginPath();
        ctx.arc(0, 0, e.radius + 5, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(232, 121, 249, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.restore();

      // Health bar for damaged enemies or bosses
      if (e.isBoss || e.hp < e.maxHp) {
        this.drawEnemyHpBar(ctx, e);
      }
    }
  }

  private drawEnemyHpBar(ctx: CanvasRenderingContext2D, e: Enemy): void {
    const barW = e.isBoss ? 104 : Math.max(30, e.radius * 2.1);
    const barH = e.isBoss ? 8 : 4;
    const bx = e.x - barW * 0.5;
    const by = e.y - e.radius - (e.isBoss ? 22 : 12);
    const ratio = clamp(e.hp / e.maxHp, 0, 1);

    ctx.fillStyle = 'rgba(4, 7, 17, 0.85)';
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
    ctx.fillStyle = e.isBoss ? PALETTE.crimson : ratio > 0.4 ? PALETTE.amber : PALETTE.crimson;
    ctx.fillRect(bx, by, barW * ratio, barH);
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D, session: RunSession): void {
    const list = session.projectiles;
    if (list.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const tailX = p.x - p.vx * 0.024;
      const tailY = p.y - p.vy * 0.024;

      // Outer neon streak
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.isCrit ? 9 : 6;
      ctx.globalAlpha = 0.52;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();

      // White hot core
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = p.isCrit ? 3.5 : 2.3;
      ctx.globalAlpha = 0.96;
      ctx.beginPath();
      ctx.moveTo(tailX, tailY);
      ctx.lineTo(p.x, p.y);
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

      // Soft bloom
      ctx.fillStyle = `${b.color}44`;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Faceted neon diamond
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

    // Target snap ring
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

    // Show preview range circle when snapped to a valid cell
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

    ctx.save();
    ctx.beginPath();
    ctx.arc(session.pointerX, session.pointerY, session.bonuses.magnetRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0, 255, 157, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([8, 10]);
    ctx.lineDashOffset = -this.bgTime * 22;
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

  private drawTopHud(ctx: CanvasRenderingContext2D, session: RunSession): void {
    ctx.save();
    // Top bar backing
    ctx.fillStyle = 'rgba(5, 10, 22, 0.92)';
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, HUD_TOP_HEIGHT);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, HUD_TOP_HEIGHT);
    ctx.lineTo(VIRTUAL_WIDTH, HUD_TOP_HEIGHT);
    ctx.stroke();

    // Left HUD: Core Integrity Bar
    const hpRatio = clamp(session.coreHp / Math.max(1, session.coreMaxHp), 0, 1);
    const barX = 32;
    const barY = 36;
    const barW = 240;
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

    // Energy (Watts) pill
    this.drawHudStatPill(
      ctx,
      300,
      16,
      195,
      50,
      'ENERGY (WATTS)',
      `${Math.floor(session.energy)} ⚡`,
      PALETTE.cyan
    );

    // Data Bits pill
    this.drawHudStatPill(
      ctx,
      512,
      16,
      195,
      50,
      'DATA BITS',
      `${formatCompactNumber(session.bitsCollected)} ◆`,
      PALETTE.emerald
    );

    // Powered Nodes pill
    this.drawHudStatPill(
      ctx,
      724,
      16,
      142,
      50,
      'ONLINE NODES',
      `${session.poweredNodeCount}`,
      PALETTE.magenta
    );

    // Center Countdown Timer + Phase Bar
    const cx = VIRTUAL_WIDTH * 0.5 + 65;
    const progress = clamp(session.elapsed / RUN_DURATION_SECONDS, 0, 1);

    ctx.font = "900 32px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = session.timeRemaining <= 20 ? PALETTE.emerald : PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatTimeMMSS(session.timeRemaining), cx, 31);

    ctx.font = "800 11px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillText(session.waveDirector.phaseLabel, cx, 57);

    // Progress bar under timer
    const pw = 230;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.14)';
    ctx.fillRect(cx - pw * 0.5, 69, pw, 5);
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(cx - pw * 0.5, 69, pw * progress, 5);

    // Purged counter to right of timer (leaves room for top-right DOM utility buttons)
    this.drawHudStatPill(
      ctx,
      1182,
      16,
      166,
      50,
      'PURGED',
      `${session.enemiesPurged}`,
      PALETTE.amber
    );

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

    ctx.font = "900 20px 'JetBrains Mono', Consolas, monospace";
    ctx.fillStyle = accent;
    ctx.fillText(value, x + 12, y + 36);
  }

  private drawBossAndStatusBanners(ctx: CanvasRenderingContext2D, session: RunSession): void {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (session.bossBannerTimer > 0) {
      const alpha = Math.min(1, session.bossBannerTimer);
      const pulse = 0.72 + 0.28 * Math.sin(this.bgTime * 14);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(42, 6, 18, 0.92)';
      ctx.fillRect(VIRTUAL_WIDTH * 0.5 - 380, 102, 760, 48);
      ctx.strokeStyle = `rgba(255, 51, 102, ${pulse})`;
      ctx.lineWidth = 2.4;
      ctx.strokeRect(VIRTUAL_WIDTH * 0.5 - 380, 102, 760, 48);

      ctx.font = "900 21px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.crimson;
      ctx.fillText(session.bossBannerText, VIRTUAL_WIDTH * 0.5, 126);
    } else if (session.statusHintTimer > 0) {
      const alpha = Math.min(1, session.statusHintTimer);
      ctx.globalAlpha = alpha;
      ctx.font = "800 14px 'JetBrains Mono', Consolas, monospace";
      const tw = ctx.measureText(session.statusHintText).width + 36;
      ctx.fillStyle = 'rgba(7, 15, 32, 0.9)';
      ctx.fillRect(VIRTUAL_WIDTH * 0.5 - tw * 0.5, 104, tw, 32);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(VIRTUAL_WIDTH * 0.5 - tw * 0.5, 104, tw, 32);
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText(session.statusHintText, VIRTUAL_WIDTH * 0.5, 120);
    }
    ctx.restore();
  }

  private drawBottomDock(ctx: CanvasRenderingContext2D, session: RunSession): void {
    ctx.save();
    // Dock container
    ctx.fillStyle = 'rgba(5, 10, 22, 0.95)';
    ctx.fillRect(0, DOCK_TOP_Y, VIRTUAL_WIDTH, DOCK_HEIGHT);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, DOCK_TOP_Y);
    ctx.lineTo(VIRTUAL_WIDTH, DOCK_TOP_Y);
    ctx.stroke();

    // 4 Node Cards
    for (let i = 0; i < session.dockCards.length; i++) {
      const card = session.dockCards[i];
      const bp = NODE_BLUEPRINTS[card.kind];
      const affordable = session.energy >= bp.cost;
      const isArmed = session.draggingNode?.kind === card.kind;
      const isHovered =
        session.pointerX >= card.x &&
        session.pointerX <= card.x + card.w &&
        session.pointerY >= card.y &&
        session.pointerY <= card.y + card.h;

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

      // Hotkey pill
      ctx.fillStyle = 'rgba(0, 240, 255, 0.14)';
      ctx.fillRect(card.x + 10, card.y + 10, 24, 22);
      ctx.font = "900 13px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.cyan;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bp.hotkey, card.x + 22, card.y + 21);

      // Mini procedural node icon
      this.drawDockMiniIcon(ctx, card.x + 56, card.y + 62, card.kind, affordable ? bp.color : PALETTE.unpowered);

      // Title, cost, tagline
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

    // Right side of Dock: Selected Node Inspector OR Controls Guide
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

      // Action Buttons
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
      ctx.fillText('TACTICAL CIRCUIT CONTROLS', panelX + 20, panelY + 28);

      ctx.font = "600 13px 'JetBrains Mono', Consolas, monospace";
      ctx.fillStyle = PALETTE.textMain;
      ctx.fillText('• DRAG NODE (or Keys 1-4) → Drop onto Grid Cell', panelX + 20, panelY + 56);
      ctx.fillText('• DRAG FROM CORE / POWERED NODE → Wire to power up', panelX + 20, panelY + 80);
      ctx.fillText('• HOVER CURSOR over Data Bits to magnet-collect', panelX + 20, panelY + 102);

      ctx.fillStyle = PALETTE.textMuted;
      ctx.fillText('• CLICK NODE: Overclock (E)', panelX + 465, panelY + 56);
      ctx.fillText('• RIGHT-CLICK NODE: Salvage 75%', panelX + 465, panelY + 80);
      ctx.fillText('• RIGHT-CLICK WIRE: Cut cable', panelX + 465, panelY + 102);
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
