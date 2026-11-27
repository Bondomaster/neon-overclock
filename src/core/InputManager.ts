import { VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../config/constants';

export interface PointerEventPayload {
  x: number;
  y: number;
  button: number;
  shiftKey: boolean;
}

export interface InputCallbacks {
  onPointerDown: (e: PointerEventPayload) => void;
  onPointerMove: (e: PointerEventPayload) => void;
  onPointerUp: (e: PointerEventPayload) => void;
  onRightClick: (e: PointerEventPayload) => void;
  onKeyDown: (code: string, key: string) => void;
}

/**
 * Maps browser pointer events accurately onto the 1920x1080 virtual canvas space
 * regardless of viewport letterboxing, window resize, DPR, or fullscreen state.
 */
export class InputManager {
  public pointerX = VIRTUAL_WIDTH * 0.5;
  public pointerY = VIRTUAL_HEIGHT * 0.5;
  public isPointerDown = false;
  public downX = 0;
  public downY = 0;
  public isDragging = false;

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;

  private readonly handlePointerDown = (ev: PointerEvent): void => {
    const pos = this.toVirtual(ev.clientX, ev.clientY);
    this.pointerX = pos.x;
    this.pointerY = pos.y;

    if (ev.button === 2) {
      this.callbacks.onRightClick({
        x: pos.x,
        y: pos.y,
        button: ev.button,
        shiftKey: ev.shiftKey
      });
      return;
    }

    if (ev.button !== 0) return;

    this.isPointerDown = true;
    this.downX = pos.x;
    this.downY = pos.y;
    this.isDragging = false;
    this.canvas.setPointerCapture(ev.pointerId);

    this.callbacks.onPointerDown({
      x: pos.x,
      y: pos.y,
      button: ev.button,
      shiftKey: ev.shiftKey
    });
  };

  private readonly handlePointerMove = (ev: PointerEvent): void => {
    const pos = this.toVirtual(ev.clientX, ev.clientY);
    this.pointerX = pos.x;
    this.pointerY = pos.y;

    if (this.isPointerDown && !this.isDragging) {
      if (Math.hypot(pos.x - this.downX, pos.y - this.downY) >= 9) {
        this.isDragging = true;
      }
    }

    this.callbacks.onPointerMove({
      x: pos.x,
      y: pos.y,
      button: ev.button,
      shiftKey: ev.shiftKey
    });
  };

  private readonly handlePointerUp = (ev: PointerEvent): void => {
    if (ev.button !== 0 || !this.isPointerDown) return;
    const pos = this.toVirtual(ev.clientX, ev.clientY);
    this.pointerX = pos.x;
    this.pointerY = pos.y;
    this.isPointerDown = false;

    if (this.canvas.hasPointerCapture(ev.pointerId)) {
      this.canvas.releasePointerCapture(ev.pointerId);
    }

    this.callbacks.onPointerUp({
      x: pos.x,
      y: pos.y,
      button: ev.button,
      shiftKey: ev.shiftKey
    });
    this.isDragging = false;
  };

  private readonly handleContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
  };

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) {
      return;
    }
    this.callbacks.onKeyDown(ev.code, ev.key);
  };

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
  }

  public destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
  }

  private toVirtual(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: this.pointerX, y: this.pointerY };
    }
    const x = ((clientX - rect.left) / rect.width) * VIRTUAL_WIDTH;
    const y = ((clientY - rect.top) / rect.height) * VIRTUAL_HEIGHT;
    return { x, y };
  }
}
