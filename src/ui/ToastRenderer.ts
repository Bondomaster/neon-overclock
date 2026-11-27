import type { AchievementDefinition } from '../types/game';

/**
 * Renders Steam-style bottom-right achievement unlock toasts cleanly in a queue.
 */
export class ToastRenderer {
  private readonly container: HTMLElement;
  private readonly queue: AchievementDefinition[] = [];
  private activeCount = 0;
  private readonly maxConcurrent = 3;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  public enqueue(achievement: AchievementDefinition): void {
    this.queue.push(achievement);
    this.flush();
  }

  private flush(): void {
    while (this.activeCount < this.maxConcurrent && this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.showToast(next);
    }
  }

  private showToast(ach: AchievementDefinition): void {
    this.activeCount++;
    const el = document.createElement('div');
    el.className = 'steam-toast';
    el.innerHTML = `
      <div class="steam-toast-icon">${ach.icon}</div>
      <div class="steam-toast-body">
        <div class="steam-toast-kicker">Achievement Unlocked</div>
        <div class="steam-toast-title">${this.escapeHtml(ach.title)}</div>
        <div class="steam-toast-desc">${this.escapeHtml(ach.description)}</div>
      </div>
    `;

    this.container.appendChild(el);

    // Trigger slide-in transition on next paint frame
    requestAnimationFrame(() => {
      el.classList.add('visible');
    });

    window.setTimeout(() => {
      el.classList.remove('visible');
      el.classList.add('leaving');
      window.setTimeout(() => {
        el.remove();
        this.activeCount = Math.max(0, this.activeCount - 1);
        this.flush();
      }, 340);
    }, 3900);
  }

  private escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
