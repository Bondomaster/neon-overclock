import {
  CORE_BASE_STATS,
  DOCK_TOP_Y,
  NODE_BLUEPRINTS,
  NODE_ORDER,
  OVERCLOCK_BASE_COSTS,
  PALETTE,
  RUN_DURATION_SECONDS,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH
} from '../config/constants';
import { computeMetaBonuses } from '../config/upgrades';
import { clamp, dist, distSq, pointToSegmentDist, randRange } from '../core/MathUtils';
import type { SoundManager } from '../audio/SoundManager';
import type { AchievementManager } from '../core/AchievementManager';
import type { SaveManager } from '../core/SaveManager';
import type { CameraShake } from '../effects/CameraShake';
import type { FloatingTextPool } from '../effects/FloatingTextPool';
import type { ParticlePool } from '../effects/ParticlePool';
import type {
  BossBolt,
  ComputedMetaBonuses,
  DamageBreakdown,
  DamageSourceKey,
  DataBit,
  Enemy,
  GridCoord,
  GridNode,
  HarvesterDrone,
  HomingMissile,
  HoverTooltipData,
  HyperbeamEffect,
  IonField,
  LightningArc,
  PlaceableNodeKind,
  Projectile,
  RunSummary,
  ShockwaveRing
} from '../types/game';
import { GridSystem, type WireValidationResult } from './GridSystem';
import { WaveDirector } from './WaveDirector';

export interface DockCardRect {
  kind: PlaceableNodeKind;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface InspectorButtonRect {
  action: 'overclock' | 'cutWires' | 'salvage';
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  enabled: boolean;
  color: string;
}

export interface WireDragState {
  sourceNodeId: string;
  currentX: number;
  currentY: number;
  hoverTargetId: string | null;
  validation: WireValidationResult | null;
}

export interface NodeDragState {
  kind: PlaceableNodeKind;
  x: number;
  y: number;
  hoverCell: GridCoord | null;
  canPlace: boolean;
  fromDockDrag: boolean;
}

/**
 * Complete delta-time simulation for a 3-minute NEON OVERCLOCK run,
 * including all 12 visual Synergy Upgrades, 0:45/1:30/3:00 Wave/Boss events,
 * exact live DPS calculations, and quick-build shortcuts.
 */
export class RunSession {
  public readonly grid = new GridSystem();
  public readonly waveDirector = new WaveDirector();

  public bonuses: ComputedMetaBonuses;

  public timeRemaining = RUN_DURATION_SECONDS;
  public elapsed = 0;
  public coreHp = CORE_BASE_STATS.maxHp;
  public coreMaxHp = CORE_BASE_STATS.maxHp;
  public energy = CORE_BASE_STATS.startingEnergy;
  public bitsCollected = 0;
  public poweredNodeCount = 0;
  public peakPoweredNodes = 0;

  // Detailed Run Telemetry
  public enemiesPurged = 0;
  public miniBugsPurged = 0;
  public elitesPurged = 0;
  public bossesDefeated = 0;
  public bossPhaseReached = 0;
  public critsLanded = 0;
  public totalShotsHit = 0;
  public totalDamageDealt = 0;
  public highestHit = 0;
  public peakDps = 0;
  public currentDps = 0;
  public damageBreakdown: DamageBreakdown = {
    turrets: 0,
    chain: 0,
    synergies: 0,
    coreAndSplitters: 0
  };

  public passiveBitCarry = 0;

  // Active World Entities
  public enemies: Enemy[] = [];
  public projectiles: Projectile[] = [];
  public missiles: HomingMissile[] = [];
  public ionFields: IonField[] = [];
  public drones: HarvesterDrone[] = [];
  public hyperbeams: HyperbeamEffect[] = [];
  public bossBolts: BossBolt[] = [];
  public lightningArcs: LightningArc[] = [];
  public dataBits: DataBit[] = [];
  public shockwaves: ShockwaveRing[] = [];
  public cursorSiphonTargets: { x: number; y: number }[] = [];

  // Synergy Timers & Orbital State
  public coreOrbitalAngle = 0;
  public coreShotCounter = 0;
  public autoEmpTimer = 0;
  private wireLaserTick = 0;
  private cursorVortexTick = 0;
  private orbitalHitCooldowns: Map<number, number> = new Map();

  // Rolling 1-second DPS ring buffer
  private dpsLog: { time: number; dmg: number }[] = [];

  // Pointer & UI Selection State
  public pointerX = VIRTUAL_WIDTH * 0.5;
  public pointerY = 520;
  public hoverCell: GridCoord | null = null;
  public hoverNodeId: string | null = null;
  public hoverWireId: string | null = null;
  public hoverDockKind: PlaceableNodeKind | null = null;
  public selectedNodeId: string | null = null;

  public draggingNode: NodeDragState | null = null;
  public draggingWire: WireDragState | null = null;
  public clickWireSourceId: string | null = null;

  public bossBannerText = '';
  public bossBannerTone: 'swarm' | 'elite' | 'boss' = 'boss';
  public bossBannerTimer = 0;
  public statusHintText = '';
  public statusHintTimer = 0;
  public finished = false;

  public readonly dockCards: DockCardRect[] = [];
  public inspectorButtons: InspectorButtonRect[] = [];

  private nextProjectileId = 1;
  private nextMissileId = 1;
  private nextBitId = 1;
  private pointerDownNodeId: string | null = null;
  private pointerDownPos = { x: 0, y: 0 };

  private readonly sound: SoundManager;
  private readonly saveManager: SaveManager;
  private readonly achievements: AchievementManager;
  private readonly particles: ParticlePool;
  private readonly floatingText: FloatingTextPool;
  private readonly camera: CameraShake;
  private readonly onRunEnded: (summary: RunSummary) => void;

  constructor(
    sound: SoundManager,
    saveManager: SaveManager,
    achievements: AchievementManager,
    particles: ParticlePool,
    floatingText: FloatingTextPool,
    camera: CameraShake,
    onRunEnded: (summary: RunSummary) => void
  ) {
    this.sound = sound;
    this.saveManager = saveManager;
    this.achievements = achievements;
    this.particles = particles;
    this.floatingText = floatingText;
    this.camera = camera;
    this.onRunEnded = onRunEnded;

    this.bonuses = computeMetaBonuses(this.saveManager.getData().upgrades);
    this.buildDockLayout();
  }

  private buildDockLayout(): void {
    this.dockCards.length = 0;
    const cardW = 248;
    const cardH = 114;
    const gap = 18;
    const startX = 48;
    const y = DOCK_TOP_Y + 16;

    for (let i = 0; i < NODE_ORDER.length; i++) {
      this.dockCards.push({
        kind: NODE_ORDER[i],
        x: startX + i * (cardW + gap),
        y,
        w: cardW,
        h: cardH
      });
    }
  }

  public startNewRun(): void {
    this.bonuses = computeMetaBonuses(this.saveManager.getData().upgrades);
    this.grid.reset();
    this.waveDirector.reset();
    this.particles.clear();
    this.floatingText.clear();
    this.camera.reset();

    this.timeRemaining = RUN_DURATION_SECONDS;
    this.elapsed = 0;
    this.coreMaxHp = this.bonuses.coreMaxHp;
    this.coreHp = this.coreMaxHp;
    this.energy = CORE_BASE_STATS.startingEnergy + this.bonuses.startingEnergyBonus;
    this.bitsCollected = 0;
    this.poweredNodeCount = 0;
    this.peakPoweredNodes = 0;

    this.enemiesPurged = 0;
    this.miniBugsPurged = 0;
    this.elitesPurged = 0;
    this.bossesDefeated = 0;
    this.bossPhaseReached = 0;
    this.critsLanded = 0;
    this.totalShotsHit = 0;
    this.totalDamageDealt = 0;
    this.highestHit = 0;
    this.peakDps = 0;
    this.currentDps = 0;
    this.damageBreakdown = {
      turrets: 0,
      chain: 0,
      synergies: 0,
      coreAndSplitters: 0
    };
    this.dpsLog = [];
    this.passiveBitCarry = 0;

    this.enemies = [];
    this.projectiles = [];
    this.missiles = [];
    this.ionFields = [];
    this.drones = [];
    this.hyperbeams = [];
    this.bossBolts = [];
    this.lightningArcs = [];
    this.dataBits = [];
    this.shockwaves = [];
    this.cursorSiphonTargets = [];

    this.coreOrbitalAngle = 0;
    this.coreShotCounter = 0;
    this.autoEmpTimer = this.bonuses.novaAutoInterval > 0 ? this.bonuses.novaAutoInterval * 0.6 : 0;
    this.wireLaserTick = 0;
    this.cursorVortexTick = 0;
    this.orbitalHitCooldowns.clear();

    this.selectedNodeId = null;
    this.draggingNode = null;
    this.draggingWire = null;
    this.clickWireSourceId = null;
    this.hoverNodeId = null;
    this.hoverWireId = null;
    this.hoverDockKind = null;
    this.pointerDownNodeId = null;
    this.bossBannerText = '';
    this.bossBannerTimer = 0;
    this.statusHintText =
      'KEYS 1-4 QUICK-BUILD • DRAG WIRES FROM CORE • SPACE CYCLES 2X / PAUSE';
    this.statusHintTimer = 6.5;
    this.finished = false;
    this.rebuildInspectorButtons();
  }

  public getActiveBoss(): Enemy | null {
    for (let i = 0; i < this.enemies.length; i++) {
      if (this.enemies[i].isBoss && this.enemies[i].hp > 0) {
        return this.enemies[i];
      }
    }
    return null;
  }

  public getOverclockCost(node: GridNode): number {
    if (node.kind === 'core' || node.tier === 3) return 0;
    const base = OVERCLOCK_BASE_COSTS[node.tier];
    return Math.max(25, Math.round(base * (1 - this.bonuses.overclockDiscount)));
  }

  public getSalvageRefund(node: GridNode): number {
    if (node.kind === 'core') return 0;
    let totalInvested = NODE_BLUEPRINTS[node.kind].cost;
    if (node.tier >= 2) {
      totalInvested += Math.round(OVERCLOCK_BASE_COSTS[1] * (1 - this.bonuses.overclockDiscount));
    }
    if (node.tier >= 3) {
      totalInvested += Math.round(OVERCLOCK_BASE_COSTS[2] * (1 - this.bonuses.overclockDiscount));
    }
    return Math.round(totalInvested * 0.75);
  }

  public showStatusHint(text: string, duration = 2.0): void {
    this.statusHintText = text;
    this.statusHintTimer = duration;
  }

  // =========================================================================
  // EXACT LIVE DPS & HOVER TOOLTIP MATH
  // =========================================================================

  public computeTurretStats(tier: 1 | 2 | 3, ampStacks: number, splitterSynergy: number) {
    const ampPower = ampStacks * this.bonuses.ampBonusMult;
    const tierDmgMult = tier === 1 ? 1 : tier === 2 ? 1.58 : 2.35;
    const tierSpdMult = tier === 1 ? 1 : tier === 2 ? 1.24 : 1.52;
    const hitDamage = 19 * tierDmgMult * this.bonuses.damageMult * (1 + ampPower * 0.35);
    const shotsPerSec = (this.bonuses.fireRateMult * tierSpdMult * (1 + ampPower * 0.22)) / 0.62;
    const critChance = clamp(this.bonuses.critChance + ampPower * 0.07, 0, 0.85);
    const critFactor = 1 + critChance * (this.bonuses.critMultiplier - 1);
    const multishotChance =
      splitterSynergy > 0
        ? clamp(0.16 + this.bonuses.splitterMultishotChance + (splitterSynergy - 1) * 0.1, 0, 0.85)
        : 0;
    const multishotFactor = 1 + multishotChance * 0.72;
    const expectedDps = hitDamage * shotsPerSec * critFactor * multishotFactor;
    const range = NODE_BLUEPRINTS.turret.range + (tier - 1) * 42;

    return {
      hitDamage,
      shotsPerSec,
      critChance,
      multishotChance,
      expectedDps,
      range,
      ampBonusPct: Math.round(ampPower * 35)
    };
  }

