import { DOCK_TOP_Y, HUD_TOP_HEIGHT, RUN_DURATION_SECONDS, VIRTUAL_WIDTH } from '../config/constants';
import { randRange } from '../core/MathUtils';
import type { Enemy, EnemyKind } from '../types/game';

export interface WaveSpawnEvent {
  enemies: Enemy[];
  bannerText?: string;
  bannerTone?: 'swarm' | 'elite' | 'boss';
  bossSpawned?: boolean;
}

/**
 * Orchestrates the 3-minute (180s) tactical wave curve:
 * - 0:00–0:45: Intrusion Probe (Glitches & Worms)
 * - 0:45:      Swarming Mini-Bug Outbreak (24-bug coordinated rush + ongoing packs)
 * - 1:30:      Armored Elites Vanguard (heavy ablative-shield dreadnoughts)
 * - 2:15–3:00: Overclock Surge (full combined swarm pressure)
 * - 3:00:      Multi-Phase Omega Daemon Boss (3 visual & mechanical combat phases)
 */
export class WaveDirector {
  private spawnTimer = 0.9;
  private nextEnemyId = 1;

  private miniBugSwarmTriggered = false;
  private armoredElitesTriggered = false;
  private omegaBossSpawned = false;

  public currentPhase = 1;
  public phaseLabel = 'PHASE 01 // PROBE';

  public reset(): void {
    this.spawnTimer = 0.85;
    this.nextEnemyId = 1;
    this.miniBugSwarmTriggered = false;
    this.armoredElitesTriggered = false;
    this.omegaBossSpawned = false;
    this.currentPhase = 1;
    this.phaseLabel = 'PHASE 01 // PROBE';
  }

  public isBossSpawned(): boolean {
    return this.omegaBossSpawned;
  }

