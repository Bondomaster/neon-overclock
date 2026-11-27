import { ACHIEVEMENTS } from '../config/achievements';
import { formatCompactNumber, formatTimeMMSS } from '../core/MathUtils';
import type { AudioSettings, RunSummary, SaveDataV1, ScreenState } from '../types/game';

export interface OverlayCallbacks {
  onStartRun: () => void;
  onOpenMotherboard: () => void;
  onReturnTitle: () => void;
  onTogglePause: () => void;
  onAbortRunToMotherboard: () => void;
  onToggleFullscreen: () => void;
  onQuitToDesktop: () => void;
  onSettingsChanged: (settings: AudioSettings) => void;
  onResetSave: () => void;
  onPlayClick: () => void;
}

export interface OverlayViewModel {
  screen: ScreenState;
  paused: boolean;
  pauseReason: string | null;
  isDesktop: boolean;
  isFullscreen: boolean;
  platformName: string;
  save: SaveDataV1;
  lastSummary: RunSummary | null;
}

/**
 * Lightweight, accessible DOM overlay layer pinned inside the 16:9 letterboxed stage.
 * Handles Title, Summary, Motherboard CTA bar, Settings (volume sliders), Achievements,
 * Pause modal, Fullscreen toggle, and conditional Desktop Quit button.
 */
export class OverlayUI {
  private readonly root: HTMLElement;
  private readonly callbacks: OverlayCallbacks;

  private activeModal: 'none' | 'settings' | 'achievements' = 'none';
  private armedResetSave = false;
  private lastModel: OverlayViewModel | null = null;

  constructor(root: HTMLElement, callbacks: OverlayCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  public isModalOpen(): boolean {
    return this.activeModal !== 'none';
  }

  public closeModal(): void {
    if (this.activeModal !== 'none') {
      this.activeModal = 'none';
      this.armedResetSave = false;
      if (this.lastModel) this.render(this.lastModel);
    }
  }

  public openSettings(): void {
    this.activeModal = 'settings';
    this.armedResetSave = false;
    if (this.lastModel) this.render(this.lastModel);
  }

  public render(model: OverlayViewModel): void {
    this.lastModel = model;
    this.root.innerHTML = '';

    // 1. Always-present Top-Right Utility Controls
    this.root.appendChild(this.buildUtilityBar(model));

    // 2. Primary Screen UI
    if (model.screen === 'title') {
      this.root.appendChild(this.buildTitleOverlay(model));
    } else if (model.screen === 'summary' && model.lastSummary) {
      this.root.appendChild(this.buildSummaryOverlay(model, model.lastSummary));
    } else if (model.screen === 'motherboard') {
      this.root.appendChild(this.buildMotherboardFooter(model));
    }

    // 3. Active Pause Overlay (during active run when no modal covers it)
    if (model.screen === 'playing' && model.paused && this.activeModal === 'none') {
      this.root.appendChild(this.buildPauseOverlay(model));
    }

    // 4. Settings / Achievements Modals
    if (this.activeModal === 'settings') {
      this.root.appendChild(this.buildSettingsModal(model));
    } else if (this.activeModal === 'achievements') {
      this.root.appendChild(this.buildAchievementsModal(model));
    }
  }

  private buildUtilityBar(model: OverlayViewModel): HTMLElement {
    const bar = document.createElement('div');
    bar.className = 'utility-bar';

    if (model.screen === 'playing') {
      const pauseBtn = this.makeIconBtn(model.paused ? '▶ RESUME' : '❚❚ PAUSE', '', () => {
        this.callbacks.onPlayClick();
        this.callbacks.onTogglePause();
      });
      bar.appendChild(pauseBtn);
    }

    const unlockedCount = model.save.achievements.length;
    const achBtn = this.makeIconBtn(
      `★ <span class="badge-count">${unlockedCount}/${ACHIEVEMENTS.length}</span>`,
      'gold',
      () => {
        this.callbacks.onPlayClick();
        this.activeModal = this.activeModal === 'achievements' ? 'none' : 'achievements';
        this.render(model);
      }
    );
    achBtn.title = 'Achievements';
    bar.appendChild(achBtn);

    const settingsBtn = this.makeIconBtn('⚙ AUDIO', '', () => {
      this.callbacks.onPlayClick();
      this.armedResetSave = false;
      this.activeModal = this.activeModal === 'settings' ? 'none' : 'settings';
      this.render(model);
    });
    settingsBtn.title = 'Audio & Display Settings';
    bar.appendChild(settingsBtn);

    const fsBtn = this.makeIconBtn(model.isFullscreen ? '⤡ EXIT FS' : '⤢ FULLSCREEN', '', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onToggleFullscreen();
    });
    fsBtn.title = 'Toggle Fullscreen (F)';
    bar.appendChild(fsBtn);

    // Strictly hidden on Web; shown automatically when Tauri v2 or Electron is detected
    if (model.isDesktop) {
      const quitBtn = this.makeIconBtn('⏻ QUIT', 'danger', () => {
        this.callbacks.onPlayClick();
        this.callbacks.onQuitToDesktop();
      });
      quitBtn.title = 'Quit to Desktop';
      bar.appendChild(quitBtn);
    }

    return bar;
  }

