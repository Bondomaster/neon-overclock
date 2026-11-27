import type { PlatformBridge } from '../platform/PlatformBridge';
import type { SaveManager } from './SaveManager';
import type { AchievementId } from '../types/game';

export class AchievementManager {
  private readonly platform: PlatformBridge;
  private readonly saveManager: SaveManager;

  constructor(platform: PlatformBridge, saveManager: SaveManager) {
    this.platform = platform;
    this.saveManager = saveManager;
  }

  public unlock(id: AchievementId): boolean {
    const unlocked = this.platform.unlockAchievement(id);
    if (unlocked) {
      const data = this.saveManager.getData();
      if (!data.achievements.includes(id)) {
        data.achievements.push(id);
      }
      void this.saveManager.save();
    }
    return unlocked;
  }

  public onFirstWireConnected(): void {
    this.unlock('FIRST_LINK');
  }

  public onNodeUpgraded(tier: number): void {
    if (tier >= 3) {
      this.unlock('OVERCLOCKED');
    }
  }

  public onChainJump(count = 1): void {
    const data = this.saveManager.getData();
    data.stats.totalChainJumps += count;
    if (data.stats.totalChainJumps >= 25) {
      this.unlock('CHAIN_REACTION');
    }
  }

  public onBitsCollected(amount: number): void {
    const data = this.saveManager.getData();
    data.stats.totalBitsEarned += amount;
    if (data.stats.totalBitsEarned >= 500) {
      this.unlock('DATA_HOARDER');
    }
  }

  public onPoweredNodeCountChanged(poweredCount: number): void {
    const data = this.saveManager.getData();
    if (poweredCount > data.stats.maxPoweredNodes) {
      data.stats.maxPoweredNodes = poweredCount;
    }
    if (poweredCount >= 10) {
      this.unlock('POWER_GRID');
    }
  }

  public onBossDefeated(): void {
    const data = this.saveManager.getData();
    data.stats.bossesKilled += 1;
    this.unlock('DAEMON_SLAYER');
  }

  public onRunVictory(): void {
    this.unlock('THREE_MINUTE_SURVIVOR');
  }

  public onMotherboardUpgradePurchased(): void {
    if (this.saveManager.getTotalUpgradesPurchased() >= 15) {
      this.unlock('MOTHERBOARD_ARCHITECT');
    }
  }
}
