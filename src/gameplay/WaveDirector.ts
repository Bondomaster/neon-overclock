import { DOCK_TOP_Y, HUD_TOP_HEIGHT, VIRTUAL_WIDTH } from '../config/constants';
import { randRange } from '../core/MathUtils';
import type { Enemy, EnemyKind } from '../types/game';

export interface WaveSpawnEvent {
  enemies: Enemy[];
  bossBanner?: string;
}

/**
 * Orchestrates the 3-minute (180s) escalating threat curve across 6 overclock phases
 * including two dramatic Malware Daemon Boss encounters.
 */
export class WaveDirector {
  private spawnTimer = 1.0;
  private nextEnemyId = 1;
  private midBossSpawned = false;
  private finalBossSpawned = false;
  public currentPhase = 1;
  public phaseLabel = 'PHASE 01 // PROBE';

  public reset(): void {
    this.spawnTimer = 0.85;
    this.nextEnemyId = 1;
    this.midBossSpawned = false;
    this.finalBossSpawned = false;
    this.currentPhase = 1;
    this.phaseLabel = 'PHASE 01 // PROBE';
  }

  public update(dt: number, elapsed: number): WaveSpawnEvent {
    const result: WaveSpawnEvent = { enemies: [] };
    this.updatePhase(elapsed);

    // Mid-run Malware Daemon Boss at 90s elapsed
    if (!this.midBossSpawned && elapsed >= 90) {
      this.midBossSpawned = true;
      result.enemies.push(this.createEnemy('daemon', elapsed, 1.0));
      result.bossBanner = 'WARNING // DAEMON MK.I BREACH DETECTED';
    }

    // Final climax Apex Daemon Boss at 146s elapsed
    if (!this.finalBossSpawned && elapsed >= 146) {
      this.finalBossSpawned = true;
      result.enemies.push(this.createEnemy('daemon', elapsed, 1.75));
      result.bossBanner = 'CRITICAL // APEX MALWARE DAEMON INBOUND';
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const progress = Math.min(1, elapsed / 180);
      const baseInterval = Math.max(0.32, 1.55 - progress * 1.16);
      this.spawnTimer = baseInterval * randRange(0.78, 1.18);

      // Burst size grows gently in later phases
      const burstCount = progress > 0.72 && Math.random() < 0.42 ? 2 : 1;
      for (let i = 0; i < burstCount; i++) {
        const kind = this.pickEnemyKind(elapsed);
        result.enemies.push(this.createEnemy(kind, elapsed));
      }
    }

    return result;
  }

  public createSplitMite(x: number, y: number, elapsed: number): Enemy {
    const enemy = this.createEnemy('glitch', elapsed, 0.72);
    enemy.x = x + randRange(-24, 24);
    enemy.y = y + randRange(-24, 24);
    enemy.radius = 12;
    enemy.speed *= 1.18;
    enemy.bitReward = 1;
    enemy.energyReward = 3;
    return enemy;
  }

  private updatePhase(elapsed: number): void {
    if (elapsed < 30) {
      this.currentPhase = 1;
      this.phaseLabel = 'PHASE 01 // PROBE';
    } else if (elapsed < 60) {
      this.currentPhase = 2;
      this.phaseLabel = 'PHASE 02 // TROJAN';
    } else if (elapsed < 90) {
      this.currentPhase = 3;
      this.phaseLabel = 'PHASE 03 // WORM SWARM';
    } else if (elapsed < 120) {
      this.currentPhase = 4;
      this.phaseLabel = 'PHASE 04 // DAEMON BREACH';
    } else if (elapsed < 150) {
      this.currentPhase = 5;
      this.phaseLabel = 'PHASE 05 // KERNEL FLOOD';
    } else {
      this.currentPhase = 6;
      this.phaseLabel = 'PHASE 06 // OVERCLOCK CLIMAX';
    }
  }

  private pickEnemyKind(elapsed: number): EnemyKind {
    const roll = Math.random();
    if (elapsed < 26) {
      return 'glitch';
    }
    if (elapsed < 56) {
      return roll < 0.74 ? 'glitch' : 'trojan';
    }
    if (elapsed < 88) {
      if (roll < 0.5) return 'glitch';
      if (roll < 0.76) return 'worm';
      return 'trojan';
    }
    if (elapsed < 130) {
      if (roll < 0.36) return 'glitch';
      if (roll < 0.6) return 'worm';
      if (roll < 0.82) return 'trojan';
      return 'phage';
    }
    if (roll < 0.28) return 'glitch';
    if (roll < 0.52) return 'worm';
    if (roll < 0.76) return 'trojan';
    return 'phage';
  }

  private pickSpawnPosition(): { x: number; y: number } {
    const edge = Math.floor(Math.random() * 4);
    const pad = 42;
    if (edge === 0) {
      // Left
      return { x: -pad, y: randRange(HUD_TOP_HEIGHT + 40, DOCK_TOP_Y - 40) };
    }
    if (edge === 1) {
      // Right
      return { x: VIRTUAL_WIDTH + pad, y: randRange(HUD_TOP_HEIGHT + 40, DOCK_TOP_Y - 40) };
    }
    if (edge === 2) {
      // Top
      return { x: randRange(120, VIRTUAL_WIDTH - 120), y: HUD_TOP_HEIGHT - pad };
    }
    // Bottom (enters just above dock edge from outside left/right bottom lanes)
    return { x: randRange(120, VIRTUAL_WIDTH - 120), y: DOCK_TOP_Y + pad };
  }

  private createEnemy(kind: EnemyKind, elapsed: number, bossScale = 1): Enemy {
    const pos = this.pickSpawnPosition();
    const minutes = elapsed / 60;
    const hpScale = 1 + minutes * 0.72 + minutes * minutes * 0.24;
    const speedScale = 1 + Math.min(0.45, minutes * 0.12);

    let radius = 15;
    let baseHp = 28;
    let speed = 98;
    let coreDamage = 10;
    let bitReward = 2;
    let energyReward = 6;
    let isBoss = false;

    switch (kind) {
      case 'glitch':
        radius = 15;
        baseHp = 26;
        speed = 108;
        coreDamage = 10;
        bitReward = 2;
        energyReward = 6;
        break;
      case 'trojan':
        radius = 24;
        baseHp = 92;
        speed = 58;
        coreDamage = 22;
        bitReward = 6;
        energyReward = 13;
        break;
      case 'worm':
        radius = 17;
        baseHp = 44;
        speed = 92;
        coreDamage = 14;
        bitReward = 3;
        energyReward = 8;
        break;
      case 'phage':
        radius = 20;
        baseHp = 64;
        speed = 78;
        coreDamage = 16;
        bitReward = 5;
        energyReward = 10;
        break;
      case 'daemon':
        radius = 40;
        baseHp = 420 * bossScale;
        speed = 40;
        coreDamage = 45;
        bitReward = Math.round(35 * bossScale);
        energyReward = 45;
        isBoss = true;
        break;
    }

    const maxHp = Math.round(baseHp * hpScale);
    return {
      id: this.nextEnemyId++,
      kind,
      x: pos.x,
      y: pos.y,
      vx: 0,
      vy: 0,
      radius,
      hp: maxHp,
      maxHp,
      speed: speed * speedScale,
      coreDamage,
      bitReward,
      energyReward,
      angle: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      flashTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      isBoss
    };
  }
}