  private buildTitleOverlay(model: OverlayViewModel): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'screen-overlay transparent-bg';

    const card = document.createElement('div');
    card.className = 'panel-card title-hero';
    const nextRun = model.save.stats.runsPlayed + 1;

    card.innerHTML = `
      <div class="eyebrow">Incremental Node Roguelike // 60 FPS Zero-Asset Engine</div>
      <h1 class="game-title">NEON OVERCLOCK</h1>
      <p class="subtitle">
        Deploy energy nodes onto the tactical grid, wire them to your CPU Core, purge encroaching malware swarms for 3 minutes, and evolve your Motherboard between runs.
      </p>
      <div class="btn-row" id="title-actions"></div>
      <div class="tips-grid">
        <div class="tip-box">
          <strong>01 // DEPLOY &amp; WIRE</strong>
          <span>Drag Turrets, Amplifiers, Miners &amp; Splitters onto tiles, then drag power wires from the Core.</span>
        </div>
        <div class="tip-box">
          <strong>02 // HOVER DATA BITS</strong>
          <span>Sweep your cursor over dropped Data Bits to vacuum them in and fuel your permanent upgrades.</span>
        </div>
        <div class="tip-box">
          <strong>03 // OVERCLOCK LOOP</strong>
          <span>Survive 3:00 or breach trying, then upgrade Fire Rate, Chain Lightning, Multi-Wire &amp; Magnet on the PCB.</span>
        </div>
      </div>
      <div class="meta-strip">
        <span>BANKED BITS: <b>${formatCompactNumber(model.save.dataBits)} ◆</b></span>
        <span>RUNS: <b>${model.save.stats.runsPlayed}</b></span>
        <span>VICTORIES: <b>${model.save.stats.runsWon}</b></span>
        <span>ACHIEVEMENTS: <b>${model.save.achievements.length}/${ACHIEVEMENTS.length}</b></span>
      </div>
      <div class="platform-pill">RUNTIME: ${model.platformName.toUpperCase()} • 16:9 DPR SCALED</div>
    `;

