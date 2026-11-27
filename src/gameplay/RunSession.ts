import {
  CORE_BASE_STATS,
  DOCK_TOP_Y,
  NODE_BLUEPRINTS,
  NODE_ORDER,
  OVERCLOCK_BASE_COSTS,
  PALETTE,
  RUN_DURATION_SECONDS,
  VIRTUAL_WIDTH
} from '../config/constants';
import { computeMetaBonuses } from '../config/upgrades';
import { clamp, dist, distSq, randRange } from '../core/MathUtils';
import type { SoundManager } from '../audio/SoundManager';
import type { AchievementManager } from '../core/AchievementManager';
import type { SaveManager } from '../core/SaveManager';
import type { CameraShake } from '../effects/CameraShake';
import type { FloatingTextPool } from '../effects/FloatingTextPool';
import type { ParticlePool } from '../effects/ParticlePool';
import type {
  ComputedMetaBonuses,
  DataBit,
  Enemy,
  GridCoord,
  GridNode,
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
 * Complete delta-time gameplay simulation for a single 3-minute NEON OVERCLOCK run.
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
  public enemiesPurged = 0;
  public bossesDefeated = 0;
  public critsLanded = 0;
  public passiveBitCarry = 0;

  public enemies: Enemy[] = [];
  public projectiles: Projectile[] = [];
  public lightningArcs: LightningArc[] = [];
  public dataBits: DataBit[] = [];
  public shockwaves: ShockwaveRing[] = [];

  public pointerX = VIRTUAL_WIDTH * 0.5;
  public pointerY = 520;
  public hoverCell: GridCoord | null = null;
  public hoverNodeId: string | null = null;
  public hoverWireId: string | null = null;
  public selectedNodeId: string | null = null;

  public draggingNode: NodeDragState | null = null;
  public draggingWire: WireDragState | null = null;
  public clickWireSourceId: string | null = null;

  public bossBannerText = '';
  public bossBannerTimer = 0;
  public statusHintText = '';
  public statusHintTimer = 0;
  public finished = false;

  public readonly dockCards: DockCardRect[] = [];
  public inspectorButtons: InspectorButtonRect[] = [];

  private nextProjectileId = 1;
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
    this.bossesDefeated = 0;
    this.critsLanded = 0;
    this.passiveBitCarry = 0;

    this.enemies = [];
    this.projectiles = [];
    this.lightningArcs = [];
    this.dataBits = [];
    this.shockwaves = [];

    this.selectedNodeId = null;
    this.draggingNode = null;
    this.draggingWire = null;
    this.clickWireSourceId = null;
    this.hoverNodeId = null;
    this.hoverWireId = null;
    this.pointerDownNodeId = null;
    this.bossBannerText = '';
    this.bossBannerTimer = 0;
    this.statusHintText = 'DRAG NODES ONTO THE GRID, THEN DRAG WIRES FROM CORE TO POWER THEM';
    this.statusHintTimer = 6.5;
    this.finished = false;
    this.rebuildInspectorButtons();
  }

  public getOverclockCost(node: GridNode): number {
    if (node.kind === 'core' || node.tier === 3) return 0;
    const base = OVERCLOCK_BASE_COSTS[node.tier];
    return Math.max(25, Math.round(base * (1 - this.bonuses.overclockDiscount)));
  }

  public getSalvageRefund(node: GridNode): number {
    if (node.kind === 'core') return 0;
    let totalInvested = NODE_BLUEPRINTS[node.kind].cost;
    if (node.tier >= 2) totalInvested += Math.round(OVERCLOCK_BASE_COSTS[1] * (1 - this.bonuses.overclockDiscount));
    if (node.tier >= 3) totalInvested += Math.round(OVERCLOCK_BASE_COSTS[2] * (1 - this.bonuses.overclockDiscount));
    return Math.round(totalInvested * 0.75);
  }

  public showStatusHint(text: string, duration = 2.0): void {
    this.statusHintText = text;
    this.statusHintTimer = duration;
  }

  public update(dt: number): void {
    if (this.finished) return;

    this.elapsed += dt;
    this.timeRemaining = Math.max(0, RUN_DURATION_SECONDS - this.elapsed);

    if (this.bossBannerTimer > 0) this.bossBannerTimer = Math.max(0, this.bossBannerTimer - dt);
    if (this.statusHintTimer > 0) this.statusHintTimer = Math.max(0, this.statusHintTimer - dt);

    // Passive Core Watts + Meta Crypto Daemon income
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

    // Wave spawning
    const waveEvent = this.waveDirector.update(dt, this.elapsed);
    for (let i = 0; i < waveEvent.enemies.length; i++) {
      this.enemies.push(waveEvent.enemies[i]);
    }
    if (waveEvent.bossBanner) {
      this.bossBannerText = waveEvent.bossBanner;
      this.bossBannerTimer = 3.8;
      this.sound.playEmp();
      this.camera.addShake(0.32);
    }

    this.updateWires(dt);
    this.updateNodes(dt);
    this.updateProjectiles(dt);
    this.updateEnemies(dt);
    this.updateDataBits(dt);
    this.updateVisualEffects(dt);
    this.rebuildInspectorButtons();

    // Check Run End conditions
    if (this.coreHp <= 0) {
      this.coreHp = 0;
      this.completeRun(false);
    } else if (this.timeRemaining <= 0) {
      this.completeRun(true);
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
      } else if (node.kind === 'miner') {
        this.updateMiner(node, dt);
      } else if (node.kind === 'splitter') {
        this.updateSplitter(node, dt);
      }
    }
  }

  private updateCoreDefense(core: GridNode, dt: number): void {
    core.cooldown -= dt;
    if (core.cooldown > 0) return;

    const target = this.findTargetInRange(core.x, core.y, CORE_BASE_STATS.range);
    if (!target) {
      core.cooldown = 0.08;
      return;
    }

    const angle = Math.atan2(target.y - core.y, target.x - core.x);
    core.angle = angle;
    core.recoil = 1;
    core.cooldown = CORE_BASE_STATS.fireInterval / this.bonuses.fireRateMult;

    const dmg = CORE_BASE_STATS.damage * this.bonuses.damageMult;
    this.fireProjectile(core, angle, dmg, PALETTE.cyan, 820, false, 0);
    this.sound.playPulse(false);
  }

  private updateTurret(node: GridNode, dt: number): void {
    const tierRangeBonus = (node.tier - 1) * 42;
    const range = NODE_BLUEPRINTS.turret.range + tierRangeBonus;
    const target = this.findTargetInRange(node.x, node.y, range);

    if (target) {
      const desiredAngle = Math.atan2(target.y - node.y, target.x - node.x);
      // Smooth turret tracking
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

    this.fireProjectile(node, aimAngle, finalDmg, color, 960, isCrit, this.bonuses.chainJumps);

    // Splitter linked multishot synergy!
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
          Math.max(0, this.bonuses.chainJumps - 1)
        );
      }
    }

    this.sound.playPulse(isCrit);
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

    // Hit up to 2 + tier enemies with EMP slow arcs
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
      enemy.slowFactor = 0.62;
      this.lightningArcs.push({
        points: this.buildJaggedPath(node.x, node.y, enemy.x, enemy.y, 4),
        color: PALETTE.magenta,
        life: 0.2,
        maxLife: 0.2,
        width: 2.4
      });
      this.damageEnemy(enemy, empDmg, false, node.id, PALETTE.magenta);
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
    chainRemaining: number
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
      life: 1.4,
      chainRemaining,
      pierceRemaining: 0,
      sourceNodeId: node.id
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

      // Prioritize enemy closest to the CPU Core
      const dCore = distSq(e.x, e.y, core.x, core.y);
      if (dCore < bestCoreDistSq) {
        bestCoreDistSq = dCore;
        best = e;
      }
    }
    return best;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      if (p.life <= 0 || p.x < -80 || p.x > VIRTUAL_WIDTH + 80 || p.y < -80 || p.y > 1160) {
        this.projectiles.splice(i, 1);
        continue;
      }

      let hitEnemy: Enemy | null = null;
      for (let j = 0; j < this.enemies.length; j++) {
        const e = this.enemies[j];
        if (e.hp <= 0) continue;
        const hitR = e.radius + p.radius;
        if (distSq(p.x, p.y, e.x, e.y) <= hitR * hitR) {
          hitEnemy = e;
          break;
        }
      }

      if (hitEnemy) {
        this.damageEnemy(hitEnemy, p.damage, p.isCrit, p.sourceNodeId, p.color);

        if (p.chainRemaining > 0) {
          this.triggerChainLightning(
            hitEnemy,
            p.damage * this.bonuses.chainDamageRatio,
            p.chainRemaining,
            p.sourceNodeId
          );
        }

        this.projectiles.splice(i, 1);
      }
    }
  }

  private triggerChainLightning(
    initialEnemy: Enemy,
    jumpDamage: number,
    jumps: number,
    sourceNodeId: string
  ): void {
    const visited = new Set<number>([initialEnemy.id]);
    let current = initialEnemy;
    let totalJumpsDone = 0;

    for (let step = 0; step < jumps; step++) {
      let nextTarget: Enemy | null = null;
      let bestD = 230 * 230;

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
        color: '#6df8ff',
        life: 0.17,
        maxLife: 0.17,
        width: 2.6
      });

      this.damageEnemy(nextTarget, jumpDamage, false, sourceNodeId, '#6df8ff');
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
    hitColor: string
  ): void {
    if (enemy.hp <= 0) return;

    const dmg = Math.max(1, Math.round(amount));
    enemy.hp -= dmg;
    enemy.flashTimer = isCrit ? 0.11 : 0.05;

    const srcNode = this.grid.nodes.get(sourceNodeId);
    if (srcNode) srcNode.totalDamage += dmg;

    if (isCrit) {
      this.critsLanded++;
      this.camera.triggerCritHitStop(0.028);
      this.sound.playCrit();
      this.particles.emitBurst(enemy.x, enemy.y, PALETTE.amber, 14, 90, 320, 3, 6, 'spark');
      this.particles.emitBurst(enemy.x, enemy.y, PALETTE.white, 6, 70, 220, 2.5, 4.5, 'diamond');
      this.floatingText.spawn(enemy.x, enemy.y - enemy.radius - 6, `${dmg}!`, PALETTE.amber, 24, true, 0.9);
    } else {
      this.particles.emitBurst(enemy.x, enemy.y, hitColor, 5, 50, 170, 2, 3.8, 'spark');
      this.floatingText.spawn(enemy.x, enemy.y - enemy.radius - 2, `${dmg}`, '#d8f6ff', 16, false, 0.62);
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy);
    }
  }

  private killEnemy(enemy: Enemy): void {
    this.enemiesPurged++;
    const color = this.getEnemyColor(enemy.kind);
    const heavy = enemy.isBoss || enemy.kind === 'trojan';

    this.sound.playExplosion(heavy);
    this.camera.addShake(enemy.isBoss ? 0.82 : enemy.kind === 'trojan' ? 0.34 : 0.12);

    this.particles.emitBurst(
      enemy.x,
      enemy.y,
      color,
      enemy.isBoss ? 56 : heavy ? 26 : 16,
      80,
      enemy.isBoss ? 480 : 300,
      3,
      enemy.isBoss ? 8 : 5.5,
      'spark'
    );
    this.particles.emitBurst(
      enemy.x,
      enemy.y,
      PALETTE.white,
      enemy.isBoss ? 20 : 6,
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
      maxRadius: enemy.isBoss ? 190 : heavy ? 86 : 52,
      color,
      life: enemy.isBoss ? 0.48 : 0.25,
      maxLife: enemy.isBoss ? 0.48 : 0.25,
      lineWidth: enemy.isBoss ? 4.5 : 2.5
    });

    // Grant small immediate Watts for combat momentum
    this.energy += enemy.energyReward;

    // Spawn collectible Data Bits scaled by meta Bit Compression
    const totalBits = Math.max(1, Math.round(enemy.bitReward * this.bonuses.bitValueMult));
    this.spawnBitFountain(enemy.x, enemy.y, totalBits, enemy.isBoss ? 14 : heavy ? 4 : 2);

    // Phage splits into 2 mini Bit-Mites!
    if (enemy.kind === 'phage') {
      this.enemies.push(this.waveDirector.createSplitMite(enemy.x, enemy.y, this.elapsed));
      this.enemies.push(this.waveDirector.createSplitMite(enemy.x, enemy.y, this.elapsed));
    }

    if (enemy.isBoss) {
      this.bossesDefeated++;
      this.achievements.onBossDefeated();
      this.floatingText.spawn(enemy.x, enemy.y - 36, 'DAEMON PURGED!', PALETTE.emerald, 28, true, 1.35);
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
      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer <= 0) e.slowFactor = 1;
      }

      const dx = core.x - e.x;
      const dy = core.y - e.y;
      const d = Math.hypot(dx, dy);

      if (d <= e.radius + 36) {
        this.handleEnemyCoreImpact(e);
        this.enemies.splice(i, 1);
        continue;
      }

      const nx = dx / d;
      const ny = dy / d;
      let moveSpeed = e.speed * e.slowFactor;
      if (e.kind === 'phage' && d < 280) {
        moveSpeed *= 1.28;
      }

      e.wobblePhase += dt * (e.kind === 'worm' ? 6.5 : 3.2);

      // Worm weaves sinusoidally along perpendicular vector
      let perpOffset = 0;
      if (e.kind === 'worm') {
        perpOffset = Math.sin(e.wobblePhase) * 72;
      }

      e.vx = nx * moveSpeed - ny * perpOffset;
      e.vy = ny * moveSpeed + nx * perpOffset;
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.angle = Math.atan2(e.vy, e.vx);
    }
  }

  private handleEnemyCoreImpact(enemy: Enemy): void {
    const core = this.grid.getCore();
    this.coreHp = Math.max(0, this.coreHp - enemy.coreDamage);
    this.sound.playCoreHit();
    this.camera.triggerCoreHitFlash();

    this.floatingText.spawn(
      core.x,
      core.y - 52,
      `-${enemy.coreDamage} CORE`,
      PALETTE.crimson,
      24,
      true,
      1.0
    );

    this.particles.emitBurst(core.x, core.y, PALETTE.crimson, 28, 120, 380, 3, 6.5, 'spark');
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

    // Surge Firewall meta upgrade: blast back and damage nearby enemies on Core damage!
    if (this.bonuses.coreNovaDamage > 0) {
      this.sound.playEmp();
      this.shockwaves.push({
        x: core.x,
        y: core.y,
        radius: 40,
        maxRadius: 340,
        color: PALETTE.amber,
        life: 0.45,
        maxLife: 0.45,
        lineWidth: 5
      });

      for (let i = 0; i < this.enemies.length; i++) {
        const other = this.enemies[i];
        if (other.id === enemy.id || other.hp <= 0) continue;
        const d = dist(core.x, core.y, other.x, other.y);
        if (d <= 340) {
          const push = (1 - d / 340) * 140;
          const ang = Math.atan2(other.y - core.y, other.x - core.x);
          other.x += Math.cos(ang) * push;
          other.y += Math.sin(ang) * push;
          this.damageEnemy(other, this.bonuses.coreNovaDamage, false, core.id, PALETTE.amber);
        }
      }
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
        this.dataBits.splice(i, 1);
      }
    }
  }

  private updateVisualEffects(dt: number): void {
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      this.lightningArcs[i].life -= dt;
      if (this.lightningArcs[i].life <= 0) {
        this.lightningArcs.splice(i, 1);
      }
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

  private completeRun(victory: boolean): void {
    if (this.finished) return;
    this.finished = true;

    // Auto-collect any remaining Data Bits on screen on victory
    if (victory && this.dataBits.length > 0) {
      let leftover = 0;
      for (let i = 0; i < this.dataBits.length; i++) {
        leftover += this.dataBits[i].value;
      }
      this.bitsCollected += leftover;
      this.achievements.onBitsCollected(leftover);
      this.dataBits.length = 0;
    }

    const victoryBonusBits = victory ? Math.round(35 + this.bitsCollected * 0.25) : 0;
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

    this.onRunEnded({
      victory,
      timeSurvived: this.elapsed,
      enemiesPurged: this.enemiesPurged,
      bossesDefeated: this.bossesDefeated,
      critsLanded: this.critsLanded,
      bitsCollected: this.bitsCollected,
      victoryBonusBits,
      totalBitsEarned,
      peakPoweredNodes: this.peakPoweredNodes,
      runNumber: save.stats.runsPlayed
    });
  }

  // =========================================================================
  // INTERACTION HANDLERS (DRAG & DROP, WIRING, OVERCLOCK, SALVAGE)
  // =========================================================================

  public handlePointerMove(x: number, y: number): void {
    this.pointerX = x;
    this.pointerY = y;
    this.hoverCell = this.grid.worldToCell(x, y);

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

    // Begin wire drag automatically once pointer moves >10px away from a pressed node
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

    // 1. Check Inspector action buttons first
    for (let i = 0; i < this.inspectorButtons.length; i++) {
      const btn = this.inspectorButtons[i];
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        this.triggerInspectorAction(btn.action);
        return;
      }
    }

    // 2. Check Bottom Dock node cards (supports BOTH drag-from-dock AND click-to-arm!)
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

    // 3. If currently armed in click-place mode, drop node on grid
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

    // 4. Check clicking on an existing Grid Node (starts wire drag if moved, or selects on tap)
    const clickedNode = this.grid.getNodeAtWorld(x, y, 42);
    if (clickedNode) {
      // If click-to-wire source is already active, complete wire!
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

    // Clicking empty grid space deselects
    this.selectedNodeId = null;
    this.clickWireSourceId = null;
    this.rebuildInspectorButtons();
  }

  public handlePointerUp(x: number, y: number): void {
    if (this.finished) return;
    this.pointerX = x;
    this.pointerY = y;

    // 1. Finishing drag-from-dock placement
    if (this.draggingNode && this.draggingNode.fromDockDrag) {
      const moved = Math.hypot(x - this.pointerDownPos.x, y - this.pointerDownPos.y);
      if (moved < 14 && y >= DOCK_TOP_Y) {
        // User clicked the dock card instead of dragging — keep it armed in click-to-place mode!
        this.draggingNode.fromDockDrag = false;
        this.showStatusHint(`CLICK ANY EMPTY GRID CELL TO DEPLOY ${NODE_BLUEPRINTS[this.draggingNode.kind].name}`, 2.4);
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

    // 2. Finishing wire drag
    if (this.draggingWire) {
      const target = this.grid.getNodeAtWorld(x, y, 48);
      if (target && target.id !== this.draggingWire.sourceNodeId) {
        this.attemptConnectWire(this.draggingWire.sourceNodeId, target.id);
      }
      this.draggingWire = null;
      this.pointerDownNodeId = null;
      return;
    }

    // 3. Short click on Core arms click-to-wire mode automatically for trackpad convenience
    if (this.pointerDownNodeId === this.grid.coreId) {
      this.clickWireSourceId = this.grid.coreId;
      this.showStatusHint('CLICK AN UNPOWERED NODE TO WIRE IT TO THE CORE', 2.2);
    }

    this.pointerDownNodeId = null;
  }

  public handleRightClick(x: number, y: number): void {
    if (this.finished) return;

    // Cancel active drag/arm modes first
    if (this.draggingNode || this.draggingWire || this.clickWireSourceId) {
      this.draggingNode = null;
      this.draggingWire = null;
      this.clickWireSourceId = null;
      this.sound.playClick();
      return;
    }

    // Right-click a placed node -> Salvage it
    const node = this.grid.getNodeAtWorld(x, y, 40);
    if (node && node.kind !== 'core') {
      this.salvageNode(node.id);
      return;
    }

    // Right-click a wire -> Sever wire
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
      this.sound.playClick();
      this.clickWireSourceId = null;
      this.draggingNode = {
        kind,
        x: this.pointerX,
        y: this.pointerY,
        hoverCell: this.hoverCell,
        canPlace: Boolean(this.hoverCell && this.grid.canPlaceAt(this.hoverCell.col, this.hoverCell.row)),
        fromDockDrag: false
      };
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

    const bp = NODE_BLUEPRINTS[this.draggingNode.kind];
    if (this.energy < bp.cost) {
      this.showStatusHint(`NEED ${bp.cost}⚡ ENERGY`, 1.5);
      return false;
    }

    const placed = this.grid.placeNode(this.draggingNode.kind, cell.col, cell.row);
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
      if (node.tier >= 3) return;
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
      this.floatingText.spawn(node.x, node.y - 34, `MK.${node.tier === 2 ? 'II' : 'III'}!`, PALETTE.amber, 22, true, 0.95);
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
    const overclockLabel =
      node.tier >= 3 ? 'MAX MK.III' : `OVERCLOCK [E] ${overclockCost}⚡`;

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
      case 'trojan':
        return PALETTE.orange;
      case 'worm':
        return '#ff4fd8';
      case 'phage':
        return PALETTE.violet;
      case 'daemon':
        return '#ff1f5a';
    }
  }
}