  public update(dt: number, elapsed: number, bossAlive: boolean): WaveSpawnEvent {
    const result: WaveSpawnEvent = { enemies: [] };
    this.updatePhase(elapsed, bossAlive);

    // 0:45 Milestone — Swarming Mini-Bugs Outbreak
    if (!this.miniBugSwarmTriggered && elapsed >= 45) {
      this.miniBugSwarmTriggered = true;
      result.bannerText = 'SWARM ALERT // MINI-BUG OUTBREAK (0:45)';
      result.bannerTone = 'swarm';
      // Spawn 3 coordinated breach clusters of 8 mini-bugs each (24 total)
      for (let cluster = 0; cluster < 3; cluster++) {
        const origin = this.pickSpawnPosition();
        for (let i = 0; i < 8; i++) {
          const bug = this.createEnemy('minibug', elapsed);
          bug.x = origin.x + randRange(-44, 44);
          bug.y = origin.y + randRange(-44, 44);
          result.enemies.push(bug);
        }
      }
    }

    // 1:30 Milestone — Armored Elites Vanguard
    if (!this.armoredElitesTriggered && elapsed >= 90) {
      this.armoredElitesTriggered = true;
      result.bannerText = 'ELITE ALERT // ARMORED VANGUARD INBOUND (1:30)';
      result.bannerTone = 'elite';
      for (let i = 0; i < 3; i++) {
        result.enemies.push(this.createEnemy('elite', elapsed));
      }
    }

    // 3:00 Milestone — Multi-Phase Omega Daemon Boss
    if (!this.omegaBossSpawned && elapsed >= RUN_DURATION_SECONDS) {
      this.omegaBossSpawned = true;
      result.bossSpawned = true;
      result.bannerText = 'OMEGA BREACH // MULTI-PHASE BOSS ENGAGED (3:00)';
      result.bannerTone = 'boss';
      const boss = this.createEnemy('omega_boss', elapsed);
      boss.x = VIRTUAL_WIDTH + 60;
      boss.y = 515;
      result.enemies.push(boss);
    }

    // Regular cadence spawns (reduced to support adds during the 3:00 Boss encounter)
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (bossAlive) {
        this.spawnTimer = randRange(3.2, 4.4);
        result.enemies.push(this.createEnemy(Math.random() < 0.65 ? 'minibug' : 'glitch', elapsed));
      } else if (!this.omegaBossSpawned) {
        const progress = Math.min(1, elapsed / RUN_DURATION_SECONDS);
        const baseInterval = Math.max(0.36, 1.5 - progress * 1.08);
        this.spawnTimer = baseInterval * randRange(0.78, 1.18);

        const kind = this.pickEnemyKind(elapsed);
        if (kind === 'minibug') {
          const origin = this.pickSpawnPosition();
          const packSize = elapsed > 125 ? 6 : 4;
          for (let i = 0; i < packSize; i++) {
            const bug = this.createEnemy('minibug', elapsed);
            bug.x = origin.x + randRange(-32, 32);
            bug.y = origin.y + randRange(-32, 32);
            result.enemies.push(bug);
          }
        } else {
          const count = progress > 0.72 && kind !== 'elite' && Math.random() < 0.35 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            result.enemies.push(this.createEnemy(kind, elapsed));
          }
        }
      }
    }

    return result;
  }

  public createSplitMite(x: number, y: number, elapsed: number): Enemy {
    const enemy = this.createEnemy('minibug', elapsed);
    enemy.x = x + randRange(-26, 26);
    enemy.y = y + randRange(-26, 26);
    enemy.bitReward = 1;
    enemy.energyReward = 3;
    return enemy;
  }

  public createBossSwarmBug(x: number, y: number, elapsed: number): Enemy {
    const bug = this.createEnemy('minibug', elapsed);
    const angle = Math.random() * Math.PI * 2;
    bug.x = x + Math.cos(angle) * 52;
    bug.y = y + Math.sin(angle) * 52;
    bug.speed *= 1.12;
    bug.bitReward = 1;
    bug.energyReward = 3;
    return bug;
  }

  private updatePhase(elapsed: number, bossAlive: boolean): void {
    if (bossAlive || this.omegaBossSpawned) {
      this.currentPhase = 5;
      this.phaseLabel = 'FINAL // OMEGA DAEMON BOSS';
    } else if (elapsed < 45) {
      this.currentPhase = 1;
      this.phaseLabel = 'PHASE 01 // INTRUSION PROBE';
    } else if (elapsed < 90) {
      this.currentPhase = 2;
      this.phaseLabel = 'PHASE 02 // MINI-BUG SWARM';
    } else if (elapsed < 135) {
      this.currentPhase = 3;
      this.phaseLabel = 'PHASE 03 // ARMORED ELITES';
    } else {
      this.currentPhase = 4;
      this.phaseLabel = 'PHASE 04 // OVERCLOCK SURGE';
    }
  }

  private pickEnemyKind(elapsed: number): EnemyKind {
    const roll = Math.random();
    if (elapsed < 22) {
      return 'glitch';
    }
    if (elapsed < 45) {
      return roll < 0.72 ? 'glitch' : 'worm';
    }
    if (elapsed < 90) {
      if (roll < 0.34) return 'minibug';
      if (roll < 0.62) return 'glitch';
      if (roll < 0.84) return 'worm';
      return 'trojan';
    }
    if (elapsed < 135) {
      if (roll < 0.24) return 'minibug';
      if (roll < 0.44) return 'glitch';
      if (roll < 0.62) return 'worm';
      if (roll < 0.78) return 'trojan';
      if (roll < 0.9) return 'phage';
      return 'elite';
    }
    if (roll < 0.22) return 'minibug';
    if (roll < 0.38) return 'worm';
    if (roll < 0.56) return 'trojan';
    if (roll < 0.78) return 'phage';
    return 'elite';
  }

  private pickSpawnPosition(): { x: number; y: number } {
    const edge = Math.floor(Math.random() * 4);
    const pad = 42;
    if (edge === 0) {
      return { x: -pad, y: randRange(HUD_TOP_HEIGHT + 44, DOCK_TOP_Y - 44) };
    }
    if (edge === 1) {
      return { x: VIRTUAL_WIDTH + pad, y: randRange(HUD_TOP_HEIGHT + 44, DOCK_TOP_Y - 44) };
    }
    if (edge === 2) {
      return { x: randRange(120, VIRTUAL_WIDTH - 120), y: HUD_TOP_HEIGHT - pad };
    }
    return { x: randRange(120, VIRTUAL_WIDTH - 120), y: DOCK_TOP_Y + pad };
  }

  private createEnemy(kind: EnemyKind, elapsed: number): Enemy {
    const pos = this.pickSpawnPosition();
    const minutes = Math.min(3.5, elapsed / 60);
    const hpScale = 1 + minutes * 0.68 + minutes * minutes * 0.2;
    const speedScale = 1 + Math.min(0.4, minutes * 0.11);

    let radius = 15;
    let baseHp = 26;
    let baseArmor = 0;
    let speed = 102;
    let coreDamage = 10;
    let bitReward = 2;
    let energyReward = 6;
    let isBoss = false;

    switch (kind) {
      case 'glitch':
        radius = 15;
        baseHp = 26;
        speed = 106;
        coreDamage = 10;
        bitReward = 2;
        energyReward = 6;
        break;
      case 'minibug':
        radius = 10;
        baseHp = 13;
        speed = 148;
        coreDamage = 5;
        bitReward = 1;
        energyReward = 3;
        break;
      case 'trojan':
        radius = 23;
        baseHp = 88;
        speed = 58;
        coreDamage = 20;
        bitReward = 5;
        energyReward = 12;
        break;
      case 'worm':
        radius = 16;
        baseHp = 42;
        speed = 92;
        coreDamage = 13;
        bitReward = 3;
        energyReward = 8;
        break;
      case 'phage':
        radius = 20;
        baseHp = 62;
        speed = 78;
        coreDamage = 15;
        bitReward = 5;
        energyReward = 10;
        break;
      case 'elite':
        radius = 29;
        baseHp = 135;
        baseArmor = 95;
        speed = 52;
        coreDamage = 28;
        bitReward = 14;
        energyReward = 24;
        break;
      case 'omega_boss':
        radius = 50;
        baseHp = 980;
        baseArmor = 260;
        speed = 68;
        coreDamage = 48;
        bitReward = 70;
        energyReward = 60;
        isBoss = true;
        break;
    }

    const maxHp = Math.round(baseHp * (isBoss ? 1 : hpScale));
    const maxArmor = Math.round(baseArmor * (isBoss ? 1 : 0.8 + minutes * 0.25));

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
      armor: maxArmor,
      maxArmor,
      speed: speed * (isBoss ? 1 : speedScale),
      coreDamage,
      bitReward,
      energyReward,
      angle: 0,
      wobblePhase: Math.random() * Math.PI * 2,
      flashTimer: 0,
      slowTimer: 0,
      slowFactor: 1,
      stunTimer: 0,
      resonanceTimer: 0,
      isBoss,
      bossPhase: 1,
      bossActionTimer: 2.2,
      bossOrbitAngle: 0,
      bossOrbitDir: 1
    };
  }
}