    const actions = card.querySelector('#title-actions')!;
    const playBtn = document.createElement('button');
    playBtn.className = 'btn-primary';
    playBtn.textContent = nextRun === 1 ? 'INITIALIZE RUN #1' : `LAUNCH RUN #${nextRun}`;
    playBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onStartRun();
    });
    actions.appendChild(playBtn);

    const mbBtn = document.createElement('button');
    mbBtn.className = 'btn-secondary';
    mbBtn.textContent = 'MOTHERBOARD SKILL TREE';
    mbBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onOpenMotherboard();
    });
    actions.appendChild(mbBtn);

    if (model.isDesktop) {
      const quitBtn = document.createElement('button');
      quitBtn.className = 'btn-danger';
      quitBtn.textContent = 'QUIT TO DESKTOP';
      quitBtn.addEventListener('click', () => {
        this.callbacks.onPlayClick();
        this.callbacks.onQuitToDesktop();
      });
      actions.appendChild(quitBtn);
    }

    wrap.appendChild(card);
    return wrap;
  }

  private buildSummaryOverlay(model: OverlayViewModel, summary: RunSummary): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'screen-overlay';

    const card = document.createElement('div');
    card.className = 'panel-card';

    card.innerHTML = `
      <div class="eyebrow">RUN #${summary.runNumber} TELEMETRY REPORT</div>
      <h2 class="summary-title ${summary.victory ? 'victory' : 'breach'}">
        ${summary.victory ? 'OVERCLOCK STABILIZED' : 'CORE INTEGRITY BREACHED'}
      </h2>
      <div class="summary-sub">
        ${
          summary.victory
            ? 'Full 3:00 surge survived! Victory Data Bit bonus deposited into Motherboard.'
            : 'System reboot required. Spend harvested Data Bits on the Motherboard to grow stronger.'
        }
      </div>
      <div class="stats-grid">
        <div class="stat-cell">
          <span class="label">TIME SURVIVED</span>
          <span class="val">${formatTimeMMSS(summary.timeSurvived)}</span>
        </div>
        <div class="stat-cell">
          <span class="label">GLITCHES PURGED</span>
          <span class="val">${formatCompactNumber(summary.enemiesPurged)}</span>
        </div>
        <div class="stat-cell">
          <span class="label">CRITICAL HITS</span>
          <span class="val">${formatCompactNumber(summary.critsLanded)}</span>
        </div>
        <div class="stat-cell">
          <span class="label">PEAK ONLINE NODES</span>
          <span class="val">${summary.peakPoweredNodes}</span>
        </div>
        <div class="stat-cell highlight">
          <span class="label">RUN BITS HARVESTED</span>
          <span class="val">+${formatCompactNumber(summary.totalBitsEarned)} ◆${
            summary.victoryBonusBits > 0 ? ` (+${summary.victoryBonusBits})` : ''
          }</span>
        </div>
        <div class="stat-cell highlight">
          <span class="label">TOTAL BANKED BITS</span>
          <span class="val">${formatCompactNumber(model.save.dataBits)} ◆</span>
        </div>
      </div>
      <div class="btn-row" id="summary-actions"></div>
    `;

    const actions = card.querySelector('#summary-actions')!;
    const mbBtn = document.createElement('button');
    mbBtn.className = 'btn-primary';
    mbBtn.textContent = 'ENTER MOTHERBOARD (UPGRADES)';
    mbBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onOpenMotherboard();
    });
    actions.appendChild(mbBtn);

    const retryBtn = document.createElement('button');
    retryBtn.className = 'btn-secondary';
    retryBtn.textContent = 'INSTANT REBOOT';
    retryBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onStartRun();
    });
    actions.appendChild(retryBtn);

    wrap.appendChild(card);
    return wrap;
  }

  private buildMotherboardFooter(model: OverlayViewModel): HTMLElement {
    const footer = document.createElement('div');
    footer.className = 'motherboard-footer';

    const titleBtn = document.createElement('button');
    titleBtn.className = 'btn-secondary';
    titleBtn.textContent = '← TITLE SCREEN';
    titleBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onReturnTitle();
    });
    footer.appendChild(titleBtn);

    const launchBtn = document.createElement('button');
    launchBtn.className = 'btn-primary';
    launchBtn.textContent = `⚡ LAUNCH RUN #${model.save.stats.runsPlayed + 1}`;
    launchBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onStartRun();
    });
    footer.appendChild(launchBtn);

    return footer;
  }

  private buildPauseOverlay(model: OverlayViewModel): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'screen-overlay';

    const card = document.createElement('div');
    card.className = 'panel-card';
    card.innerHTML = `
      <div class="eyebrow">SIMULATION SUSPENDED</div>
      <h2 class="summary-title" style="color: var(--cyan);">RUN PAUSED</h2>
      <div class="summary-sub">${
        model.pauseReason ?? 'Delta-time loop frozen cleanly. Resume when ready.'
      }</div>
      <div class="btn-row" id="pause-actions"></div>
    `;

    const actions = card.querySelector('#pause-actions')!;

    const resumeBtn = document.createElement('button');
    resumeBtn.className = 'btn-primary';
    resumeBtn.textContent = 'RESUME RUN';
    resumeBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onTogglePause();
    });
    actions.appendChild(resumeBtn);

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'btn-secondary';
    settingsBtn.textContent = 'AUDIO / DISPLAY';
    settingsBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.openSettings();
    });
    actions.appendChild(settingsBtn);

    const abortBtn = document.createElement('button');
    abortBtn.className = 'btn-danger';
    abortBtn.textContent = 'END RUN & BANK BITS';
    abortBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onAbortRunToMotherboard();
    });
    actions.appendChild(abortBtn);

    wrap.appendChild(card);
    return wrap;
  }

  private buildSettingsModal(model: OverlayViewModel): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'screen-overlay';

    const settings = { ...model.save.settings };
    const card = document.createElement('div');
    card.className = 'panel-card';

    card.innerHTML = `
      <div class="modal-header">
        <h2>⚙ SYSTEM SETTINGS</h2>
        <button class="icon-btn" id="close-settings">✕ CLOSE</button>
      </div>
      <div class="setting-row">
        <label for="master-vol">MASTER VOLUME</label>
        <div class="slider-wrap">
          <input id="master-vol" type="range" min="0" max="100" value="${Math.round(settings.masterVolume * 100)}" />
          <span class="slider-val" id="master-vol-val">${Math.round(settings.masterVolume * 100)}%</span>
        </div>
      </div>
      <div class="setting-row">
        <label for="sfx-vol">SFX VOLUME</label>
        <div class="slider-wrap">
          <input id="sfx-vol" type="range" min="0" max="100" value="${Math.round(settings.sfxVolume * 100)}" />
          <span class="slider-val" id="sfx-vol-val">${Math.round(settings.sfxVolume * 100)}%</span>
        </div>
      </div>
      <div class="setting-row">
        <label>MUTE ALL AUDIO [M]</label>
        <button class="toggle-btn ${settings.muted ? 'active' : ''}" id="mute-toggle">
          ${settings.muted ? 'MUTED' : 'ACTIVE'}
        </button>
      </div>
      <div class="setting-row">
        <label>SCREEN SHAKE JUICE</label>
        <button class="toggle-btn ${settings.screenShake ? 'active' : ''}" id="shake-toggle">
          ${settings.screenShake ? 'ENABLED' : 'OFF'}
        </button>
      </div>
      <div class="setting-row">
        <label>DISPLAY MODE [F]</label>
        <button class="toggle-btn ${model.isFullscreen ? 'active' : ''}" id="fs-modal-btn">
          ${model.isFullscreen ? 'FULLSCREEN' : 'WINDOWED 16:9'}
        </button>
      </div>
      <div class="btn-row" id="settings-footer" style="margin-top: 1.3em;"></div>
    `;

    card.querySelector('#close-settings')!.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.closeModal();
    });

    const masterSlider = card.querySelector('#master-vol') as HTMLInputElement;
    const masterVal = card.querySelector('#master-vol-val')!;
    masterSlider.addEventListener('input', () => {
      const pct = Number(masterSlider.value);
      masterVal.textContent = `${pct}%`;
      settings.masterVolume = pct / 100;
      this.callbacks.onSettingsChanged({ ...settings });
    });

    const sfxSlider = card.querySelector('#sfx-vol') as HTMLInputElement;
    const sfxVal = card.querySelector('#sfx-vol-val')!;
    sfxSlider.addEventListener('input', () => {
      const pct = Number(sfxSlider.value);
      sfxVal.textContent = `${pct}%`;
      settings.sfxVolume = pct / 100;
      this.callbacks.onSettingsChanged({ ...settings });
    });
    sfxSlider.addEventListener('change', () => {
      this.callbacks.onPlayClick();
    });

    card.querySelector('#mute-toggle')!.addEventListener('click', () => {
      settings.muted = !settings.muted;
      this.callbacks.onSettingsChanged({ ...settings });
      if (!settings.muted) this.callbacks.onPlayClick();
      this.render({ ...model, save: { ...model.save, settings: { ...settings } } });
    });

    card.querySelector('#shake-toggle')!.addEventListener('click', () => {
      settings.screenShake = !settings.screenShake;
      this.callbacks.onPlayClick();
      this.callbacks.onSettingsChanged({ ...settings });
      this.render({ ...model, save: { ...model.save, settings: { ...settings } } });
    });

    card.querySelector('#fs-modal-btn')!.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.callbacks.onToggleFullscreen();
    });

    const footer = card.querySelector('#settings-footer')!;
    const resetBtn = document.createElement('button');
    resetBtn.className = 'btn-danger';
    resetBtn.textContent = this.armedResetSave ? 'CLICK AGAIN TO WIPE SAVE' : 'RESET SAVE DATA';
    resetBtn.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      if (!this.armedResetSave) {
        this.armedResetSave = true;
        this.render(model);
      } else {
        this.armedResetSave = false;
        this.callbacks.onResetSave();
        this.closeModal();
      }
    });
    footer.appendChild(resetBtn);

    if (model.isDesktop) {
      const quitBtn = document.createElement('button');
      quitBtn.className = 'btn-danger';
      quitBtn.textContent = 'QUIT TO DESKTOP';
      quitBtn.addEventListener('click', () => {
        this.callbacks.onPlayClick();
        this.callbacks.onQuitToDesktop();
      });
      footer.appendChild(quitBtn);
    }

    wrap.appendChild(card);
    return wrap;
  }

  private buildAchievementsModal(model: OverlayViewModel): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'screen-overlay';

    const unlockedSet = new Set(model.save.achievements);
    const card = document.createElement('div');
    card.className = 'panel-card wide';

    const itemsHtml = ACHIEVEMENTS.map((ach) => {
      const isUnlocked = unlockedSet.has(ach.id);
      return `
        <div class="ach-card ${isUnlocked ? 'unlocked' : ''}">
          <div class="ach-badge">${ach.icon}</div>
          <div class="ach-info">
            <h4>${ach.title} ${isUnlocked ? '✓' : ''}</h4>
            <p>${ach.description}</p>
          </div>
        </div>
      `;
    }).join('');

    card.innerHTML = `
      <div class="modal-header">
        <h2>★ ACHIEVEMENTS (${unlockedSet.size} / ${ACHIEVEMENTS.length})</h2>
        <button class="icon-btn" id="close-ach">✕ CLOSE</button>
      </div>
      <div class="ach-grid">${itemsHtml}</div>
    `;

    card.querySelector('#close-ach')!.addEventListener('click', () => {
      this.callbacks.onPlayClick();
      this.closeModal();
    });

    wrap.appendChild(card);
    return wrap;
  }

  private makeIconBtn(html: string, extraClass: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = extraClass ? `icon-btn ${extraClass}` : 'icon-btn';
    btn.innerHTML = html;
    btn.addEventListener('click', onClick);
    return btn;
  }
}