  public getHoveredTooltip(): HoverTooltipData | null {
    if (this.draggingNode || this.draggingWire) return null;

    // 1. Hovering a Bottom Dock Card
    if (this.hoverDockKind) {
      const card = this.dockCards.find((c) => c.kind === this.hoverDockKind);
      if (card) {
        return this.buildDockCardTooltip(this.hoverDockKind, card.x + card.w * 0.5, card.y - 12);
      }
    }

    // 2. Hovering a Grid Node
    if (this.hoverNodeId) {
      const node = this.grid.nodes.get(this.hoverNodeId);
      if (node) {
        return this.buildNodeTooltip(node);
      }
    }

    return null;
  }

  private buildDockCardTooltip(
    kind: PlaceableNodeKind,
    anchorX: number,
    anchorY: number
  ): HoverTooltipData {
    const bp = NODE_BLUEPRINTS[kind];
    const maxPorts = bp.basePorts + this.bonuses.bonusNodePorts;
    const reach = Math.round(bp.baseWireReach * this.bonuses.wireReachMult);
    const lines: { label: string; value: string; color?: string }[] = [];
    const badges: string[] = [];
    let formula = '';

    if (kind === 'turret') {
      const st = this.computeTurretStats(1, 0, 0);
      lines.push({ label: 'PROJECTED DPS', value: `${st.expectedDps.toFixed(1)} /s`, color: PALETTE.emerald });
      lines.push({ label: 'HIT DAMAGE', value: `${st.hitDamage.toFixed(1)} (${(st.critChance * 100).toFixed(0)}% Crit)` });
      lines.push({ label: 'CADENCE / RNG', value: `${st.shotsPerSec.toFixed(2)}/s • ${st.range}px` });
      formula = `${st.hitDamage.toFixed(1)} × ${st.shotsPerSec.toFixed(2)}/s × ${(1 + st.critChance * (this.bonuses.critMultiplier - 1)).toFixed(2)} crit`;
      if (this.bonuses.ampOverchargeLevel > 0) badges.push('OVERCHARGE 2X');
      if (this.bonuses.critMissilesCount > 0) badges.push(`+${this.bonuses.critMissilesCount} SEEKER`);
      if (this.bonuses.chainJumps > 0) badges.push(`CHAIN ×${this.bonuses.chainJumps}`);
    } else if (kind === 'amplifier') {
      const dmgPct = Math.round(35 * this.bonuses.ampBonusMult);
      const spdPct = Math.round(22 * this.bonuses.ampBonusMult);
      lines.push({ label: 'NEIGHBOR BUFF', value: `+${dmgPct}% Dmg / +${spdPct}% Rate`, color: PALETTE.amber });
      lines.push({ label: 'AURA RADIUS', value: `${this.bonuses.ampRangeCells} Grid Cell${this.bonuses.ampRangeCells > 1 ? 's' : ''}` });
      lines.push({ label: 'PORTS / REACH', value: `${maxPorts} Port${maxPorts > 1 ? 's' : ''} • ${reach}px` });
      if (this.bonuses.ampOverchargeLevel > 0) {
        badges.push(`PASS-THRU: 2X + ${this.bonuses.ampOverchargeChain} CHAIN`);
      }
      if (this.bonuses.ampHarmonicLevel > 0) {
        badges.push(`HARMONIC ${this.bonuses.ampHarmonicInterval.toFixed(1)}s`);
      }
    } else if (kind === 'miner') {
      const watts = 5.6;
      const bitVal = Math.max(1, Math.round(2.5 * this.bonuses.bitValueMult));
      lines.push({ label: 'ENERGY OUTPUT', value: `+${watts.toFixed(1)} ⚡/s`, color: PALETTE.emerald });
      lines.push({ label: 'DATA BIT MINE', value: `+${bitVal} ◆ every 3.6s`, color: PALETTE.cyan });
      lines.push({ label: 'PORTS / REACH', value: `${maxPorts} Port${maxPorts > 1 ? 's' : ''} • ${reach}px` });
      if (this.bonuses.minerDroneCount > 0) {
        badges.push(`${this.bonuses.minerDroneCount} HARVESTER DRONE${this.bonuses.minerDroneCount > 1 ? 'S' : ''}`);
      }
    } else {
      const empDmg = 14 * this.bonuses.damageMult * this.bonuses.splitterPulseBonus;
      const empDps = (empDmg * 3) / 2.35;
      lines.push({ label: 'OUTGOING PORTS', value: `${maxPorts} Ports • ${reach}px Reach`, color: PALETTE.magenta });
      lines.push({ label: 'EMP ARC DPS', value: `${empDps.toFixed(1)} /s (38% Slow)` });
      lines.push({ label: 'TURRET SYNERGY', value: `+${Math.round((0.16 + this.bonuses.splitterMultishotChance) * 100)}% Multishot` });
      if (this.bonuses.splitterPrismBeams > 0) {
        badges.push(`PRISM ${this.bonuses.splitterPrismBeams}-WAY SPLIT`);
      }
    }

    return {
      title: `[${bp.hotkey}] ${bp.name} — ${bp.cost} ⚡`,
      subtitle: 'HOVER EMPTY TILE & PRESS KEY TO QUICK-BUILD',
      accentColor: bp.color,
      anchorX,
      anchorY,
      lines,
      formula,
      badges
    };
  }

  private buildNodeTooltip(node: GridNode): HoverTooltipData {
    const usedPorts = this.grid.getUsedOutgoingPorts(node.id);
    const maxPorts = this.grid.getMaxOutgoingPorts(node, this.bonuses);
    const lines: { label: string; value: string; color?: string }[] = [];
    const badges: string[] = [];
    let formula = '';

    if (node.kind === 'core') {
      const hitDmg = CORE_BASE_STATS.damage * this.bonuses.damageMult;
      const rate = this.bonuses.fireRateMult / CORE_BASE_STATS.fireInterval;
      const coreDps = hitDmg * rate;
      lines.push({ label: 'INTEGRITY', value: `${Math.ceil(this.coreHp)} / ${this.coreMaxHp} HP`, color: PALETTE.emerald });
      lines.push({ label: 'PULSE DPS', value: `${coreDps.toFixed(1)} /s (${hitDmg.toFixed(0)} × ${rate.toFixed(2)}/s)`, color: PALETTE.cyan });
      lines.push({ label: 'WIRE PORTS', value: `${usedPorts} / ${maxPorts} Connected` });
      if (this.bonuses.coreOrbitalCount > 0) {
        badges.push(`${this.bonuses.coreOrbitalCount} AEGIS BLADES`);
      }
      if (this.bonuses.coreHyperbeamLevel > 0) {
        badges.push(`HYPERBEAM ${this.coreShotCounter % 5}/5`);
      }
      if (this.bonuses.novaStunDuration > 0) {
        badges.push(`AUTO-EMP ${this.autoEmpTimer.toFixed(1)}s`);
      }
      return {
        title: 'CENTRAL CPU CORE',
        subtitle: 'DRAG WIRE OUTWARD TO POWER NODES',
        accentColor: PALETTE.cyan,
        anchorX: node.x,
        anchorY: node.y,
        lines,
        badges
      };
    }

    const bp = NODE_BLUEPRINTS[node.kind];
    const tierStr = node.tier === 1 ? 'MK.I' : node.tier === 2 ? 'MK.II' : 'MK.III';
    const ampPower = node.ampStacks * this.bonuses.ampBonusMult;

    if (node.kind === 'turret') {
      const st = this.computeTurretStats(node.tier, node.ampStacks, node.splitterSynergy);
      lines.push({
        label: 'LIVE DPS',
        value: node.powered ? `${st.expectedDps.toFixed(1)} /s` : '0.0 /s (OFFLINE)',
        color: node.powered ? PALETTE.emerald : PALETTE.crimson
      });
      lines.push({
        label: 'HIT × CADENCE',
        value: `${st.hitDamage.toFixed(1)} dmg × ${st.shotsPerSec.toFixed(2)}/s`
      });
      lines.push({
        label: 'CRIT / MULTI',
        value: `${(st.critChance * 100).toFixed(0)}% (${this.bonuses.critMultiplier.toFixed(1)}x) • ${(st.multishotChance * 100).toFixed(0)}% Fork`
      });
      lines.push({
        label: 'TOTAL DEALT',
        value: `${Math.round(node.totalDamage).toLocaleString()} dmg  |  Ports ${usedPorts}/${maxPorts}`
      });
      formula = `19 × ${node.tier === 1 ? '1.0' : node.tier === 2 ? '1.58' : '2.35'} tier × ${this.bonuses.damageMult.toFixed(2)} meta${st.ampBonusPct > 0 ? ` × +${st.ampBonusPct}% amp` : ''}`;
      if (node.ampStacks > 0) badges.push(`AMPED +${st.ampBonusPct}%`);
      if (this.bonuses.ampOverchargeLevel > 0) badges.push('OVERCHARGE READY');
      if (this.bonuses.critMissilesCount > 0) badges.push(`CRIT SEEKERS ×${this.bonuses.critMissilesCount}`);
      if (this.bonuses.chainJumps > 0) badges.push(`CHAIN ×${this.bonuses.chainJumps}`);
    } else if (node.kind === 'amplifier') {
      const weight = 1 + (node.tier - 1) * 0.5;
      const dmgPct = Math.round(35 * weight * this.bonuses.ampBonusMult);
      const spdPct = Math.round(22 * weight * this.bonuses.ampBonusMult);
      const critPct = Math.round(7 * weight * this.bonuses.ampBonusMult);
      lines.push({ label: 'AURA BONUS', value: `+${dmgPct}% Dmg • +${spdPct}% Rate • +${critPct}% Crit`, color: PALETTE.amber });
      lines.push({ label: 'AURA RADIUS', value: `${this.bonuses.ampRangeCells} Cell${this.bonuses.ampRangeCells > 1 ? 's' : ''}  |  Ports ${usedPorts}/${maxPorts}` });
      if (this.bonuses.ampOverchargeLevel > 0) {
        lines.push({
          label: 'OVERCHARGE',
          value: `Pass-thru: 2x Size, +${this.bonuses.ampOverchargeLevel * 45}% Dmg, ${this.bonuses.ampOverchargeChain} Chains`,
          color: '#38f8ff'
        });
      }
      if (this.bonuses.ampHarmonicLevel > 0) {
        badges.push(`HARMONIC PULSE ${Math.max(0, node.secondaryTimer).toFixed(1)}s`);
      }
    } else if (node.kind === 'miner') {
      const tierMult = node.tier === 1 ? 1 : node.tier === 2 ? 1.6 : 2.35;
      const energyPerSec = 5.6 * tierMult * (1 + ampPower * 0.42);
      const interval = Math.max(1.4, 3.6 / (tierMult * 0.85 + 0.15) / (1 + ampPower * 0.25));
      const bitVal = Math.max(1, Math.round((1.6 + node.tier * 0.9) * this.bonuses.bitValueMult));
      const bitsPerMin = (bitVal / interval) * 60;
      lines.push({
        label: 'WATTS RATE',
        value: node.powered ? `+${energyPerSec.toFixed(1)} ⚡/s` : 'OFFLINE',
        color: node.powered ? PALETTE.emerald : PALETTE.crimson
      });
      lines.push({ label: 'DATA BIT RATE', value: `+${bitsPerMin.toFixed(0)} ◆/min (${bitVal}◆ / ${interval.toFixed(1)}s)`, color: PALETTE.cyan });
      lines.push({ label: 'TOTAL MINED', value: `${Math.floor(node.totalGenerated)}⚡  |  Ports ${usedPorts}/${maxPorts}` });
      if (this.bonuses.minerDroneCount > 0) badges.push(`${this.bonuses.minerDroneCount} ACTIVE DRONES`);
    } else {
      const empDmg =
        14 *
        (1 + (node.tier - 1) * 0.55) *
        this.bonuses.damageMult *
        this.bonuses.splitterPulseBonus *
        (1 + ampPower * 0.3);
      const cd = 2.35 / (1 + (node.tier - 1) * 0.22 + ampPower * 0.25);
      const maxTargets = 2 + node.tier;
      lines.push({
        label: 'EMP BURST DPS',
        value: node.powered ? `${((empDmg * maxTargets) / cd).toFixed(1)} /s (${maxTargets} targets)` : 'OFFLINE',
        color: node.powered ? PALETTE.magenta : PALETTE.crimson
      });
      lines.push({ label: 'WIRE PORTS', value: `${usedPorts} / ${maxPorts} Ports (Long Reach)` });
      lines.push({ label: 'TOTAL DEALT', value: `${Math.round(node.totalDamage).toLocaleString()} dmg` });
      if (this.bonuses.splitterPrismBeams > 0) {
        badges.push(`PRISM ${this.bonuses.splitterPrismBeams}-WAY SPLIT`);
      }
    }

    return {
      title: `${bp.name} ${tierStr}`,
      subtitle: node.powered ? '● CIRCUIT ONLINE' : '○ UNPOWERED — WIRE TO CORE',
      accentColor: bp.color,
      anchorX: node.x,
      anchorY: node.y,
      lines,
      formula,
      badges
    };
  }

