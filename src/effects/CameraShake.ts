import { clamp } from '../core/MathUtils';

/**
 * Trauma-based screen shake + crisp impact hit-stop + Core breach flash controller.
 */
export class CameraShake {
  public offsetX = 0;
  public offsetY = 0;
  public enabled = true;

  public coreFlashAlpha = 0;
  public critFlashAlpha = 0;

  private trauma = 0;
  private phase = 0;
  private hitStopTimer = 0;
  private hitStopCooldown = 0;

  public reset(): void {
    this.trauma = 0;
    this.offsetX = 0;
    this.offsetY = 0;
    this.coreFlashAlpha = 0;
    this.critFlashAlpha = 0;
    this.hitStopTimer = 0;
    this.hitStopCooldown = 0;
  }

  public addShake(amount: number): void {
    if (!this.enabled) return;
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  public triggerCoreHitFlash(): void {
    this.coreFlashAlpha = 0.72;
    this.addShake(0.68);
  }

  public triggerCritHitStop(duration = 0.028): void {
    this.critFlashAlpha = Math.max(this.critFlashAlpha, 0.14);
    this.addShake(0.16);
    if (this.hitStopCooldown <= 0) {
      this.hitStopTimer = Math.max(this.hitStopTimer, duration);
      this.hitStopCooldown = 0.13;
    }
  }

  /**
   * Advances hit-stop and shake. Returns the simulation dt (0 during active hit-stop frames).
   */
  public step(rawDt: number): number {
    this.coreFlashAlpha = Math.max(0, this.coreFlashAlpha - rawDt * 2.1);
    this.critFlashAlpha = Math.max(0, this.critFlashAlpha - rawDt * 2.8);
    this.hitStopCooldown = Math.max(0, this.hitStopCooldown - rawDt);

    if (this.trauma > 0 && this.enabled) {
      this.trauma = Math.max(0, this.trauma - rawDt * 2.45);
      this.phase += rawDt * 68;
      const mag = this.trauma * this.trauma * 24;
      this.offsetX = (Math.sin(this.phase * 1.13) + (Math.random() - 0.5) * 0.65) * mag;
      this.offsetY = (Math.cos(this.phase * 1.47) + (Math.random() - 0.5) * 0.65) * mag;
    } else {
      this.offsetX = 0;
      this.offsetY = 0;
    }

    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - rawDt);
      return 0;
    }

    return rawDt;
  }
}
