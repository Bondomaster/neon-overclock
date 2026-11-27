import { ACHIEVEMENT_MAP } from '../config/achievements';
import type { AchievementDefinition, AchievementId } from '../types/game';

export type PlatformKind = 'web' | 'steam-tauri' | 'electron' | 'poki' | 'crazygames';

export interface PlatformPauseCallbacks {
  onPauseForAdBreak: (reason: 'visibility' | 'ad' | 'blur') => void;
  onResumeFromAdBreak: () => void;
  onAchievementUnlocked: (achievement: AchievementDefinition) => void;
}

/**
 * PlatformBridge decouples game logic from Web Portals (itch.io, Poki, CrazyGames)
 * and Desktop wrappers (Tauri v2 + Steamworks, Electron + Steamworks).
 *
 * Swap `createPlatformAdapter()` to return a `SteamTauriAdapter` or `PokiAdapter`
 * without touching gameplay, rendering, or save code.
 */
export interface PlatformBridge {
  readonly platformName: PlatformKind;
  readonly isDesktop: boolean;

  init(callbacks: PlatformPauseCallbacks): Promise<void>;
  destroy(): void;

  saveGame(jsonString: string): Promise<boolean>;
  loadGame(): Promise<string | null>;
  deleteSave(): Promise<void>;

  unlockAchievement(id: AchievementId): boolean;
  syncUnlockedAchievements(ids: AchievementId[]): void;
  getUnlockedAchievements(): AchievementId[];
  isAchievementUnlocked(id: AchievementId): boolean;

  pauseForAdBreak(reason?: 'visibility' | 'ad' | 'blur'): void;
  resumeFromAdBreak(): void;
  requestAdBreak(type: 'midroll' | 'rewarded'): Promise<boolean>;

  gameplayStart(): void;
  gameplayStop(): void;

  toggleFullscreen(targetElement?: HTMLElement): Promise<boolean>;
  isFullscreen(): boolean;
  quitToDesktop(): void;
}

interface TauriLikeWindow extends Window {
  __TAURI__?: {
    core?: { invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };
    process?: { exit?: (code?: number) => Promise<void> };
  };
  __TAURI_INTERNALS__?: unknown;
  electronAPI?: {
    quit?: () => void;
  };
}

const SAVE_STORAGE_KEY = 'neon_overclock_save_v1';
const ACH_STORAGE_KEY = 'neon_overclock_ach_v1';
const SAVE_ENVELOPE_VERSION = 1;

interface VersionedEnvelope {
  v: number;
  ts: number;
  payload: string;
}

function encodeBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function decodeBase64Utf8(encoded: string): string {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function detectDesktopRuntime(): { isDesktop: boolean; platformName: PlatformKind } {
  const win = window as TauriLikeWindow;
  if (typeof win.__TAURI__ !== 'undefined' || typeof win.__TAURI_INTERNALS__ !== 'undefined') {
    return { isDesktop: true, platformName: 'steam-tauri' };
  }
  if (
    typeof win.electronAPI !== 'undefined' ||
    navigator.userAgent.toLowerCase().includes('electron')
  ) {
    return { isDesktop: true, platformName: 'electron' };
  }
  return { isDesktop: false, platformName: 'web' };
}

/**
 * Default production adapter for Web (itch.io / self-hosted) that also auto-detects
 * Tauri v2 and Electron shells for Quit-to-Desktop support.
 *
 * --- INTEGRATION HOOKS FOR FUTURE BUILDS ---
 *
 * 1) SteamTauriAdapter (Tauri v2 + steamworks-rs):
 *    - saveGame(): `await invoke('steam_cloud_write', { file: 'save_v1.dat', data: encoded })`
 *      with fallback to Tauri `BaseDirectory.AppData`.
 *    - unlockAchievement(id): `await invoke('steam_unlock_achievement', { id })`
 *      (in addition to in-game toast or delegating directly to Steam Overlay).
 *    - quitToDesktop(): `await invoke('app_exit')` or `@tauri-apps/plugin-process` `exit(0)`.
 *
 * 2) PokiAdapter / CrazyGamesAdapter:
 *    - init(): `await window.PokiSDK.init()` / `await window.CrazyGames.SDK.init()`
 *    - gameplayStart(): `window.PokiSDK.gameplayStart()`
 *    - gameplayStop(): `window.PokiSDK.gameplayStop()`
 *    - requestAdBreak('midroll'):
 *        this.pauseForAdBreak('ad');
 *        await window.PokiSDK.commercialBreak();
 *        this.resumeFromAdBreak();
 */
export class WebPlatformAdapter implements PlatformBridge {
  public readonly platformName: PlatformKind;
  public readonly isDesktop: boolean;

  private callbacks: PlatformPauseCallbacks | null = null;
  private unlockedSet: Set<AchievementId> = new Set();
  private pausedForBreak = false;

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.pauseForAdBreak('visibility');
    } else {
      // Keep audio muted/game paused until user resumes OR cleanly wake audio hook
      this.resumeFromAdBreak();
    }
  };

  private readonly handleWindowBlur = (): void => {
    this.pauseForAdBreak('blur');
  };

  constructor() {
    const runtime = detectDesktopRuntime();
    this.isDesktop = runtime.isDesktop;
    this.platformName = runtime.platformName;
  }

  public async init(callbacks: PlatformPauseCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.loadStoredAchievements();

    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('blur', this.handleWindowBlur);
  }

  public destroy(): void {
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  public async saveGame(jsonString: string): Promise<boolean> {
    try {
      const envelope: VersionedEnvelope = {
        v: SAVE_ENVELOPE_VERSION,
        ts: Date.now(),
        payload: jsonString
      };
      const encoded = encodeBase64Utf8(JSON.stringify(envelope));
      window.localStorage.setItem(SAVE_STORAGE_KEY, encoded);
      return true;
    } catch {
      return false;
    }
  }

  public async loadGame(): Promise<string | null> {
    try {
      const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return null;
      const decoded = decodeBase64Utf8(raw);
      const parsed = JSON.parse(decoded) as Partial<VersionedEnvelope>;
      if (parsed.v !== SAVE_ENVELOPE_VERSION || typeof parsed.payload !== 'string') {
        return null;
      }
      return parsed.payload;
    } catch {
      return null;
    }
  }

  public async deleteSave(): Promise<void> {
    try {
      window.localStorage.removeItem(SAVE_STORAGE_KEY);
      window.localStorage.removeItem(ACH_STORAGE_KEY);
      this.unlockedSet.clear();
    } catch {
      // Ignore storage errors in restricted private browsing modes
    }
  }

  public syncUnlockedAchievements(ids: AchievementId[]): void {
    for (const id of ids) {
      if (ACHIEVEMENT_MAP[id]) {
        this.unlockedSet.add(id);
      }
    }
    this.persistStoredAchievements();
  }

  public unlockAchievement(id: AchievementId): boolean {
    const def = ACHIEVEMENT_MAP[id];
    if (!def) return false;
    if (this.unlockedSet.has(id)) return false;

    this.unlockedSet.add(id);
    this.persistStoredAchievements();

    // SteamTauriAdapter hook: invoke('steam_unlock_achievement', { id })
    this.callbacks?.onAchievementUnlocked(def);
    return true;
  }

  public getUnlockedAchievements(): AchievementId[] {
    return Array.from(this.unlockedSet);
  }

  public isAchievementUnlocked(id: AchievementId): boolean {
    return this.unlockedSet.has(id);
  }

  public pauseForAdBreak(reason: 'visibility' | 'ad' | 'blur' = 'ad'): void {
    if (this.pausedForBreak) return;
    this.pausedForBreak = true;
    this.callbacks?.onPauseForAdBreak(reason);
  }

  public resumeFromAdBreak(): void {
    if (!this.pausedForBreak) return;
    this.pausedForBreak = false;
    this.callbacks?.onResumeFromAdBreak();
  }

  public async requestAdBreak(_type: 'midroll' | 'rewarded'): Promise<boolean> {
    // PokiAdapter / CrazyGamesAdapter hook: pause audio/loop, show commercial/rewarded break, resume.
    this.pauseForAdBreak('ad');
    this.resumeFromAdBreak();
    return true;
  }

  public gameplayStart(): void {
    // PokiAdapter hook: window.PokiSDK?.gameplayStart();
    // CrazyGamesAdapter hook: window.CrazyGames?.SDK?.game?.gameplayStart();
  }

  public gameplayStop(): void {
    // PokiAdapter hook: window.PokiSDK?.gameplayStop();
    // CrazyGamesAdapter hook: window.CrazyGames?.SDK?.game?.gameplayStop();
  }

  public async toggleFullscreen(targetElement?: HTMLElement): Promise<boolean> {
    try {
      if (!document.fullscreenElement) {
        const el = targetElement ?? document.documentElement;
        await el.requestFullscreen();
        return true;
      } else {
        await document.exitFullscreen();
        return false;
      }
    } catch {
      return this.isFullscreen();
    }
  }

  public isFullscreen(): boolean {
    return Boolean(document.fullscreenElement);
  }

  public quitToDesktop(): void {
    if (!this.isDesktop) return;
    const win = window as TauriLikeWindow;

    if (win.__TAURI__?.process?.exit) {
      void win.__TAURI__.process.exit(0);
      return;
    }
    if (win.__TAURI__?.core?.invoke) {
      void win.__TAURI__.core.invoke('plugin:process|exit', { code: 0 }).catch(() => {
        window.close();
      });
      return;
    }
    if (win.electronAPI?.quit) {
      win.electronAPI.quit();
      return;
    }
    window.close();
  }

  private loadStoredAchievements(): void {
    try {
      const raw = window.localStorage.getItem(ACH_STORAGE_KEY);
      if (!raw) return;
      const decoded = decodeBase64Utf8(raw);
      const parsed = JSON.parse(decoded) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' && item in ACHIEVEMENT_MAP) {
            this.unlockedSet.add(item as AchievementId);
          }
        }
      }
    } catch {
      // Ignore malformed achievement cache
    }
  }

  private persistStoredAchievements(): void {
    try {
      const encoded = encodeBase64Utf8(JSON.stringify(Array.from(this.unlockedSet)));
      window.localStorage.setItem(ACH_STORAGE_KEY, encoded);
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function createPlatformBridge(): PlatformBridge {
  // Swap here to return new SteamTauriAdapter() or new PokiAdapter() per build target.
  return new WebPlatformAdapter();
}