  // =========================================================================
  // MAIN SIMULATION TICK
  // =========================================================================

  public update(dt: number): void {
    if (this.finished) return;

    this.elapsed += dt;
    this.timeRemaining = Math.max(0, RUN_DURATION_SECONDS - this.elapsed);

    if (this.bossBannerTimer > 0) this.bossBannerTimer = Math.max(0, this.bossBannerTimer - dt);
    if (this.statusHintTimer > 0) this.statusHintTimer = Math.max(0, this.statusHintTimer - dt);

    // Passive Watts & Data Bits
    const passiveWatts = CORE_BASE_STATS.passiveEnergyPerSec + this.bonuses.passiveEnergyBonus;
    this.energy += passiveWatts * dt;

    if (this.bonuses.passiveBitsPerSec > 0) {
      this.passiveBitCarry += this.bonuses.passiveBitsPerSec * dt;
      if (this.passiveBitCarry >= 1) {
        const gain = Math.floor(this.passiveBitCarry);
        this.passiveBitCarry -= gain;
        this.bitsCollected += gain;
        this.achievements.onBitsCollected(gain);
      }
    }

    // Wave Director (0:45 Mini-Bugs, 1:30 Armored Elites, 3:00 Multi-Phase Boss)
    const activeBoss = this.getActiveBoss();
    const waveEvent = this.waveDirector.update(dt, this.elapsed, Boolean(activeBoss));
    for (let i = 0; i < waveEvent.enemies.length; i++) {
      this.enemies.push(waveEvent.enemies[i]);
    }
    if (waveEvent.bossSpawned) {
      this.bossPhaseReached = Math.max(this.bossPhaseReached, 1);
    }
    if (waveEvent.bannerText) {
      this.bossBannerText = waveEvent.bannerText;
      this.bossBannerTone = waveEvent.bannerTone ?? 'boss';
      this.bossBannerTimer = 4.0;
      this.sound.playEmp();
      this.camera.addShake(waveEvent.bannerTone === 'boss' ? 0.55 : 0.28);
    }

    this.updateWires(dt);
    this.updateNodes(dt);
    this.updateCoreSynergies(dt);
    this.updateProjectiles(dt);
    this.updateMissiles(dt);
    this.updateIonFields(dt);
    this.updateHarvesterDrones(dt);
    this.updateCursorSingularity(dt);
    this.updateBossBolts(dt);
    this.updateEnemies(dt);
    this.updateDataBits(dt);
    this.updateVisualEffects(dt);
    this.updateDpsTelemetry();
    this.rebuildInspectorButtons();

    // Victory triggers once the 3:00 Omega Daemon Boss is spawned and defeated!
    if (this.coreHp <= 0) {
      this.coreHp = 0;
      this.completeRun(false);
    } else if (this.waveDirector.isBossSpawned() && !this.getActiveBoss() && this.bossesDefeated > 0) {
      this.completeRun(true);
    }
  }

  private updateDpsTelemetry(): void {
    const cutoff = this.elapsed - 1.0;
    while (this.dpsLog.length > 0 && this.dpsLog[0].time < cutoff) {
      this.dpsLog.shift();
    }
    let sum = 0;
    for (let i = 0; i < this.dpsLog.length; i++) {
      sum += this.dpsLog[i].dmg;
    }
    this.currentDps = sum;
    if (sum > this.peakDps) {
      this.peakDps = sum;
    }
  }

  private updateWires(dt: number): void {
    for (let i = 0; i < this.grid.wires.length; i++) {
      const w = this.grid.wires[i];
      w.createAnim = Math.min(1, w.createAnim + dt * 4.5);
      if (w.active) {
        w.pulseOffset = (w.pulseOffset + dt * 1.15) % 1;
      }
    }

    // SYNERGY 4: Laser Conduit — active power wires scorch enemies passing over them!
    if (this.bonuses.wireLaserDps > 0 && this.enemies.length > 0) {
      this.wireLaserTick -= dt;
      if (this.wireLaserTick <= 0) {
        this.wireLaserTick = 0.2;
        const tickDmg = this.bonuses.wireLaserDps * 0.2 * this.bonuses.damageMult;
        const wires = this.grid.wires;

        for (let wIdx = 0; wIdx < wires.length; wIdx++) {
          const w = wires[wIdx];
          if (!w.active) continue;
          const from = this.grid.nodes.get(w.fromId);
          const to = this.grid.nodes.get(w.toId);
          if (!from || !to) continue;

          for (let eIdx = 0; eIdx < this.enemies.length; eIdx++) {
            const e = this.enemies[eIdx];
            if (e.hp <= 0) continue;
            if (pointToSegmentDist(e.x, e.y, from.x, from.y, to.x, to.y) <= e.radius + 7) {
              this.damageEnemy(e, tickDmg, false, from.id, '#ff52c8', 'synergies');
              this.particles.emitBurst(e.x, e.y, '#ff52c8', 3, 40, 140, 2, 3.5, 'spark');
            }
          }
        }
      }
    }
  }

  private updateNodes(dt: number): void {
    for (const node of this.grid.nodes.values()) {
      node.spawnAnim = Math.min(1, node.spawnAnim + dt * 5.2);
      node.recoil = Math.max(0, node.recoil - dt * 5.5);
      node.pulsePhase += dt * (node.powered ? 3.2 : 1.5);

      if (!node.powered) continue;

      if (node.kind === 'core') {
        this.updateCoreDefense(node, dt);
      } else if (node.kind === 'turret') {
        this.updateTurret(node, dt);
      } else if (node.kind === 'amplifier') {
        this.updateAmplifier(node, dt);
      } else if (node.kind === 'miner') {
        this.updateMiner(node, dt);
      } else if (node.kind === 'splitter') {
        this.updateSplitter(node, dt);
      }
    }
  }

  private updateCoreSynergies(dt: number): void {
    const core = this.grid.getCore();

    // SYNERGY 10: Aegis Blades orbiting the CPU Core
    if (this.bonuses.coreOrbitalCount > 0) {
      this.coreOrbitalAngle += dt * 2.55;
      for (const [eid, cd] of this.orbitalHitCooldowns.entries()) {
        if (cd - dt <= 0) this.orbitalHitCooldowns.delete(eid);
        else this.orbitalHitCooldowns.set(eid, cd - dt);
      }

      const count = this.bonuses.coreOrbitalCount;
      const orbitR = 96;
      const dmg = this.bonuses.coreOrbitalDamage * this.bonuses.damageMult;

      for (let k = 0; k < count; k++) {
        const ang = this.coreOrbitalAngle + (k * Math.PI * 2) / count;
        const bx = core.x + Math.cos(ang) * orbitR;
        const by = core.y + Math.sin(ang) * orbitR;

        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (e.hp <= 0 || this.orbitalHitCooldowns.has(e.id)) continue;
          const hitR = e.radius + 16;
          if (distSq(bx, by, e.x, e.y) <= hitR * hitR) {
            this.orbitalHitCooldowns.set(e.id, 0.34);
            this.damageEnemy(e, dmg, false, core.id, '#fbbf24', 'synergies');
            this.particles.emitBurst(bx, by, '#fbbf24', 7, 60, 200, 2.2, 4.2, 'spark');
          }
        }
      }
    }

    // SYNERGY 11: EMP Singularity periodic auto-EMP stun wave
    if (this.bonuses.novaAutoInterval > 0) {
      this.autoEmpTimer -= dt;
      if (this.autoEmpTimer <= 0) {
        this.autoEmpTimer = this.bonuses.novaAutoInterval;
        this.triggerCoreEmpWave(460, Math.max(25, this.bonuses.coreNovaDamage * 0.85));
      }
    }
  }

