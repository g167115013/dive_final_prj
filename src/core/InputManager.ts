/**
 * Unified Input Abstraction Layer (SPEC.md §5.2 & AGENTS.md §3.2).
 * Integrates:
 * - Desktop keyboard: WASD / Arrow keys, Shift (sprint), Space (jump)
 * - Desktop mouse: left/right drag on canvas to orbit camera, wheel to zoom
 * - Mobile touch: bottom-left virtual joystick (move), right-half drag (orbit look), jump/sprint buttons
 *
 * PlayerController & CameraRig MUST ONLY read `InputManager.getState()`.
 * When any modal opens, set `inputLocked = true` to immediately zero movement & look deltas.
 */

export interface InputState {
  /** Normalized movement vector in screen/camera space: x = right (+1)/left (-1), y = forward (+1)/backward (-1) */
  moveX: number;
  moveY: number;
  sprint: boolean;
  jumpPressed: boolean;
  interactPressed: boolean;
  /** Accumulated camera look deltas since last consumeFrameDeltas() */
  lookDeltaX: number;
  lookDeltaY: number;
  zoomDelta: number;
  inputLocked: boolean;
}

export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly touchRoot: HTMLElement | null;

  private readonly keysDown = new Set<string>();
  private inputLocked = false;

  // Desktop mouse drag look
  private isMouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Frame-accumulated deltas
  private pendingLookX = 0;
  private pendingLookY = 0;
  private pendingZoom = 0;
  private jumpQueued = false;
  private interactQueued = false;

  // Mobile virtual joystick state
  private joyTouchId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyVecX = 0;
  private joyVecY = 0;
  private joyMaxRadius = 46;
  private mobileSprint = false;

  // Mobile right-side look touch state
  private lookTouchId: number | null = null;
  private lastLookTouchX = 0;
  private lastLookTouchY = 0;

  // Touch UI elements
  private joyKnobEl: HTMLElement | null = null;
  private cleanupFns: Array<() => void> = [];

  constructor(canvas: HTMLCanvasElement, touchOverlayContainer?: HTMLElement) {
    this.canvas = canvas;
    this.touchRoot = touchOverlayContainer ?? null;

    this.bindKeyboardEvents();
    this.bindMouseEvents();
    if (this.touchRoot) {
      this.buildAndBindMobileControls(this.touchRoot);
    }
  }

  public setInputLocked(locked: boolean): void {
    this.inputLocked = locked;
    if (locked) {
      this.keysDown.clear();
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      this.pendingZoom = 0;
      this.jumpQueued = false;
      this.interactQueued = false;
      this.joyVecX = 0;
      this.joyVecY = 0;
    }
  }

  public isInputLocked(): boolean {
    return this.inputLocked;
  }

  /**
   * Returns current unified input snapshot and resets per-frame deltas (look/zoom/jump edge).
   */
  public pollState(): InputState {
    if (this.inputLocked) {
      this.pendingLookX = 0;
      this.pendingLookY = 0;
      this.pendingZoom = 0;
      this.jumpQueued = false;
      this.interactQueued = false;
      return {
        moveX: 0,
        moveY: 0,
        sprint: false,
        jumpPressed: false,
        interactPressed: false,
        lookDeltaX: 0,
        lookDeltaY: 0,
        zoomDelta: 0,
        inputLocked: true,
      };
    }

    let kbX = 0;
    let kbY = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) kbX -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) kbX += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) kbY += 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) kbY -= 1;

    // Combine keyboard + virtual joystick cleanly
    let moveX = kbX + this.joyVecX;
    let moveY = kbY + this.joyVecY;
    const len = Math.hypot(moveX, moveY);
    if (len > 1) {
      moveX /= len;
      moveY /= len;
    }

    const sprint =
      this.keysDown.has('ShiftLeft') ||
      this.keysDown.has('ShiftRight') ||
      this.mobileSprint;

    const state: InputState = {
      moveX,
      moveY,
      sprint,
      jumpPressed: this.jumpQueued,
      interactPressed: this.interactQueued,
      lookDeltaX: this.pendingLookX,
      lookDeltaY: this.pendingLookY,
      zoomDelta: this.pendingZoom,
      inputLocked: false,
    };

    // Consume edge/delta accumulators
    this.pendingLookX = 0;
    this.pendingLookY = 0;
    this.pendingZoom = 0;
    this.jumpQueued = false;
    this.interactQueued = false;

    return state;
  }

  public dispose(): void {
    for (const fn of this.cleanupFns) {
      fn();
    }
    this.cleanupFns = [];
  }

  private addListener<K extends keyof WindowEventMap>(
    target: Window,
    type: K,
    handler: (ev: WindowEventMap[K]) => void,
    options?: AddEventListenerOptions
  ): void;
  private addListener<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions
  ): void;
  private addListener(
    target: EventTarget,
    type: string,
    handler: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions
  ): void {
    target.addEventListener(type, handler, options);
    this.cleanupFns.push(() => target.removeEventListener(type, handler, options));
  }

  private bindKeyboardEvents(): void {
    this.addListener(window, 'keydown', (e) => {
      if (this.inputLocked) return;
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (e.code === 'Space' && !e.repeat) {
        this.jumpQueued = true;
      }
      if (e.code === 'KeyE' && !e.repeat) {
        this.interactQueued = true;
      }
      this.keysDown.add(e.code);
    });

    this.addListener(window, 'keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    this.addListener(window, 'blur', () => {
      this.keysDown.clear();
      this.isMouseDragging = false;
    });
  }

  private bindMouseEvents(): void {
    this.addListener(this.canvas, 'mousedown', (e) => {
      if (this.inputLocked) return;
      if (e.button === 0 || e.button === 2) {
        this.isMouseDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });

    this.addListener(window, 'mousemove', (e) => {
      if (this.inputLocked || !this.isMouseDragging) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.pendingLookX += dx;
      this.pendingLookY += dy;
    });

    this.addListener(window, 'mouseup', () => {
      this.isMouseDragging = false;
    });

    this.addListener(this.canvas, 'contextmenu', (e) => e.preventDefault());

    this.addListener(
      this.canvas,
      'wheel',
      (e) => {
        if (this.inputLocked) return;
        e.preventDefault();
        this.pendingZoom += Math.sign(e.deltaY) * 0.45;
      },
      { passive: false }
    );
  }

  private buildAndBindMobileControls(container: HTMLElement): void {
    container.innerHTML = `
      <div class="touch-joystick-zone" data-role="joy-base" aria-label="虛擬移動搖桿">
        <div class="touch-joystick-ring">
          <div class="touch-joystick-knob" data-role="joy-knob"></div>
        </div>
      </div>
      <div class="touch-action-group">
        <button class="touch-action-btn interact" data-role="touch-interact" type="button">互動 E</button>
        <button class="touch-action-btn" data-role="touch-sprint" type="button">奔跑</button>
        <button class="touch-action-btn primary" data-role="touch-jump" type="button">跳躍</button>
      </div>
    `;

    const joyBase = container.querySelector('[data-role="joy-base"]') as HTMLElement;
    this.joyKnobEl = container.querySelector('[data-role="joy-knob"]') as HTMLElement;
    const interactBtn = container.querySelector('[data-role="touch-interact"]') as HTMLElement;
    const sprintBtn = container.querySelector('[data-role="touch-sprint"]') as HTMLElement;
    const jumpBtn = container.querySelector('[data-role="touch-jump"]') as HTMLElement;

    // Virtual joystick touch handlers
    this.addListener(
      joyBase,
      'touchstart',
      (e) => {
        if (this.inputLocked) return;
        e.preventDefault();
        const touch = e.changedTouches[0];
        if (!touch) return;
        const rect = joyBase.getBoundingClientRect();
        this.joyTouchId = touch.identifier;
        this.joyOriginX = rect.left + rect.width / 2;
        this.joyOriginY = rect.top + rect.height / 2;
        this.updateJoystickFromPoint(touch.clientX, touch.clientY);
      },
      { passive: false }
    );

    this.addListener(
      window,
      'touchmove',
      (e) => {
        if (this.inputLocked) return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.joyTouchId) {
            e.preventDefault();
            this.updateJoystickFromPoint(t.clientX, t.clientY);
          } else if (t.identifier === this.lookTouchId) {
            e.preventDefault();
            const dx = t.clientX - this.lastLookTouchX;
            const dy = t.clientY - this.lastLookTouchY;
            this.lastLookTouchX = t.clientX;
            this.lastLookTouchY = t.clientY;
            this.pendingLookX += dx * 1.45;
            this.pendingLookY += dy * 1.45;
          }
        }
      },
      { passive: false }
    );

    const endTouch = (e: TouchEvent): void => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === this.joyTouchId) {
          this.joyTouchId = null;
          this.joyVecX = 0;
          this.joyVecY = 0;
          if (this.joyKnobEl) {
            this.joyKnobEl.style.transform = 'translate(0px, 0px)';
          }
        }
        if (t.identifier === this.lookTouchId) {
          this.lookTouchId = null;
        }
      }
    };

    this.addListener(window, 'touchend', endTouch);
    this.addListener(window, 'touchcancel', endTouch);

    // Canvas touch drag for right-side camera orbit on mobile
    this.addListener(
      this.canvas,
      'touchstart',
      (e) => {
        if (this.inputLocked) return;
        const touch = e.changedTouches[0];
        if (!touch || this.lookTouchId !== null) return;
        this.lookTouchId = touch.identifier;
        this.lastLookTouchX = touch.clientX;
        this.lastLookTouchY = touch.clientY;
      },
      { passive: true }
    );

    this.addListener(
      interactBtn,
      'touchstart',
      (e) => {
        e.preventDefault();
        if (!this.inputLocked) this.interactQueued = true;
      },
      { passive: false }
    );

    this.addListener(
      jumpBtn,
      'touchstart',
      (e) => {
        e.preventDefault();
        if (!this.inputLocked) this.jumpQueued = true;
      },
      { passive: false }
    );

    this.addListener(
      sprintBtn,
      'touchstart',
      (e) => {
        e.preventDefault();
        this.mobileSprint = !this.mobileSprint;
        sprintBtn.classList.toggle('active', this.mobileSprint);
      },
      { passive: false }
    );
  }

  private updateJoystickFromPoint(clientX: number, clientY: number): void {
    const dx = clientX - this.joyOriginX;
    const dy = clientY - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, this.joyMaxRadius);
    const angle = Math.atan2(dy, dx);
    const offsetX = Math.cos(angle) * clamped;
    const offsetY = Math.sin(angle) * clamped;

    this.joyVecX = offsetX / this.joyMaxRadius;
    this.joyVecY = -offsetY / this.joyMaxRadius; // Up on screen = forward (+1)

    if (this.joyKnobEl) {
      this.joyKnobEl.style.transform = `translate(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px)`;
    }
  }
}
