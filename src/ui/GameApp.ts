import { SoundManager } from '../audio/SoundManager';
import { PALETTE, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../config/constants';
import { getUpgradeCost, isUpgradeUnlocked } from '../config/upgrades';
import { AchievementManager } from '../core/AchievementManager';
import { InputManager, type PointerEventPayload } from '../core/InputManager';
import { SaveManager } from '../core/SaveManager';
import { CameraShake } from '../effects/CameraShake';
import { FloatingTextPool } from '../effects/FloatingTextPool';
import { ParticlePool } from '../effects/ParticlePool';
import { RunSession } from '../gameplay/RunSession';
import { createPlatformBridge, type PlatformBridge } from '../platform/PlatformBridge';
import { ArenaRenderer } from '../rendering/ArenaRenderer';
import { MotherboardRenderer } from '../rendering/MotherboardRenderer';
import type { AudioSettings, RunSummary, ScreenState } from '../types/game';
import { OverlayUI } from './OverlayUI';
import { ToastRenderer } from './ToastRenderer';

/**
 * Root game application orchestrating:
 * - Responsive 16:9 letterboxed stage + devicePixelRatio scaling
 * - Deterministic 1x / 2x delta-time independent game loop
 * - Screen state machine (Title -> Playing -> Summary -> Motherboard)
 * - Keyboard shortcuts (1-4 Quick-Build, Space cycles 1x -> 2x -> Pause, P Pause, F Fullscreen)
 */
export class GameApp {
  private readonly stage: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  private readonly platform: PlatformBridge;
  private readonly saveManager: SaveManager;
  private readonly achievements: AchievementManager;
  private readonly sound: SoundManager;
  private readonly particles: ParticlePool;
  private readonly floatingText: FloatingTextPool;
  private readonly camera: CameraShake;
  private readonly arenaRenderer: ArenaRenderer;
  private readonly motherboardRenderer: MotherboardRenderer;
  private readonly toasts: ToastRenderer;
  private readonly overlay: OverlayUI;
  private readonly session: RunSession;
  private readonly input: InputManager;

  private screen: ScreenState = 'title';
  private paused = false;
  private pauseReason: string | null = null;
  private timeScale: 1 | 2 = 1;
  private lastSummary: RunSummary | null = null;

  private rafId = 0;
  private lastFrameTime = 0;
  private scaleX = 1;
  private scaleY = 1;

  private readonly handleResize = (): void => {
    this.resizeCanvas();
  };

  private readonly handleFullscreenChange = (): void => {
    this.resizeCanvas();
    this.syncOverlay();
  };

  constructor() {
    const stage = document.getElementById('stage');
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    const uiLayer = document.getElementById('ui-layer');
    const toastLayer = document.getElementById('toast-layer');

    if (!stage || !canvas || !uiLayer || !toastLayer) {
      throw new Error('NEON OVERCLOCK: Missing required DOM containers.');
    }

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('NEON OVERCLOCK: Unable to acquire 2D canvas context.');
    }

    this.stage = stage;
    this.canvas = canvas;
    this.ctx = ctx;

    this.platform = createPlatformBridge();
    this.saveManager = new SaveManager(this.platform);
    this.achievements = new AchievementManager(this.platform, this.saveManager);
    this.sound = new SoundManager();
    this.particles = new ParticlePool(720);
    this.floatingText = new FloatingTextPool(128);
    this.camera = new CameraShake();
    this.arenaRenderer = new ArenaRenderer();
    this.motherboardRenderer = new MotherboardRenderer();
    this.toasts = new ToastRenderer(toastLayer);

    this.session = new RunSession(
      this.sound,
      this.saveManager,
      this.achievements,
      this.particles,
      this.floatingText,
      this.camera,
      (summary) => this.handleRunFinished(summary)
    );

    this.overlay = new OverlayUI(uiLayer, {
      onStartRun: () => this.startRun(),
      onOpenMotherboard: () => this.openMotherboard(),
      onReturnTitle: () => this.openTitle(),
      onTogglePause: () => this.togglePause(),
      onToggleSpeed: () => this.toggleSpeed(),
      onAbortRunToSummary: () => this.abortRunAndShowSummary(),
      onToggleFullscreen: () => void this.toggleFullscreen(),
      onQuitToDesktop: () => this.platform.quitToDesktop(),
      onSettingsChanged: (settings) => this.updateSettings(settings),
      onResetSave: () => void this.resetSave(),
      onPlayClick: () => {
        this.sound.unlock();
        this.sound.playClick();
      }
    });

    this.input = new InputManager(this.canvas, {
      onPointerDown: (e) => this.onPointerDown(e),
      onPointerMove: (e) => this.onPointerMove(e),
      onPointerUp: (e) => this.onPointerUp(e),
      onRightClick: (e) => this.onRightClick(e),
      onKeyDown: (code) => this.onKeyDown(code)
    });
  }

  public async boot(): Promise<void> {
    await this.platform.init({
      onPauseForAdBreak: (reason) => {
        this.sound.setSystemMute(true);
        if (this.screen === 'playing' && !this.paused) {
          this.paused = true;
          this.pauseReason =
            reason === 'visibility'
              ? 'Paused automatically while browser tab was inactive.'
              : reason === 'ad'
                ? 'Paused cleanly for platform commercial break.'
                : 'Window focus lost — simulation paused safely.';
          this.platform.gameplayStop();
          this.syncOverlay();
        }
      },
      onResumeFromAdBreak: () => {
        this.sound.setSystemMute(false);
        this.lastFrameTime = performance.now();
      },
      onAchievementUnlocked: (ach) => {
        this.toasts.enqueue(ach);
        this.sound.playAchievement();
        this.syncOverlay();
      }
    });

    const save = await this.saveManager.load();
    this.sound.applySettings(save.settings);
    this.camera.enabled = save.settings.screenShake;

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);

    this.resizeCanvas();
    this.syncOverlay();

    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    this.input.destroy();
    this.platform.destroy();
  }

  private resizeCanvas(): void {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const targetRatio = VIRTUAL_WIDTH / VIRTUAL_HEIGHT;

    let displayW = vw;
    let displayH = vw / targetRatio;
    if (displayH > vh) {
      displayH = vh;
      displayW = vh * targetRatio;
    }

    displayW = Math.max(320, Math.floor(displayW));
    displayH = Math.max(180, Math.floor(displayH));

    this.stage.style.width = `${displayW}px`;
    this.stage.style.height = `${displayH}px`;
    const uiScale = Math.max(10, Math.min(26, (displayW / 1280) * 16));
    this.stage.style.setProperty('--ui-scale', `${uiScale.toFixed(2)}px`);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backingW = Math.round(displayW * dpr);
    const backingH = Math.round(displayH * dpr);

    if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
      this.canvas.width = backingW;
      this.canvas.height = backingH;
    }

    this.scaleX = backingW / VIRTUAL_WIDTH;
    this.scaleY = backingH / VIRTUAL_HEIGHT;
  }

  private loop(now: number): void {
    const rawDt = Math.min(Math.max((now - this.lastFrameTime) / 1000, 0), 0.05);
    this.lastFrameTime = now;

    this.update(rawDt);
    this.render(rawDt);

    this.rafId = requestAnimationFrame((ts) => this.loop(ts));
  }

  private update(rawDt: number): void {
    if (this.screen === 'playing') {
      if (this.paused || this.overlay.isModalOpen()) {
        return;
      }

      const simDt = this.camera.step(rawDt);
      if (simDt > 0) {
        // Deterministic sub-stepping at 2x speed prevents projectile tunneling!
        for (let step = 0; step < this.timeScale; step++) {
          if (this.session.finished) break;
          this.session.update(simDt);
          this.particles.update(simDt);
          this.floatingText.update(simDt);
        }
      }
    } else if (this.screen === 'motherboard') {
      this.particles.update(rawDt);
      this.floatingText.update(rawDt);
    }
  }

  private render(rawDt: number): void {
    const ctx = this.ctx;
    ctx.setTransform(this.scaleX, 0, 0, this.scaleY, 0, 0);

    if (this.screen === 'title') {
      this.arenaRenderer.renderTitleBackdrop(ctx, rawDt);
    } else if (this.screen === 'playing' || this.screen === 'summary') {
      const renderDt = this.paused || this.screen === 'summary' ? 0 : rawDt * this.timeScale;
      this.arenaRenderer.renderRun(
        ctx,
        this.session,
        this.particles,
        this.floatingText,
        this.camera,
        renderDt,
        this.saveManager.getData().tutorialWiredOnce,
        this.timeScale
      );
    } else if (this.screen === 'motherboard') {
      this.motherboardRenderer.render(
        ctx,
        this.saveManager.getData(),
        this.particles,
        this.floatingText,
        rawDt
      );
    }
  }

  // =========================================================================
  // STATE TRANSITIONS
  // =========================================================================

  private startRun(): void {
    this.sound.unlock();
    this.overlay.closeModal();
    this.screen = 'playing';
    this.paused = false;
    this.pauseReason = null;
    this.timeScale = 1;
    this.lastSummary = null;
    this.session.startNewRun();
    this.platform.gameplayStart();
    this.syncOverlay();
  }

  private handleRunFinished(summary: RunSummary): void {
    this.platform.gameplayStop();
    this.lastSummary = summary;
    this.screen = 'summary';
    this.paused = false;
    this.pauseReason = null;
    this.timeScale = 1;
    this.syncOverlay();
  }

  private abortRunAndShowSummary(): void {
    if (this.screen !== 'playing') return;
    this.platform.gameplayStop();
    const save = this.saveManager.getData();
    save.dataBits += this.session.bitsCollected;
    save.stats.runsPlayed += 1;
    save.stats.totalKills += this.session.enemiesPurged;
    save.stats.bestSurvivalSeconds = Math.max(
      save.stats.bestSurvivalSeconds,
      this.session.elapsed
    );
    void this.saveManager.save();

    this.lastSummary = this.session.buildSummary(false);
    this.paused = false;
    this.pauseReason = null;
    this.timeScale = 1;
    this.screen = 'summary';
    this.syncOverlay();
  }

  private openMotherboard(): void {
    this.overlay.closeModal();
    this.particles.clear();
    this.floatingText.clear();
    this.screen = 'motherboard';
    this.paused = false;
    this.platform.gameplayStop();
    this.syncOverlay();
  }

  private openTitle(): void {
    this.overlay.closeModal();
    this.screen = 'title';
    this.paused = false;
    this.platform.gameplayStop();
    this.syncOverlay();
  }

  private toggleSpeed(): void {
    if (this.screen !== 'playing') return;
    if (this.paused) {
      this.paused = false;
      this.pauseReason = null;
      this.platform.gameplayStart();
    }
    this.timeScale = this.timeScale === 1 ? 2 : 1;
    this.session.showStatusHint(
      this.timeScale === 2
        ? 'OVERCLOCK SPEED: 2X ACTIVE (SPACE TO PAUSE)'
        : 'SIMULATION SPEED: 1X NORMAL',
      1.8
    );
    this.syncOverlay();
  }

  private togglePause(): void {
    if (this.screen !== 'playing') return;
    this.paused = !this.paused;
    this.pauseReason = null;
    if (this.paused) {
      this.platform.gameplayStop();
    } else {
      this.lastFrameTime = performance.now();
      this.platform.gameplayStart();
    }
    this.syncOverlay();
  }

  /**
   * Smart Space shortcut: cycles cleanly 1x -> 2x -> PAUSED -> 1x.
   */
  private handleSpaceShortcut(): void {
    if (this.screen !== 'playing') return;
    this.sound.playClick();

    if (this.paused) {
      this.paused = false;
      this.pauseReason = null;
      this.timeScale = 1;
      this.lastFrameTime = performance.now();
      this.platform.gameplayStart();
      this.session.showStatusHint('RESUMED AT 1X SPEED', 1.4);
      this.syncOverlay();
      return;
    }

    if (this.timeScale === 1) {
      this.timeScale = 2;
      this.session.showStatusHint('OVERCLOCK SPEED: 2X ACTIVE (SPACE AGAIN TO PAUSE)', 1.8);
      this.syncOverlay();
    } else {
      this.timeScale = 1;
      this.paused = true;
      this.pauseReason = null;
      this.platform.gameplayStop();
      this.syncOverlay();
    }
  }

  private async toggleFullscreen(): Promise<void> {
    await this.platform.toggleFullscreen(document.documentElement);
    this.resizeCanvas();
    this.syncOverlay();
  }

  private updateSettings(settings: AudioSettings): void {
    const save = this.saveManager.getData();
    save.settings = { ...settings };
    this.sound.applySettings(save.settings);
    this.camera.enabled = save.settings.screenShake;
    void this.saveManager.save();
  }

  private async resetSave(): Promise<void> {
    const fresh = await this.saveManager.resetAll();
    this.sound.applySettings(fresh.settings);
    this.camera.enabled = fresh.settings.screenShake;
    this.screen = 'title';
    this.paused = false;
    this.timeScale = 1;
    this.lastSummary = null;
    this.syncOverlay();
  }

  private syncOverlay(): void {
    this.overlay.render({
      screen: this.screen,
      paused: this.paused,
      pauseReason: this.pauseReason,
      timeScale: this.timeScale,
      isDesktop: this.platform.isDesktop,
      isFullscreen: this.platform.isFullscreen(),
      platformName: this.platform.platformName,
      save: this.saveManager.getData(),
      lastSummary: this.lastSummary
    });
  }

  // =========================================================================
  // INPUT DISPATCH
  // =========================================================================

  private onPointerDown(e: PointerEventPayload): void {
    this.sound.unlock();
    if (this.overlay.isModalOpen()) return;

    if (this.screen === 'playing' && !this.paused) {
      this.session.handlePointerDown(e.x, e.y);
    } else if (this.screen === 'motherboard') {
      this.handleMotherboardClick(e.x, e.y);
    }
  }

  private onPointerMove(e: PointerEventPayload): void {
    if (this.screen === 'playing') {
      this.session.handlePointerMove(e.x, e.y);
    } else if (this.screen === 'motherboard') {
      const hit = this.motherboardRenderer.updateHover(e.x, e.y);
      this.canvas.style.cursor = hit ? 'pointer' : 'default';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  private onPointerUp(e: PointerEventPayload): void {
    if (this.screen === 'playing' && !this.paused) {
      this.session.handlePointerUp(e.x, e.y);
    }
  }

  private onRightClick(e: PointerEventPayload): void {
    this.sound.unlock();
    if (this.screen === 'playing' && !this.paused && !this.overlay.isModalOpen()) {
      this.session.handleRightClick(e.x, e.y);
    }
  }

  private onKeyDown(code: string): void {
    this.sound.unlock();

    if (code === 'KeyF') {
      void this.toggleFullscreen();
      return;
    }

    if (code === 'KeyM') {
      const s = { ...this.saveManager.getData().settings };
      s.muted = !s.muted;
      this.updateSettings(s);
      if (!s.muted) this.sound.playClick();
      this.syncOverlay();
      return;
    }

    if (code === 'Escape' && this.overlay.isModalOpen()) {
      this.overlay.closeModal();
      return;
    }

    if (this.screen === 'playing') {
      if (!this.paused && this.session.handleHotkey(code)) return;

      if (code === 'Space') {
        this.handleSpaceShortcut();
      } else if (code === 'KeyP' || code === 'Escape') {
        this.togglePause();
      }
    }
  }

  private handleMotherboardClick(x: number, y: number): void {
    const def = this.motherboardRenderer.hitTest(x, y);
    if (!def) return;

    const save = this.saveManager.getData();
    const currentLevel = save.upgrades[def.id] ?? 0;

    if (!isUpgradeUnlocked(def, save.upgrades)) {
      this.sound.playError();
      this.floatingText.spawn(def.x, def.y - 42, 'LOCKED', PALETTE.crimson, 16, false, 0.8);
      return;
    }

    if (currentLevel >= def.maxLevel) {
      this.sound.playClick();
      this.floatingText.spawn(def.x, def.y - 42, 'MAXED', PALETTE.emerald, 16, false, 0.8);
      return;
    }

    const cost = getUpgradeCost(def, currentLevel);
    if (save.dataBits < cost) {
      this.sound.playError();
      this.floatingText.spawn(def.x, def.y - 42, `NEED ${cost} ◆`, PALETTE.crimson, 16, false, 0.85);
      return;
    }

    save.dataBits -= cost;
    save.upgrades[def.id] = currentLevel + 1;
    void this.saveManager.save();

    this.sound.playUpgrade();
    this.particles.emitBurst(def.x, def.y, def.color, 28, 85, 310, 2.8, 5.5, 'diamond');
    this.particles.emitBurst(def.x, def.y, PALETTE.white, 10, 60, 210, 2, 4, 'spark');
    this.floatingText.spawn(
      def.x,
      def.y - 48,
      def.isSynergy ? `★ SYNERGY LVL ${currentLevel + 1}!` : `LVL ${currentLevel + 1} INSTALLED!`,
      def.color,
      20,
      true,
      1.1
    );

    this.achievements.onMotherboardUpgradePurchased();
    this.syncOverlay();
  }
}
