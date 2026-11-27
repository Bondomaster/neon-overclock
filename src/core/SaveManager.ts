import { ALL_UPGRADE_IDS } from '../config/constants';
import { ACHIEVEMENT_MAP } from '../config/achievements';
import type { PlatformBridge } from '../platform/PlatformBridge';
import type { AchievementId, SaveDataV1, UpgradeId } from '../types/game';

export function createDefaultSaveData(): SaveDataV1 {
  const upgrades = {} as Record<UpgradeId, number>;
  for (const id of ALL_UPGRADE_IDS) {
    upgrades[id] = 0;
  }

  return {
    version: 1,
    dataBits: 0,
    upgrades,
    achievements: [],
    settings: {
      masterVolume: 0.75,
      sfxVolume: 0.85,
      muted: false,
      screenShake: true
    },
    stats: {
      runsPlayed: 0,
      runsWon: 0,
      totalKills: 0,
      totalBitsEarned: 0,
      totalChainJumps: 0,
      bossesKilled: 0,
      maxPoweredNodes: 0,
      bestSurvivalSeconds: 0
    },
    tutorialWiredOnce: false
  };
}

export class SaveManager {
  private data: SaveDataV1 = createDefaultSaveData();
  private readonly platform: PlatformBridge;

  constructor(platform: PlatformBridge) {
    this.platform = platform;
  }

  public getData(): SaveDataV1 {
    return this.data;
  }

  public async load(): Promise<SaveDataV1> {
    const rawJson = await this.platform.loadGame();
    if (!rawJson) {
      this.data = createDefaultSaveData();
      this.platform.syncUnlockedAchievements(this.data.achievements);
      return this.data;
    }

    try {
      const parsed = JSON.parse(rawJson) as Partial<SaveDataV1>;
      this.data = this.sanitize(parsed);
      this.platform.syncUnlockedAchievements(this.data.achievements);
      // Merge any achievements stored independently in platform cache
      const platformAch = this.platform.getUnlockedAchievements();
      for (const id of platformAch) {
        if (!this.data.achievements.includes(id)) {
          this.data.achievements.push(id);
        }
      }
      return this.data;
    } catch {
      this.data = createDefaultSaveData();
      return this.data;
    }
  }

  public async save(): Promise<void> {
    await this.platform.saveGame(JSON.stringify(this.data));
  }

  public async resetAll(): Promise<SaveDataV1> {
    await this.platform.deleteSave();
    this.data = createDefaultSaveData();
    await this.save();
    return this.data;
  }

  public getTotalUpgradesPurchased(): number {
    let total = 0;
    for (const id of ALL_UPGRADE_IDS) {
      total += this.data.upgrades[id] ?? 0;
    }
    return total;
  }

  private sanitize(input: Partial<SaveDataV1>): SaveDataV1 {
    const base = createDefaultSaveData();

    if (typeof input.dataBits === 'number' && Number.isFinite(input.dataBits)) {
      base.dataBits = Math.max(0, Math.floor(input.dataBits));
    }

    if (input.upgrades && typeof input.upgrades === 'object') {
      for (const id of ALL_UPGRADE_IDS) {
        const val = input.upgrades[id];
        if (typeof val === 'number' && Number.isFinite(val)) {
          base.upgrades[id] = Math.max(0, Math.floor(val));
        }
      }
    }

    if (Array.isArray(input.achievements)) {
      const seen = new Set<AchievementId>();
      for (const id of input.achievements) {
        if (typeof id === 'string' && id in ACHIEVEMENT_MAP) {
          seen.add(id as AchievementId);
        }
      }
      base.achievements = Array.from(seen);
    }

    if (input.settings && typeof input.settings === 'object') {
      const s = input.settings;
      if (typeof s.masterVolume === 'number') {
        base.settings.masterVolume = Math.max(0, Math.min(1, s.masterVolume));
      }
      if (typeof s.sfxVolume === 'number') {
        base.settings.sfxVolume = Math.max(0, Math.min(1, s.sfxVolume));
      }
      if (typeof s.muted === 'boolean') {
        base.settings.muted = s.muted;
      }
      if (typeof s.screenShake === 'boolean') {
        base.settings.screenShake = s.screenShake;
      }
    }

    if (input.stats && typeof input.stats === 'object') {
      const st = input.stats;
      const numericKeys: (keyof SaveDataV1['stats'])[] = [
        'runsPlayed',
        'runsWon',
        'totalKills',
        'totalBitsEarned',
        'totalChainJumps',
        'bossesKilled',
        'maxPoweredNodes',
        'bestSurvivalSeconds'
      ];
      for (const key of numericKeys) {
        const val = st[key];
        if (typeof val === 'number' && Number.isFinite(val)) {
          base.stats[key] = Math.max(0, val);
        }
      }
    }

    if (typeof input.tutorialWiredOnce === 'boolean') {
      base.tutorialWiredOnce = input.tutorialWiredOnce;
    }

    return base;
  }
}