  private triggerCoreEmpWave(radius: number, damage: number): void {
    const core = this.grid.getCore();
    this.sound.playEmp();
    this.camera.addShake(0.28);

    this.shockwaves.push({
      x: core.x,
      y: core.y,
      radius: 40,
      maxRadius: radius,
      color: '#fb923c',
      life: 0.5,
      maxLife: 0.5,
      lineWidth: 5
    });

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      const d = dist(core.x, core.y, e.x, e.y);
      if (d <= radius) {
        if (!e.isBoss && this.bonuses.novaStunDuration > 0) {
          e.stunTimer = Math.max(e.stunTimer, this.bonuses.novaStunDuration);
        }
        // Shreds ablative armor on Armored Elites & Boss!
        if (e.armor > 0) {
          const shred = Math.round(e.maxArmor * 0.65);
          e.armor = Math.max(0, e.armor - shred);
          this.floatingText.spawn(e.x, e.y - e.radius - 16, 'ARMOR SHRED!', PALETTE.amber, 16, true, 0.8);
        }
        if (damage > 0) {
          this.damageEnemy(e, damage, false, core.id, '#fb923c', 'synergies');
        }
      }
    }
  }

  private updateCoreDefense(core: GridNode, dt: number): void {
    core.cooldown -= dt;
    if (core.cooldown > 0) return;

    const target = this.findTargetInRange(core.x, core.y, CORE_BASE_STATS.range + 60);
    if (!target) {
      core.cooldown = 0.08;
      return;
    }

    const angle = Math.atan2(target.y - core.y, target.x - core.x);
    core.angle = angle;
    core.recoil = 1;
    core.cooldown = CORE_BASE_STATS.fireInterval / this.bonuses.fireRateMult;
    this.coreShotCounter++;

    // SYNERGY 12: Core Hyperbeam every 5th shot!
    if (this.bonuses.coreHyperbeamLevel > 0 && this.coreShotCounter % 5 === 0) {
      this.fireCoreHyperbeam(core, angle);
      return;
    }

    const dmg = CORE_BASE_STATS.damage * this.bonuses.damageMult;
    this.fireProjectile(core, angle, dmg, PALETTE.cyan, 820, false, 0, false);
    this.sound.playPulse(false);
  }

  private fireCoreHyperbeam(core: GridNode, angle: number): void {
    const beamLen = 1350;
    const x2 = core.x + Math.cos(angle) * beamLen;
    const y2 = core.y + Math.sin(angle) * beamLen;
    const beamDmg = this.bonuses.coreHyperbeamDamage * this.bonuses.damageMult;

    this.hyperbeams.push({
      x1: core.x,
      y1: core.y,
      x2,
      y2,
      life: 0.34,
      maxLife: 0.34,
      width: 24 + this.bonuses.coreHyperbeamLevel * 6,
      color: '#fde047'
    });

    this.sound.playExplosion(true);
    this.camera.addShake(0.35);

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      if (pointToSegmentDist(e.x, e.y, core.x, core.y, x2, y2) <= e.radius + 24) {
        this.damageEnemy(e, beamDmg, true, core.id, '#fde047', 'synergies');
        this.particles.emitBurst(e.x, e.y, '#fde047', 10, 80, 280, 3, 5.5, 'spark');
      }
    }
  }

  private updateTurret(node: GridNode, dt: number): void {
    const tierRangeBonus = (node.tier - 1) * 42;
    const range = NODE_BLUEPRINTS.turret.range + tierRangeBonus;
    const target = this.findTargetInRange(node.x, node.y, range);

    if (target) {
      const desiredAngle = Math.atan2(target.y - node.y, target.x - node.x);
      let diff = desiredAngle - node.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      node.angle += diff * Math.min(1, dt * 16);
    }

    node.cooldown -= dt;
    if (node.cooldown > 0 || !target) return;

    const ampPower = node.ampStacks * this.bonuses.ampBonusMult;
    const tierDamageMult = node.tier === 1 ? 1 : node.tier === 2 ? 1.58 : 2.35;
    const tierSpeedMult = node.tier === 1 ? 1 : node.tier === 2 ? 1.24 : 1.52;

    const fireRate = this.bonuses.fireRateMult * tierSpeedMult * (1 + ampPower * 0.22);
    node.cooldown = 0.62 / fireRate;
    node.recoil = 1;

    const critChance = clamp(this.bonuses.critChance + ampPower * 0.07, 0, 0.85);
    const isCrit = Math.random() < critChance;
    const baseDmg = 19 * tierDamageMult * this.bonuses.damageMult * (1 + ampPower * 0.35);
    const finalDmg = isCrit ? baseDmg * this.bonuses.critMultiplier : baseDmg;

    const aimAngle = Math.atan2(target.y - node.y, target.x - node.x);
    node.angle = aimAngle;
    const color = isCrit ? PALETTE.amber : node.tier === 3 ? '#7cf7ff' : PALETTE.cyan;

    this.fireProjectile(node, aimAngle, finalDmg, color, 960, isCrit, this.bonuses.chainJumps, false);

    // Splitter linked multishot synergy
    if (node.splitterSynergy > 0) {
      const multiChance = clamp(
        0.16 + this.bonuses.splitterMultishotChance + (node.splitterSynergy - 1) * 0.1,
        0,
        0.85
      );
      if (Math.random() < multiChance) {
        const spread = 0.14;
        this.fireProjectile(
          node,
          aimAngle + (Math.random() < 0.5 ? spread : -spread),
          finalDmg * 0.72,
          PALETTE.magenta,
          920,
          false,
          Math.max(0, this.bonuses.chainJumps - 1),
          false
        );
      }
    }

    this.sound.playPulse(isCrit);
  }

  private updateAmplifier(node: GridNode, dt: number): void {
    // SYNERGY 6: Harmonic Pulse — periodic golden wave refreshes nearby Turrets & marks enemies!
    if (this.bonuses.ampHarmonicLevel <= 0) return;

    node.secondaryTimer -= dt;
    if (node.secondaryTimer > 0) return;

    node.secondaryTimer = this.bonuses.ampHarmonicInterval;
    node.recoil = 1;

    this.shockwaves.push({
      x: node.x,
      y: node.y,
      radius: 18,
      maxRadius: 235,
      color: '#ffd166',
      life: 0.42,
      maxLife: 0.42,
      lineWidth: 3.2
    });

    // Reset/boost cooldowns of nearby Turrets
    for (const other of this.grid.nodes.values()) {
      if (other.kind === 'turret' && other.powered && dist(node.x, node.y, other.x, other.y) <= 235) {
        other.cooldown = Math.max(0, other.cooldown - 0.38);
        this.particles.emitBurst(other.x, other.y, '#ffd166', 4, 30, 100, 2, 3.2, 'diamond');
      }
    }

    // Mark enemies within 245px with Resonance (+30% damage taken!)
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp > 0 && dist(node.x, node.y, e.x, e.y) <= 245) {
        e.resonanceTimer = Math.max(e.resonanceTimer, 4.2);
      }
    }
  }

  private updateMiner(node: GridNode, dt: number): void {
    const ampPower = node.ampStacks * this.bonuses.ampBonusMult;
    const tierMult = node.tier === 1 ? 1 : node.tier === 2 ? 1.6 : 2.35;
    const energyPerSec = 5.6 * tierMult * (1 + ampPower * 0.42);
    this.energy += energyPerSec * dt;
    node.totalGenerated += energyPerSec * dt;

    node.secondaryTimer -= dt;
    if (node.secondaryTimer <= 0) {
      const interval = Math.max(1.4, 3.6 / (tierMult * 0.85 + 0.15) / (1 + ampPower * 0.25));
      node.secondaryTimer = interval;

      const rawValue = Math.max(1, Math.round((1.6 + node.tier * 0.9) * this.bonuses.bitValueMult));
      this.spawnDataBit(node.x, node.y, rawValue, 4);
      this.particles.emitBurst(node.x, node.y, PALETTE.emerald, 6, 35, 110, 2, 3.8, 'diamond');
    }
  }

  private updateSplitter(node: GridNode, dt: number): void {
    node.secondaryTimer -= dt;
    if (node.secondaryTimer > 0) return;

    const ampPower = node.ampStacks * this.bonuses.ampBonusMult;
    const range = NODE_BLUEPRINTS.splitter.range + (node.tier - 1) * 30;
    const targets: Enemy[] = [];

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp > 0 && distSq(node.x, node.y, e.x, e.y) <= range * range) {
        targets.push(e);
      }
    }

    if (targets.length === 0) {
      node.secondaryTimer = 0.2;
      return;
    }

    const cooldown = 2.35 / (1 + (node.tier - 1) * 0.22 + ampPower * 0.25);
    node.secondaryTimer = cooldown;
    node.recoil = 1;

    const maxTargets = 2 + node.tier;
    const empDmg =
      14 *
      (1 + (node.tier - 1) * 0.55) *
      this.bonuses.damageMult *
      this.bonuses.splitterPulseBonus *
      (1 + ampPower * 0.3);

    this.shockwaves.push({
      x: node.x,
      y: node.y,
      radius: 16,
      maxRadius: range * 0.85,
      color: PALETTE.magenta,
      life: 0.32,
      maxLife: 0.32,
      lineWidth: 2.5
    });

    for (let i = 0; i < Math.min(maxTargets, targets.length); i++) {
      const enemy = targets[i];
      enemy.slowTimer = Math.max(enemy.slowTimer, 2.0);
      enemy.slowFactor = Math.min(enemy.slowFactor, 0.62);
      this.lightningArcs.push({
        points: this.buildJaggedPath(node.x, node.y, enemy.x, enemy.y, 4),
        color: PALETTE.magenta,
        life: 0.2,
        maxLife: 0.2,
        width: 2.4
      });
      this.damageEnemy(enemy, empDmg, false, node.id, PALETTE.magenta, 'coreAndSplitters');
    }

    this.sound.playChain();
  }

  private fireProjectile(
    node: GridNode,
    angle: number,
    damage: number,
    color: string,
    speed: number,
    isCrit: boolean,
    chainRemaining: number,
    refracted: boolean
  ): void {
    const muzzleDist = node.kind === 'core' ? 32 : 24;
    const sx = node.x + Math.cos(angle) * muzzleDist;
    const sy = node.y + Math.sin(angle) * muzzleDist;

    this.projectiles.push({
      id: this.nextProjectileId++,
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage,
      isCrit,
      color,
      radius: isCrit ? 6.5 : 4.5,
      life: 1.45,
      chainRemaining,
      pierceRemaining: 0,
      sourceNodeId: node.id,
      overcharged: false,
      refracted,
      visitedNodeIds: [node.id],
      hitEnemyIds: []
    });

    this.particles.emitDirectional(sx, sy, angle, 0.35, color, isCrit ? 7 : 3, 90, 240);
  }

  private findTargetInRange(x: number, y: number, range: number): Enemy | null {
    const core = this.grid.getCore();
    const rangeSq = range * range;
    let best: Enemy | null = null;
    let bestCoreDistSq = Infinity;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      if (distSq(x, y, e.x, e.y) > rangeSq) continue;

      const dCore = distSq(e.x, e.y, core.x, core.y);
      if (dCore < bestCoreDistSq) {
        bestCoreDistSq = dCore;
        best = e;
      }
    }
    return best;
  }

  private updateProjectiles(dt: number): void {
    const hasAmpOvercharge = this.bonuses.ampOverchargeLevel > 0;
    const hasSplitterPrism = this.bonuses.splitterPrismBeams > 0;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      if (p.life <= 0 || p.x < -80 || p.x > VIRTUAL_WIDTH + 80 || p.y < -80 || p.y > VIRTUAL_HEIGHT + 80) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // SYNERGY 1 & 5: Spatial Pass-Through Interactions (Amplifier Overcharge & Splitter Prism Refraction!)
      if ((hasAmpOvercharge && !p.overcharged) || (hasSplitterPrism && !p.refracted)) {
        for (const node of this.grid.nodes.values()) {
          if (!node.powered || p.visitedNodeIds.includes(node.id)) continue;

          // SYNERGY 1: Overcharge Prism — Pulses passing through an Amplifier DOUBLE in size & chain to 3+ enemies!
          if (
            hasAmpOvercharge &&
            !p.overcharged &&
            node.kind === 'amplifier' &&
            distSq(p.x, p.y, node.x, node.y) <= 36 * 36
          ) {
            p.overcharged = true;
            p.visitedNodeIds.push(node.id);
            p.radius *= 2.0;
            p.damage *= this.bonuses.ampOverchargeDmgMult;
            p.chainRemaining = Math.max(p.chainRemaining, this.bonuses.ampOverchargeChain);
            p.pierceRemaining = Math.max(p.pierceRemaining, 1);
            p.color = '#38f8ff';
            node.recoil = 1;

            this.shockwaves.push({
              x: node.x,
              y: node.y,
              radius: 12,
              maxRadius: 56,
              color: '#38f8ff',
              life: 0.24,
              maxLife: 0.24,
              lineWidth: 2.8
            });
            this.particles.emitBurst(node.x, node.y, '#ffe066', 10, 70, 210, 2.5, 4.8, 'diamond');
          }

          // SYNERGY 5: Prism Refraction — Bolts passing through a powered Splitter fan into 3–5 prism beams!
          if (
            hasSplitterPrism &&
            !p.refracted &&
            node.kind === 'splitter' &&
            distSq(p.x, p.y, node.x, node.y) <= 34 * 34
          ) {
            p.refracted = true;
            p.visitedNodeIds.push(node.id);
            node.recoil = 1;

            const baseAng = Math.atan2(p.vy, p.vx);
            const speed = Math.hypot(p.vx, p.vy);
            const beams = this.bonuses.splitterPrismBeams;
            const spreadStep = 0.2;

            this.shockwaves.push({
              x: node.x,
              y: node.y,
              radius: 10,
              maxRadius: 54,
              color: '#f0abfc',
              life: 0.22,
              maxLife: 0.22,
              lineWidth: 2.6
            });

            for (let b = 0; b < beams; b++) {
              const offset = (b - (beams - 1) * 0.5) * spreadStep;
              if (Math.abs(offset) < 0.01) continue; // Keep original center projectile
              const a = baseAng + offset;
              this.projectiles.push({
                id: this.nextProjectileId++,
                x: node.x + Math.cos(a) * 18,
                y: node.y + Math.sin(a) * 18,
                prevX: node.x,
                prevY: node.y,
                vx: Math.cos(a) * speed,
                vy: Math.sin(a) * speed,
                damage: p.damage * 0.68,
                isCrit: p.isCrit,
                color: '#f0abfc',
                radius: p.radius * 0.9,
                life: 0.95,
                chainRemaining: Math.max(0, p.chainRemaining - 1),
                pierceRemaining: 0,
                sourceNodeId: p.sourceNodeId,
                overcharged: p.overcharged,
                refracted: true,
                visitedNodeIds: [...p.visitedNodeIds],
                hitEnemyIds: []
              });
            }
          }
        }
      }

      // Enemy collision check
      let hitEnemy: Enemy | null = null;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j];
        if (e.hp <= 0 || p.hitEnemyIds.includes(e.id)) continue;
        const hitR = e.radius + p.radius;
        if (distSq(p.x, p.y, e.x, e.y) <= hitR * hitR) {
          hitEnemy = e;
          break;
        }
      }

      if (hitEnemy) {
        p.hitEnemyIds.push(hitEnemy.id);
        const srcKind = this.grid.nodes.get(p.sourceNodeId)?.kind;
        const dmgSource: DamageSourceKey =
          p.overcharged || p.refracted
            ? 'synergies'
            : srcKind === 'core'
              ? 'coreAndSplitters'
              : 'turrets';

        this.damageEnemy(hitEnemy, p.damage, p.isCrit, p.sourceNodeId, p.color, dmgSource);

        // Overcharged hit extra shockwave pop!
        if (p.overcharged) {
          this.shockwaves.push({
            x: hitEnemy.x,
            y: hitEnemy.y,
            radius: 10,
            maxRadius: 64,
            color: '#38f8ff',
            life: 0.22,
            maxLife: 0.22,
            lineWidth: 2.5
          });
        }

        // SYNERGY 2: Critical hits spawn Homing Micro-Missiles!
        if (p.isCrit && this.bonuses.critMissilesCount > 0) {
          this.spawnCritMissiles(hitEnemy.x, hitEnemy.y, p.damage * this.bonuses.critMissileDmgMult, hitEnemy.id);
        }

        if (p.chainRemaining > 0) {
          this.triggerChainLightning(
            hitEnemy,
            p.damage * Math.max(0.55, this.bonuses.chainDamageRatio),
            p.chainRemaining,
            p.sourceNodeId,
            p.overcharged ? '#ffe066' : '#6df8ff'
          );
        }

        if (p.pierceRemaining > 0) {
          p.pierceRemaining--;
          p.damage *= 0.8;
        } else {
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  private spawnCritMissiles(x: number, y: number, damage: number, excludeEnemyId: number): void {
    const count = this.bonuses.critMissilesCount;
    for (let i = 0; i < count; i++) {
      const launchAng = Math.random() * Math.PI * 2;
      const launchSpd = randRange(240, 340);
      const target = this.findNearestEnemy(x, y, excludeEnemyId);
      this.missiles.push({
        id: this.nextMissileId++,
        x,
        y,
        vx: Math.cos(launchAng) * launchSpd,
        vy: Math.sin(launchAng) * launchSpd,
        damage: Math.max(8, damage),
        life: 2.6,
        targetEnemyId: target ? target.id : null,
        color: '#ff944d',
        trail: [{ x, y }]
      });
    }
  }

  private updateMissiles(dt: number): void {
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.life -= dt;
      if (m.life <= 0) {
        this.missiles.splice(i, 1);
        continue;
      }

      let target = m.targetEnemyId
        ? this.enemies.find((e) => e.id === m.targetEnemyId && e.hp > 0) ?? null
        : null;
      if (!target) {
        target = this.findNearestEnemy(m.x, m.y, -1);
        m.targetEnemyId = target ? target.id : null;
      }

      if (target) {
        const desiredAngle = Math.atan2(target.y - m.y, target.x - m.x);
        const curAngle = Math.atan2(m.vy, m.vx);
        let diff = desiredAngle - curAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = 9.5 * dt;
        const nextAngle = curAngle + clamp(diff, -maxTurn, maxTurn);
        const speed = Math.min(680, Math.hypot(m.vx, m.vy) + 420 * dt);
        m.vx = Math.cos(nextAngle) * speed;
        m.vy = Math.sin(nextAngle) * speed;
      }

      m.x += m.vx * dt;
      m.y += m.vy * dt;

      m.trail.push({ x: m.x, y: m.y });
      if (m.trail.length > 9) m.trail.shift();

      // Check impact
      let hit: Enemy | null = null;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j];
        if (e.hp <= 0) continue;
        const r = e.radius + 9;
        if (distSq(m.x, m.y, e.x, e.y) <= r * r) {
          hit = e;
          break;
        }
      }

      if (hit) {
        // Small AoE micro-missile detonation!
        this.shockwaves.push({
          x: m.x,
          y: m.y,
          radius: 8,
          maxRadius: 58,
          color: m.color,
          life: 0.24,
          maxLife: 0.24,
          lineWidth: 2.5
        });
        this.particles.emitBurst(m.x, m.y, m.color, 10, 60, 220, 2.2, 4.5, 'spark');
        this.sound.playExplosion(false);

        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j];
          if (e.hp > 0 && distSq(m.x, m.y, e.x, e.y) <= 62 * 62) {
            this.damageEnemy(e, m.damage, false, this.grid.coreId, m.color, 'synergies');
          }
        }
        this.missiles.splice(i, 1);
      }
    }
  }

  private updateIonFields(dt: number): void {
    for (let i = this.ionFields.length - 1; i >= 0; i--) {
      const f = this.ionFields[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.ionFields.splice(i, 1);
        continue;
      }

      f.tickTimer -= dt;
      if (f.tickTimer <= 0) {
        f.tickTimer = 0.25;
        const dmg = f.dps * 0.25 * this.bonuses.damageMult;
        for (let j = 0; j < this.enemies.length; j++) {
          const e = this.enemies[j];
          if (e.hp > 0 && distSq(f.x, f.y, e.x, e.y) <= (f.radius + e.radius) * (f.radius + e.radius)) {
            this.damageEnemy(e, dmg, false, this.grid.coreId, '#6ee7ff', 'synergies');
          }
        }
      }
    }
  }

  private syncHarvesterDrones(): void {
    const perMiner = this.bonuses.minerDroneCount;
    if (perMiner <= 0) {
      this.drones.length = 0;
      return;
    }

    const poweredMiners = Array.from(this.grid.nodes.values()).filter(
      (n) => n.kind === 'miner' && n.powered
    );
    const validIds = new Set(poweredMiners.map((m) => m.id));

    // Remove drones whose Miner was unpowered/salvaged
    for (let i = this.drones.length - 1; i >= 0; i--) {
      if (!validIds.has(this.drones[i].ownerNodeId)) {
        this.drones.splice(i, 1);
      }
    }

    // Ensure each powered Miner has `perMiner` drones
    for (let i = 0; i < poweredMiners.length; i++) {
      const m = poweredMiners[i];
      const existing = this.drones.filter((d) => d.ownerNodeId === m.id).length;
      for (let k = existing; k < perMiner; k++) {
        this.drones.push({
          ownerNodeId: m.id,
          x: m.x + randRange(-25, 25),
          y: m.y + randRange(-25, 25),
          vx: 0,
          vy: 0,
          angle: 0,
          orbitPhase: (k * Math.PI * 2) / perMiner + Math.random(),
          zapCooldown: 0.4
        });
      }
    }
  }

  private updateHarvesterDrones(dt: number): void {
    if (this.drones.length === 0) return;

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      const owner = this.grid.nodes.get(d.ownerNodeId);
      if (!owner) continue;

      d.orbitPhase += dt * 2.4;
      d.zapCooldown = Math.max(0, d.zapCooldown - dt);

      // Seek nearest Data Bit within 380px of owner Miner
      let targetX = owner.x + Math.cos(d.orbitPhase) * 66;
      let targetY = owner.y + Math.sin(d.orbitPhase) * 66;
      let nearestBit: DataBit | null = null;
      let bestBitDistSq = 380 * 380;

      for (let b = 0; b < this.dataBits.length; b++) {
        const bit = this.dataBits[b];
        const dd = distSq(owner.x, owner.y, bit.x, bit.y);
        if (dd < bestBitDistSq) {
          bestBitDistSq = dd;
          nearestBit = bit;
        }
      }

      if (nearestBit) {
        targetX = nearestBit.x;
        targetY = nearestBit.y;
      }

      const dx = targetX - d.x;
      const dy = targetY - d.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const speed = nearestBit ? 420 : 250;
      d.vx += ((dx / len) * speed - d.vx) * Math.min(1, dt * 7);
      d.vy += ((dy / len) * speed - d.vy) * Math.min(1, dt * 7);
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.angle = Math.atan2(d.vy, d.vx);

      // Auto-collect Data Bit on contact!
      if (nearestBit && distSq(d.x, d.y, nearestBit.x, nearestBit.y) <= 24 * 24) {
        const idx = this.dataBits.indexOf(nearestBit);
        if (idx !== -1) {
          this.collectDataBitAt(idx, d.x, d.y);
        }
      }

      // Light defense zap against nearby glitches
      if (d.zapCooldown <= 0) {
        const foe = this.findTargetInRange(d.x, d.y, 175);
        if (foe) {
          d.zapCooldown = 0.85;
          this.lightningArcs.push({
            points: this.buildJaggedPath(d.x, d.y, foe.x, foe.y, 3),
            color: '#6ee7b7',
            life: 0.14,
            maxLife: 0.14,
            width: 1.8
          });
          this.damageEnemy(foe, 14 * this.bonuses.damageMult, false, owner.id, '#6ee7b7', 'synergies');
        }
      }
    }
  }

  private updateCursorSingularity(dt: number): void {
    this.cursorSiphonTargets.length = 0;
    if (this.bonuses.magnetVortexDps <= 0 || this.pointerY > DOCK_TOP_Y) return;

    const rSq = this.bonuses.magnetRadius * this.bonuses.magnetRadius;
    this.cursorVortexTick -= dt;
    const doDamage = this.cursorVortexTick <= 0;
    if (doDamage) this.cursorVortexTick = 0.2;

    const tickDmg = this.bonuses.magnetVortexDps * 0.2 * this.bonuses.damageMult;
    const slowFac = 1 - this.bonuses.magnetVortexSlow;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0) continue;
      if (distSq(this.pointerX, this.pointerY, e.x, e.y) <= rSq) {
        e.slowTimer = Math.max(e.slowTimer, 0.25);
        e.slowFactor = Math.min(e.slowFactor, slowFac);
        if (this.cursorSiphonTargets.length < 6) {
          this.cursorSiphonTargets.push({ x: e.x, y: e.y });
        }
        if (doDamage) {
          this.damageEnemy(e, tickDmg, false, this.grid.coreId, '#34d399', 'synergies');
        }
      }
    }
  }

  private updateBossBolts(dt: number): void {
    const core = this.grid.getCore();
    for (let i = this.bossBolts.length - 1; i >= 0; i--) {
      const b = this.bossBolts[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (b.life <= 0) {
        this.bossBolts.splice(i, 1);
        continue;
      }

      if (distSq(b.x, b.y, core.x, core.y) <= (36 + b.radius) * (36 + b.radius)) {
        this.applyCoreDamage(b.damage);
        this.bossBolts.splice(i, 1);
      }
    }
  }

  private triggerChainLightning(
    initialEnemy: Enemy,
    jumpDamage: number,
    jumps: number,
    sourceNodeId: string,
    arcColor: string
  ): void {
    const visited = new Set<number>([initialEnemy.id]);
    let current = initialEnemy;
    let totalJumpsDone = 0;

    for (let step = 0; step < jumps; step++) {
      let nextTarget: Enemy | null = null;
      let bestD = 250 * 250;

      for (let i = 0; i < this.enemies.length; i++) {
        const candidate = this.enemies[i];
        if (candidate.hp <= 0 || visited.has(candidate.id)) continue;
        const dSq = distSq(current.x, current.y, candidate.x, candidate.y);
        if (dSq < bestD) {
          bestD = dSq;
          nextTarget = candidate;
        }
      }

      if (!nextTarget) break;
      visited.add(nextTarget.id);
      totalJumpsDone++;

      this.lightningArcs.push({
        points: this.buildJaggedPath(current.x, current.y, nextTarget.x, nextTarget.y, 5),
        color: arcColor,
        life: 0.19,
        maxLife: 0.19,
        width: 2.8
      });

      this.damageEnemy(nextTarget, jumpDamage, false, sourceNodeId, arcColor, 'chain');

      // SYNERGY 3: Tesla Supercell leaves crackling Ion Storm fields on chain jumps!
      if (this.bonuses.chainStormLevel > 0 && this.ionFields.length < 14) {
        this.ionFields.push({
          x: nextTarget.x,
          y: nextTarget.y,
          radius: 76,
          dps: this.bonuses.chainStormDps,
          life: 2.4,
          maxLife: 2.4,
          tickTimer: 0.15
        });
      }

      current = nextTarget;
    }

    if (totalJumpsDone > 0) {
      this.sound.playChain();
      this.achievements.onChainJump(totalJumpsDone);
    }
  }

  private damageEnemy(
    enemy: Enemy,
    amount: number,
    isCrit: boolean,
    sourceNodeId: string,
    hitColor: string,
    sourceKey: DamageSourceKey
  ): void {
    if (enemy.hp <= 0) return;

    // Harmonic Resonance mark (+30% damage taken)
    let effective = enemy.resonanceTimer > 0 ? amount * 1.3 : amount;
    // Armored Elites & Bosses mitigate 40% while their ablative armor shell holds
    if (enemy.armor > 0) {
      const armorDamage = Math.min(enemy.armor, effective * 0.78);
      enemy.armor = Math.max(0, enemy.armor - armorDamage);
      effective *= 0.55;
      if (enemy.armor <= 0) {
        this.particles.emitBurst(enemy.x, enemy.y, PALETTE.amber, 18, 90, 290, 3, 5.5, 'square');
        this.floatingText.spawn(enemy.x, enemy.y - enemy.radius - 18, 'SHIELD BROKEN!', PALETTE.amber, 17, true, 0.85);
      }
    }

    const dmg = Math.max(1, Math.round(effective));
    enemy.hp -= dmg;
    enemy.flashTimer = isCrit ? 0.11 : 0.05;

    // Telemetry tracking
    this.totalShotsHit++;
    this.totalDamageDealt += dmg;
    this.damageBreakdown[sourceKey] += dmg;
    if (dmg > this.highestHit) this.highestHit = dmg;
    this.dpsLog.push({ time: this.elapsed, dmg });

    const srcNode = this.grid.nodes.get(sourceNodeId);
    if (srcNode) srcNode.totalDamage += dmg;

    // Check Multi-Phase Boss transitions at 66% and 33% HP!
    if (enemy.isBoss && enemy.hp > 0) {
      const hpRatio = enemy.hp / enemy.maxHp;
      if (enemy.bossPhase === 1 && hpRatio <= 0.66) {
        this.transitionBossPhase(enemy, 2);
      } else if (enemy.bossPhase === 2 && hpRatio <= 0.33) {
        this.transitionBossPhase(enemy, 3);
      }
    }

    if (isCrit) {
      this.critsLanded++;
      this.camera.triggerCritHitStop(0.028);
      this.sound.playCrit();
      this.particles.emitBurst(enemy.x, enemy.y, PALETTE.amber, 14, 90, 320, 3, 6, 'spark');
      this.particles.emitBurst(enemy.x, enemy.y, PALETTE.white, 6, 70, 220, 2.5, 4.5, 'diamond');
      this.floatingText.spawn(enemy.x, enemy.y - enemy.radius - 6, `${dmg}!`, PALETTE.amber, 24, true, 0.9);
    } else if (dmg >= 6) {
      this.particles.emitBurst(enemy.x, enemy.y, hitColor, 4, 50, 160, 2, 3.6, 'spark');
      this.floatingText.spawn(enemy.x, enemy.y - enemy.radius - 2, `${dmg}`, '#d8f6ff', 15, false, 0.56);
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
  }

  private transitionBossPhase(boss: Enemy, nextPhase: 2 | 3): void {
    boss.bossPhase = nextPhase;
    boss.bossOrbitDir *= -1;
    boss.flashTimer = 0.25;
    this.bossPhaseReached = Math.max(this.bossPhaseReached, nextPhase);

    this.sound.playExplosion(true);
    this.camera.addShake(0.65);

    this.shockwaves.push({
      x: boss.x,
      y: boss.y,
      radius: 30,
      maxRadius: 260,
      color: nextPhase === 2 ? PALETTE.magenta : PALETTE.crimson,
      life: 0.55,
      maxLife: 0.55,
      lineWidth: 5
    });
    this.particles.emitBurst(boss.x, boss.y, PALETTE.crimson, 44, 110, 420, 3, 7, 'spark');

    // Reward player with a juicy Data Bit phase burst!
    const phaseBits = Math.round((nextPhase === 2 ? 18 : 24) * this.bonuses.bitValueMult);
    this.spawnBitFountain(boss.x, boss.y, phaseBits, 10);

    if (nextPhase === 2) {
      this.bossBannerText = 'OMEGA PHASE II // SWARM PROTOCOL ACTIVATED';
      this.bossBannerTone = 'boss';
      this.bossBannerTimer = 3.2;
      this.floatingText.spawn(boss.x, boss.y - 54, 'PHASE II: SWARM CORE!', PALETTE.magenta, 26, true, 1.3);
      for (let k = 0; k < 8; k++) {
        this.enemies.push(this.waveDirector.createBossSwarmBug(boss.x, boss.y, this.elapsed));
      }
    } else {
      boss.speed *= 1.38;
      this.bossBannerText = 'OMEGA PHASE III // CRITICAL OVERCLOCK MELTDOWN';
      this.bossBannerTone = 'boss';
      this.bossBannerTimer = 3.2;
      this.floatingText.spawn(boss.x, boss.y - 54, 'PHASE III: MELTDOWN!', PALETTE.crimson, 28, true, 1.35);
      for (let k = 0; k < 10; k++) {
        this.enemies.push(this.waveDirector.createBossSwarmBug(boss.x, boss.y, this.elapsed));
      }
    }
  }

  private killEnemy(enemy: Enemy): void {
    this.enemiesPurged++;
    if (enemy.kind === 'minibug') this.miniBugsPurged++;
    if (enemy.kind === 'elite') this.elitesPurged++;

    const color = this.getEnemyColor(enemy.kind);
    const heavy = enemy.isBoss || enemy.kind === 'elite' || enemy.kind === 'trojan';

    this.sound.playExplosion(heavy);
    this.camera.addShake(enemy.isBoss ? 0.92 : enemy.kind === 'elite' ? 0.42 : enemy.kind === 'trojan' ? 0.28 : 0.1);

    this.particles.emitBurst(
      enemy.x,
      enemy.y,
      color,
      enemy.isBoss ? 72 : heavy ? 28 : 14,
      80,
      enemy.isBoss ? 520 : 290,
      3,
      enemy.isBoss ? 9 : 5.5,
      'spark'
    );
    this.particles.emitBurst(
      enemy.x,
      enemy.y,
      PALETTE.white,
      enemy.isBoss ? 26 : 5,
      50,
      240,
      2,
      4.5,
      'diamond'
    );

    this.shockwaves.push({
      x: enemy.x,
      y: enemy.y,
      radius: enemy.radius * 0.5,
      maxRadius: enemy.isBoss ? 250 : heavy ? 96 : 46,
      color,
      life: enemy.isBoss ? 0.58 : 0.24,
      maxLife: enemy.isBoss ? 0.58 : 0.24,
      lineWidth: enemy.isBoss ? 5 : 2.4
    });

    this.energy += enemy.energyReward;

    const totalBits = Math.max(1, Math.round(enemy.bitReward * this.bonuses.bitValueMult));
    this.spawnBitFountain(enemy.x, enemy.y, totalBits, enemy.isBoss ? 18 : heavy ? 5 : 2);

    if (enemy.kind === 'phage') {
      this.enemies.push(this.waveDirector.createSplitMite(enemy.x, enemy.y, this.elapsed));
      this.enemies.push(this.waveDirector.createSplitMite(enemy.x, enemy.y, this.elapsed));
    }

    if (enemy.isBoss) {
      this.bossesDefeated++;
      this.achievements.onBossDefeated();
      this.floatingText.spawn(enemy.x, enemy.y - 42, 'OMEGA DAEMON PURGED!', PALETTE.emerald, 30, true, 1.5);
    }
  }

  private spawnBitFountain(x: number, y: number, totalBits: number, maxPieces: number): void {
    const pieces = Math.min(maxPieces, totalBits);
    const basePieceVal = Math.floor(totalBits / pieces);
    let remainder = totalBits - basePieceVal * pieces;

    for (let i = 0; i < pieces; i++) {
      const val = basePieceVal + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder--;
      this.spawnDataBit(x, y, val, 2.5);
    }
  }

  private spawnDataBit(x: number, y: number, value: number, energyValue: number): void {
    const angle = Math.random() * Math.PI * 2;
    const speed = randRange(75, 220);
    const color =
      value >= 10 ? PALETTE.magenta : value >= 4 ? PALETTE.amber : PALETTE.emerald;
    const radius = value >= 10 ? 10 : value >= 4 ? 8 : 6.5;

    this.dataBits.push({
      id: this.nextBitId++,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      value,
      energyValue,
      color,
      radius,
      life: 18,
      maxLife: 18,
      magnetized: false,
      spin: Math.random() * Math.PI * 2
    });
  }

  private updateEnemies(dt: number): void {
    const core = this.grid.getCore();

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);
      if (e.resonanceTimer > 0) e.resonanceTimer = Math.max(0, e.resonanceTimer - dt);
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer <= 0) e.slowFactor = 1;
      }
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        continue;
      }

      if (e.isBoss) {
        this.updateOmegaBossBehavior(e, core, dt);
        continue;
      }

      const dx = core.x - e.x;
      const dy = core.y - e.y;
      const d = Math.hypot(dx, dy);

      if (d <= e.radius + 36) {
        this.applyCoreDamage(e.coreDamage);
        this.enemies.splice(i, 1);
        continue;
      }

      const nx = dx / d;
      const ny = dy / d;
      let moveSpeed = e.speed * e.slowFactor;
      if (e.kind === 'phage' && d < 280) moveSpeed *= 1.28;

      e.wobblePhase += dt * (e.kind === 'worm' ? 6.5 : e.kind === 'minibug' ? 11 : 3.2);

      let perpOffset = 0;
      if (e.kind === 'worm') {
        perpOffset = Math.sin(e.wobblePhase) * 72;
      } else if (e.kind === 'minibug') {
        perpOffset = Math.sin(e.wobblePhase) * 42;
      }

      e.vx = nx * moveSpeed - ny * perpOffset;
      e.vy = ny * moveSpeed + nx * perpOffset;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.angle = Math.atan2(e.vy, e.vx);
    }
  }

  private updateOmegaBossBehavior(boss: Enemy, core: GridNode, dt: number): void {
    const targetOrbit = boss.bossPhase === 1 ? 355 : boss.bossPhase === 2 ? 310 : 255;
    const dx = boss.x - core.x;
    const dy = boss.y - core.y;
    const curDist = Math.max(1, Math.hypot(dx, dy));

    if (curDist > targetOrbit + 14) {
      // Approach smoothly into combat orbit
      const nx = -dx / curDist;
      const ny = -dy / curDist;
      boss.vx = nx * boss.speed * 1.45;
      boss.vy = ny * boss.speed * 1.45;
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;
      boss.bossOrbitAngle = Math.atan2(boss.y - core.y, boss.x - core.x);
    } else {
      // Menacing circular siege orbit around the Core
      const angSpeed =
        (boss.bossPhase === 1 ? 0.34 : boss.bossPhase === 2 ? 0.52 : 0.72) * boss.bossOrbitDir;
      boss.bossOrbitAngle += angSpeed * dt * boss.slowFactor;
      const desiredX = core.x + Math.cos(boss.bossOrbitAngle) * targetOrbit;
      const desiredY = core.y + Math.sin(boss.bossOrbitAngle) * targetOrbit * 0.76;
      boss.vx = (desiredX - boss.x) * 4.5;
      boss.vy = (desiredY - boss.y) * 4.5;
      boss.x += boss.vx * dt;
      boss.y += boss.vy * dt;
    }

    boss.angle = Math.atan2(core.y - boss.y, core.x - boss.x);
    boss.bossActionTimer -= dt;

    if (boss.bossActionTimer <= 0) {
      const aimToCore = Math.atan2(core.y - boss.y, core.x - boss.x);

      if (boss.bossPhase === 1) {
        boss.bossActionTimer = 2.6;
        this.spawnBossBolt(boss.x, boss.y, aimToCore, 230, 8);
      } else if (boss.bossPhase === 2) {
        boss.bossActionTimer = 3.1;
        this.spawnBossBolt(boss.x, boss.y, aimToCore - 0.14, 245, 8);
        this.spawnBossBolt(boss.x, boss.y, aimToCore + 0.14, 245, 8);
        for (let k = 0; k < 4; k++) {
          this.enemies.push(this.waveDirector.createBossSwarmBug(boss.x, boss.y, this.elapsed));
        }
      } else {
        boss.bossActionTimer = 2.3;
        for (let s = -1; s <= 1; s++) {
          this.spawnBossBolt(boss.x, boss.y, aimToCore + s * 0.18, 275, 9);
        }
        for (let k = 0; k < 3; k++) {
          this.enemies.push(this.waveDirector.createBossSwarmBug(boss.x, boss.y, this.elapsed));
        }
      }
      this.sound.playPulse(true);
    }
  }

  private spawnBossBolt(x: number, y: number, angle: number, speed: number, damage: number): void {
    this.bossBolts.push({
      x: x + Math.cos(angle) * 46,
      y: y + Math.sin(angle) * 46,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage,
      radius: 9,
      life: 4.0
    });
  }

  private applyCoreDamage(amount: number): void {
    const core = this.grid.getCore();
    this.coreHp = Math.max(0, this.coreHp - amount);
    this.sound.playCoreHit();
    this.camera.triggerCoreHitFlash();

    this.floatingText.spawn(core.x, core.y - 52, `-${amount} CORE`, PALETTE.crimson, 24, true, 1.0);
    this.particles.emitBurst(core.x, core.y, PALETTE.crimson, 26, 120, 360, 3, 6.5, 'spark');
    this.shockwaves.push({
      x: core.x,
      y: core.y,
      radius: 36,
      maxRadius: 210,
      color: PALETTE.crimson,
      life: 0.42,
      maxLife: 0.42,
      lineWidth: 4
    });

    if (this.bonuses.coreNovaDamage > 0) {
      this.triggerCoreEmpWave(360, this.bonuses.coreNovaDamage);
    }
  }

  private updateDataBits(dt: number): void {
    const magnetR = this.bonuses.magnetRadius;
    const magnetRSq = magnetR * magnetR;
    const pullSpeed = this.bonuses.magnetPullSpeed;
    const dragPow = Math.pow(0.9, dt * 60);

    for (let i = this.dataBits.length - 1; i >= 0; i--) {
      const bit = this.dataBits[i];
      bit.life -= dt;
      bit.spin += dt * 4.2;

      if (bit.life <= 0) {
        this.dataBits.splice(i, 1);
        continue;
      }

      const dx = this.pointerX - bit.x;
      const dy = this.pointerY - bit.y;
      const dSq = dx * dx + dy * dy;

      if (dSq <= magnetRSq || bit.magnetized) {
        bit.magnetized = true;
        const d = Math.max(1, Math.sqrt(dSq));
        const accel = pullSpeed * (1.25 + (1 - Math.min(1, d / magnetR)) * 1.4);
        bit.vx += (dx / d) * accel * dt * 6.5;
        bit.vy += (dy / d) * accel * dt * 6.5;
        const spd = Math.hypot(bit.vx, bit.vy);
        const maxSpd = pullSpeed * 1.65;
        if (spd > maxSpd) {
          bit.vx = (bit.vx / spd) * maxSpd;
          bit.vy = (bit.vy / spd) * maxSpd;
        }
      } else {
        bit.vx *= dragPow;
        bit.vy *= dragPow;
      }

      bit.x = clamp(bit.x + bit.vx * dt, 24, VIRTUAL_WIDTH - 24);
      bit.y = clamp(bit.y + bit.vy * dt, 96, DOCK_TOP_Y - 14);

      if (distSq(bit.x, bit.y, this.pointerX, this.pointerY) <= 26 * 26) {
        this.collectDataBitAt(i, this.pointerX, this.pointerY);
      }
    }
  }

  private collectDataBitAt(index: number, fx: number, fy: number): void {
    const bit = this.dataBits[index];
    this.bitsCollected += bit.value;
    this.energy += bit.energyValue;
    this.achievements.onBitsCollected(bit.value);
    this.sound.playPickup();
    this.particles.emitBurst(bit.x, bit.y, bit.color, 6, 40, 140, 2, 3.8, 'diamond');
    this.floatingText.spawn(
      bit.x,
      bit.y - 10,
      `+${bit.value} ◆`,
      bit.color,
      bit.value >= 5 ? 19 : 15,
      false,
      0.62
    );

    // SYNERGY 9: Bit Volatility — collecting a Data Bit fires an emerald shard at nearest enemy!
    if (this.bonuses.bitVolatilityDamage > 0 && this.enemies.length > 0) {
      const target = this.findNearestEnemy(fx, fy, -1);
      if (target) {
        const ang = Math.atan2(target.y - fy, target.x - fx);
        this.projectiles.push({
          id: this.nextProjectileId++,
          x: fx,
          y: fy,
          prevX: fx,
          prevY: fy,
          vx: Math.cos(ang) * 1040,
          vy: Math.sin(ang) * 1040,
          damage: this.bonuses.bitVolatilityDamage * this.bonuses.damageMult,
          isCrit: false,
          color: PALETTE.lime,
          radius: 5.5,
          life: 1.1,
          chainRemaining: 0,
          pierceRemaining: 1,
          sourceNodeId: this.grid.coreId,
          overcharged: false,
          refracted: true,
          visitedNodeIds: [],
          hitEnemyIds: []
        });
      }
    }

    this.dataBits.splice(index, 1);
  }

  private updateVisualEffects(dt: number): void {
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) this.lightningArcs.splice(i, 1);
    }

    for (let i = this.hyperbeams.length - 1; i >= 0; i--) {
      this.hyperbeams[i].life -= dt;
      if (this.hyperbeams[i].life <= 0) this.hyperbeams.splice(i, 1);
    }

    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      sw.radius = sw.maxRadius * (1 - (1 - p) * (1 - p));
    }
  }

  public buildSummary(victory: boolean): RunSummary {
    const victoryBonusBits = victory ? Math.round(50 + this.bitsCollected * 0.3) : 0;
    const totalBitsEarned = this.bitsCollected + victoryBonusBits;
    const avgDps = this.elapsed > 0.5 ? this.totalDamageDealt / this.elapsed : 0;

    return {
      victory,
      timeSurvived: this.elapsed,
      enemiesPurged: this.enemiesPurged,
      miniBugsPurged: this.miniBugsPurged,
      elitesPurged: this.elitesPurged,
      bossesDefeated: this.bossesDefeated,
      bossPhaseReached: this.bossPhaseReached,
      critsLanded: this.critsLanded,
      totalShotsHit: this.totalShotsHit,
      totalDamageDealt: this.totalDamageDealt,
      peakDps: Math.round(this.peakDps),
      averageDps: Math.round(avgDps),
      highestHit: this.highestHit,
      damageBreakdown: { ...this.damageBreakdown },
      bitsCollected: this.bitsCollected,
      victoryBonusBits,
      totalBitsEarned,
      peakPoweredNodes: this.peakPoweredNodes,
      runNumber: this.saveManager.getData().stats.runsPlayed
    };
  }

  private completeRun(victory: boolean): void {
    if (this.finished) return;
    this.finished = true;

    if (victory && this.dataBits.length > 0) {
      let leftover = 0;
      for (let i = 0; i < this.dataBits.length; i++) {
        leftover += this.dataBits[i].value;
      }
      this.bitsCollected += leftover;
      this.achievements.onBitsCollected(leftover);
      this.dataBits.length = 0;
    }

    const victoryBonusBits = victory ? Math.round(50 + this.bitsCollected * 0.3) : 0;
    const totalBitsEarned = this.bitsCollected + victoryBonusBits;

    const save = this.saveManager.getData();
    save.dataBits += totalBitsEarned;
    save.stats.runsPlayed += 1;
    if (victory) {
      save.stats.runsWon += 1;
      this.achievements.onRunVictory();
    }
    if (victoryBonusBits > 0) {
      this.achievements.onBitsCollected(victoryBonusBits);
    }
    save.stats.totalKills += this.enemiesPurged;
    save.stats.bestSurvivalSeconds = Math.max(save.stats.bestSurvivalSeconds, this.elapsed);

    void this.saveManager.save();
    this.sound.playGameOver(victory);

    this.onRunEnded(this.buildSummary(victory));
  }

  // =========================================================================
  // INTERACTION HANDLERS (DRAG & DROP, QUICK-BUILD 1-4, WIRING, OVERCLOCK)
  // =========================================================================

  public handlePointerMove(x: number, y: number): void {
    this.pointerX = x;
    this.pointerY = y;
    this.hoverCell = this.grid.worldToCell(x, y);

    // Track dock hover for smooth projected-stat tooltips
    this.hoverDockKind = null;
    for (let i = 0; i < this.dockCards.length; i++) {
      const c = this.dockCards[i];
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
        this.hoverDockKind = c.kind;
        break;
      }
    }

    const nodeUnder = this.grid.getNodeAtWorld(x, y, 42);
    this.hoverNodeId = nodeUnder ? nodeUnder.id : null;
    this.hoverWireId = nodeUnder ? null : (this.grid.findWireAtWorld(x, y, 13)?.id ?? null);

    if (this.draggingNode) {
      this.draggingNode.x = x;
      this.draggingNode.y = y;
      this.draggingNode.hoverCell = this.hoverCell;
      this.draggingNode.canPlace = Boolean(
        this.hoverCell &&
          this.grid.canPlaceAt(this.hoverCell.col, this.hoverCell.row) &&
          this.energy >= NODE_BLUEPRINTS[this.draggingNode.kind].cost
      );
      return;
    }

    if (
      !this.draggingWire &&
      this.pointerDownNodeId &&
      Math.hypot(x - this.pointerDownPos.x, y - this.pointerDownPos.y) >= 10
    ) {
      this.draggingWire = {
        sourceNodeId: this.pointerDownNodeId,
        currentX: x,
        currentY: y,
        hoverTargetId: null,
        validation: null
      };
      this.clickWireSourceId = null;
    }

    if (this.draggingWire) {
      this.draggingWire.currentX = x;
      this.draggingWire.currentY = y;
      const target = this.grid.getNodeAtWorld(x, y, 46);
      if (target && target.id !== this.draggingWire.sourceNodeId) {
        this.draggingWire.hoverTargetId = target.id;
        this.draggingWire.validation = this.grid.validateWire(
          this.draggingWire.sourceNodeId,
          target.id,
          this.bonuses
        );
      } else {
        this.draggingWire.hoverTargetId = null;
        this.draggingWire.validation = null;
      }
    }
  }

  public handlePointerDown(x: number, y: number): void {
    if (this.finished) return;
    this.pointerX = x;
    this.pointerY = y;
    this.pointerDownPos = { x, y };
    this.pointerDownNodeId = null;

    for (let i = 0; i < this.inspectorButtons.length; i++) {
      const btn = this.inspectorButtons[i];
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        this.triggerInspectorAction(btn.action);
        return;
      }
    }

    for (let i = 0; i < this.dockCards.length; i++) {
      const card = this.dockCards[i];
      if (x >= card.x && x <= card.x + card.w && y >= card.y && y <= card.y + card.h) {
        const bp = NODE_BLUEPRINTS[card.kind];
        if (this.energy < bp.cost) {
          this.sound.playError();
          this.showStatusHint(`NEED ${bp.cost}⚡ ENERGY TO DEPLOY ${bp.name}`, 1.8);
          return;
        }
        this.sound.playClick();
        this.clickWireSourceId = null;
        this.draggingNode = {
          kind: card.kind,
          x,
          y,
          hoverCell: null,
          canPlace: false,
          fromDockDrag: true
        };
        return;
      }
    }

    if (this.draggingNode && !this.draggingNode.fromDockDrag) {
      const placed = this.tryFinalizeNodePlacement(x, y);
      if (placed) {
        this.draggingNode = null;
      } else if (y < DOCK_TOP_Y) {
        this.sound.playError();
        this.draggingNode = null;
      }
      return;
    }

    const clickedNode = this.grid.getNodeAtWorld(x, y, 42);
    if (clickedNode) {
      if (this.clickWireSourceId && this.clickWireSourceId !== clickedNode.id) {
        this.attemptConnectWire(this.clickWireSourceId, clickedNode.id);
        this.clickWireSourceId = null;
        return;
      }

      this.pointerDownNodeId = clickedNode.id;
      this.selectedNodeId = clickedNode.id;
      this.sound.playClick();
      this.rebuildInspectorButtons();
      return;
    }

    this.selectedNodeId = null;
    this.clickWireSourceId = null;
    this.rebuildInspectorButtons();
  }

  public handlePointerUp(x: number, y: number): void {
    if (this.finished) return;
    this.pointerX = x;
    this.pointerY = y;

    if (this.draggingNode && this.draggingNode.fromDockDrag) {
      const moved = Math.hypot(x - this.pointerDownPos.x, y - this.pointerDownPos.y);
      if (moved < 14 && y >= DOCK_TOP_Y) {
        this.draggingNode.fromDockDrag = false;
        this.showStatusHint(
          `CLICK ANY EMPTY GRID CELL TO DEPLOY ${NODE_BLUEPRINTS[this.draggingNode.kind].name}`,
          2.4
        );
      } else {
        const placed = this.tryFinalizeNodePlacement(x, y);
        if (!placed && y < DOCK_TOP_Y) {
          this.sound.playError();
        }
        this.draggingNode = null;
      }
      this.pointerDownNodeId = null;
      return;
    }

    if (this.draggingWire) {
      const target = this.grid.getNodeAtWorld(x, y, 48);
      if (target && target.id !== this.draggingWire.sourceNodeId) {
        this.attemptConnectWire(this.draggingWire.sourceNodeId, target.id);
      }
      this.draggingWire = null;
      this.pointerDownNodeId = null;
      return;
    }

    if (this.pointerDownNodeId === this.grid.coreId) {
      this.clickWireSourceId = this.grid.coreId;
      this.showStatusHint('CLICK AN UNPOWERED NODE TO WIRE IT TO THE CORE', 2.2);
    }

    this.pointerDownNodeId = null;
  }

  public handleRightClick(x: number, y: number): void {
    if (this.finished) return;

    if (this.draggingNode || this.draggingWire || this.clickWireSourceId) {
      this.draggingNode = null;
      this.draggingWire = null;
      this.clickWireSourceId = null;
      this.sound.playClick();
      return;
    }

    const node = this.grid.getNodeAtWorld(x, y, 40);
    if (node && node.kind !== 'core') {
      this.salvageNode(node.id);
      return;
    }

    const wire = this.grid.findWireAtWorld(x, y, 14);
    if (wire) {
      const from = this.grid.nodes.get(wire.fromId);
      const to = this.grid.nodes.get(wire.toId);
      this.grid.removeWire(wire.id);
      this.refreshPowerGraph();
      this.sound.playDisconnect();
      if (from && to) {
        this.particles.emitWireSparks(from.x, from.y, to.x, to.y, PALETTE.crimson);
      }
    }
  }

  /**
   * Keys 1-4: Quick-Build directly onto the hovered empty grid cell (or arm placement cursor if not on an empty cell).
   */
  public handleHotkey(code: string): boolean {
    if (this.finished) return false;

    const slotMap: Record<string, PlaceableNodeKind> = {
      Digit1: 'turret',
      Digit2: 'amplifier',
      Digit3: 'miner',
      Digit4: 'splitter'
    };
    const kind = slotMap[code];
    if (kind) {
      const bp = NODE_BLUEPRINTS[kind];
      if (this.energy < bp.cost) {
        this.sound.playError();
        this.showStatusHint(`NEED ${bp.cost}⚡ ENERGY FOR ${bp.name}`, 1.6);
        return true;
      }

      // Instant Quick-Build when hovering an empty buildable grid tile!
      if (this.hoverCell && this.grid.canPlaceAt(this.hoverCell.col, this.hoverCell.row)) {
        this.clickWireSourceId = null;
        this.draggingNode = null;
        this.deployNodeAtCell(kind, this.hoverCell.col, this.hoverCell.row);
        return true;
      }

      // Otherwise arm blueprint on cursor for click-to-place
      this.sound.playClick();
      this.clickWireSourceId = null;
      this.draggingNode = {
        kind,
        x: this.pointerX,
        y: this.pointerY,
        hoverCell: this.hoverCell,
        canPlace: false,
        fromDockDrag: false
      };
      this.showStatusHint(`ARMED ${bp.name} — CLICK EMPTY GRID TILE TO BUILD`, 2.0);
      return true;
    }

    if (code === 'KeyE' && this.selectedNodeId) {
      this.triggerInspectorAction('overclock');
      return true;
    }
    if (code === 'KeyR' && this.selectedNodeId) {
      this.triggerInspectorAction('salvage');
      return true;
    }
    if (code === 'Escape') {
      if (this.draggingNode || this.draggingWire || this.clickWireSourceId) {
        this.draggingNode = null;
        this.draggingWire = null;
        this.clickWireSourceId = null;
        this.sound.playClick();
        return true;
      }
    }

    return false;
  }

  private tryFinalizeNodePlacement(x: number, y: number): boolean {
    if (!this.draggingNode) return false;
    const cell = this.grid.worldToCell(x, y);
    if (!cell || !this.grid.canPlaceAt(cell.col, cell.row)) return false;
    return this.deployNodeAtCell(this.draggingNode.kind, cell.col, cell.row);
  }

  private deployNodeAtCell(kind: PlaceableNodeKind, col: number, row: number): boolean {
    const bp = NODE_BLUEPRINTS[kind];
    if (this.energy < bp.cost) {
      this.showStatusHint(`NEED ${bp.cost}⚡ ENERGY`, 1.5);
      return false;
    }

    const placed = this.grid.placeNode(kind, col, row);
    if (!placed) return false;

    this.energy -= bp.cost;
    this.selectedNodeId = placed.id;
    this.sound.playPlace();
    this.particles.emitBurst(placed.x, placed.y, bp.color, 14, 55, 190, 2.5, 4.5, 'square');
    this.floatingText.spawn(placed.x, placed.y - 26, `-${bp.cost}⚡`, bp.color, 16, false, 0.72);
    this.refreshPowerGraph();
    this.rebuildInspectorButtons();

    if (!this.saveManager.getData().tutorialWiredOnce) {
      this.showStatusHint('DRAG A WIRE FROM THE CPU CORE TO THIS NODE TO POWER IT UP!', 4.2);
    }

    return true;
  }

  private attemptConnectWire(sourceId: string, targetId: string): void {
    const result = this.grid.addWire(sourceId, targetId, this.bonuses);
    if (!result.wire) {
      this.sound.playError();
      this.showStatusHint(result.reason ?? 'CANNOT CONNECT WIRE', 1.7);
      return;
    }

    const from = this.grid.nodes.get(result.wire.fromId);
    const to = this.grid.nodes.get(result.wire.toId);
    this.refreshPowerGraph();
    this.sound.playConnect();

    const save = this.saveManager.getData();
    if (!save.tutorialWiredOnce) {
      save.tutorialWiredOnce = true;
      void this.saveManager.save();
    }
    this.achievements.onFirstWireConnected();

    if (from && to) {
      const wireColor = result.wire.active ? PALETTE.cyan : PALETTE.amber;
      this.particles.emitWireSparks(from.x, from.y, to.x, to.y, wireColor);
      if (to.powered) {
        this.shockwaves.push({
          x: to.x,
          y: to.y,
          radius: 14,
          maxRadius: 56,
          color: PALETTE.cyan,
          life: 0.28,
          maxLife: 0.28,
          lineWidth: 2.5
        });
        this.floatingText.spawn(to.x, to.y - 30, 'ONLINE', PALETTE.emerald, 15, false, 0.7);
      }
    }
  }

  private triggerInspectorAction(action: 'overclock' | 'cutWires' | 'salvage'): void {
    if (!this.selectedNodeId) return;
    const node = this.grid.nodes.get(this.selectedNodeId);
    if (!node || node.kind === 'core') return;

    if (action === 'overclock') {
      if (node.tier === 3) return;
      const cost = this.getOverclockCost(node);
      if (this.energy < cost) {
        this.sound.playError();
        this.showStatusHint(`NEED ${cost}⚡ TO OVERCLOCK`, 1.5);
        return;
      }
      this.energy -= cost;
      node.tier = (node.tier + 1) as 2 | 3;
      this.refreshPowerGraph();
      this.sound.playUpgrade();
      this.camera.addShake(0.18);
      this.achievements.onNodeUpgraded(node.tier);

      const bp = NODE_BLUEPRINTS[node.kind];
      this.particles.emitBurst(node.x, node.y, PALETTE.amber, 22, 80, 260, 2.8, 5.5, 'diamond');
      this.shockwaves.push({
        x: node.x,
        y: node.y,
        radius: 14,
        maxRadius: 72,
        color: bp.color,
        life: 0.34,
        maxLife: 0.34,
        lineWidth: 3
      });
      this.floatingText.spawn(
        node.x,
        node.y - 34,
        `MK.${node.tier === 2 ? 'II' : 'III'}!`,
        PALETTE.amber,
        22,
        true,
        0.95
      );
      this.rebuildInspectorButtons();
    } else if (action === 'cutWires') {
      const removed = this.grid.removeWiresForNode(node.id);
      if (removed > 0) {
        this.refreshPowerGraph();
        this.sound.playDisconnect();
        this.particles.emitBurst(node.x, node.y, PALETTE.crimson, 12, 50, 160, 2, 4, 'spark');
      }
    } else if (action === 'salvage') {
      this.salvageNode(node.id);
    }
  }

  private salvageNode(nodeId: string): void {
    const node = this.grid.nodes.get(nodeId);
    if (!node || node.kind === 'core') return;

    const refund = this.getSalvageRefund(node);
    this.grid.removeNode(nodeId);
    this.energy += refund;
    if (this.selectedNodeId === nodeId) {
      this.selectedNodeId = null;
    }

    this.refreshPowerGraph();
    this.sound.playDisconnect();
    this.particles.emitBurst(node.x, node.y, PALETTE.amber, 16, 60, 200, 2.5, 4.5, 'square');
    this.floatingText.spawn(node.x, node.y - 20, `+${refund}⚡`, PALETTE.amber, 18, false, 0.78);
    this.rebuildInspectorButtons();
  }

  private refreshPowerGraph(): void {
    this.poweredNodeCount = this.grid.recalculateNetwork(this.bonuses);
    if (this.poweredNodeCount > this.peakPoweredNodes) {
      this.peakPoweredNodes = this.poweredNodeCount;
    }
    this.syncHarvesterDrones();
    this.achievements.onPoweredNodeCountChanged(this.poweredNodeCount);
  }

  private rebuildInspectorButtons(): void {
    this.inspectorButtons = [];
    if (!this.selectedNodeId) return;
    const node = this.grid.nodes.get(this.selectedNodeId);
    if (!node || node.kind === 'core') return;

    const baseX = 1138;
    const btnY = DOCK_TOP_Y + 72;
    const btnH = 44;

    const overclockCost = this.getOverclockCost(node);
    const canOverclock = node.tier < 3 && this.energy >= overclockCost;
    const overclockLabel = node.tier === 3 ? 'MAX MK.III' : `OVERCLOCK [E] ${overclockCost}⚡`;

    this.inspectorButtons.push({
      action: 'overclock',
      label: overclockLabel,
      x: baseX,
      y: btnY,
      w: 298,
      h: btnH,
      enabled: canOverclock,
      color: PALETTE.amber
    });

    this.inspectorButtons.push({
      action: 'cutWires',
      label: 'CUT WIRES',
      x: baseX + 312,
      y: btnY,
      w: 175,
      h: btnH,
      enabled: true,
      color: PALETTE.cyan
    });

    this.inspectorButtons.push({
      action: 'salvage',
      label: `SALVAGE [R] +${this.getSalvageRefund(node)}⚡`,
      x: baseX + 501,
      y: btnY,
      w: 232,
      h: btnH,
      enabled: true,
      color: PALETTE.crimson
    });
  }

  private findNearestEnemy(x: number, y: number, excludeId: number): Enemy | null {
    let best: Enemy | null = null;
    let bestSq = Infinity;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.hp <= 0 || e.id === excludeId) continue;
      const d = distSq(x, y, e.x, e.y);
      if (d < bestSq) {
        bestSq = d;
        best = e;
      }
    }
    return best;
  }

  private buildJaggedPath(x1: number, y1: number, x2: number, y2: number, segments: number) {
    const pts = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;

    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const jitter = (Math.random() - 0.5) * Math.min(34, len * 0.22);
      pts.push({
        x: x1 + dx * t + nx * jitter,
        y: y1 + dy * t + ny * jitter
      });
    }
    pts.push({ x: x2, y: y2 });
    return pts;
  }

  public getEnemyColor(kind: Enemy['kind']): string {
    switch (kind) {
      case 'glitch':
        return PALETTE.crimson;
      case 'minibug':
        return PALETTE.lime;
      case 'trojan':
        return PALETTE.orange;
      case 'worm':
        return '#ff4fd8';
      case 'phage':
        return PALETTE.violet;
      case 'elite':
        return '#ffb800';
      case 'omega_boss':
        return '#ff1754';
    }
  }
}
