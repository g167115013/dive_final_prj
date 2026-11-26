import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EventBus, type SandboxEvents } from '../core/EventBus';
import {
  BOTTOM_COLOR_PALETTE,
  BOTTOM_PANTS_OPTIONS,
  BOTTOM_SKIRT_OPTIONS,
  CHARACTER_PRESETS,
  cloneCharacterConfig,
  GLOVE_COLOR_PALETTE,
  HAIR_STYLE_OPTIONS,
  INNER_TOP_PALETTE,
  INNER_TOP_STYLE_OPTIONS,
  MORANDI_BASE_HAIR_PALETTE,
  MORANDI_HIGHLIGHT_PALETTE,
  PROP_OPTIONS,
  ROLE_LABELS,
  SHOE_COLOR_PALETTE,
  SHOE_STYLE_OPTIONS,
  type BottomStyle,
  type CharacterConfig,
  type FacialExpression,
  type FacialHairType,
  type GenderType,
  type HairStyle,
  type HighlightMode,
  type InnerTopStyle,
  type PropId,
  type ShoeStyle,
} from '../data/characterRoster';
import { LabCharacter, type MotionPreset } from '../world/LabCharacter';
import { LabPropFactory } from '../world/LabPropFactory';

interface SandboxElements {
  canvas: HTMLCanvasElement;
  overlayContainer: HTMLElement;
  panelContainer: HTMLElement;
  onSwitchToGame?: () => void;
}

const MOTION_SPEEDS: Record<MotionPreset, number> = {
  idle: 0,
  walk: 2.0,
  run: 4.4,
};

const MOTION_LABELS: Record<MotionPreset, string> = {
  idle: '待機 Idle',
  walk: '行走 Walk',
  run: '奔跑 Run',
};

const LIQUID_SWATCHES = [
  { name: 'LB 琥珀培養液', hex: '#f0a830' },
  { name: 'DMEM 酚紅培養基', hex: '#e06377' },
  { name: '螢光綠菌液', hex: '#34d399' },
  { name: '亞甲藍試劑', hex: '#38bdf8' },
  { name: '結晶紫染液', hex: '#8b5cf6' },
];

const FEMALE_HAIR_SET = new Set<HairStyle>([
  'long_straight',
  'shoulder_length',
  'long_wavy',
  'bob',
  'high_ponytail',
  'bun',
  'double_bun',
]);

const MALE_HAIR_SET = new Set<HairStyle>([
  'short_messy',
  'side_part',
  'buzz_undercut',
  'slick_back',
]);

/**
 * Phase 0: Standalone 3D Character & Laboratory Prop Inspection Sandbox.
 * - Full 360° orbit + zoom camera with view presets, outline toggle & turntable spin.
 * - Right-side DOM control panel strictly decoupled from requestAnimationFrame via EventBus.
 */
export class CharacterSandbox {
  private readonly elements: SandboxElements;
  private readonly eventBus = new EventBus<SandboxEvents>();

  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly clock = new THREE.Clock();

  private readonly turntableGroup = new THREE.Group();
  private character!: LabCharacter;

  // Sandbox runtime state (default to young female professor preset)
  private activePresetId: string = CHARACTER_PRESETS[0].id;
  private activeConfig: CharacterConfig = cloneCharacterConfig(CHARACTER_PRESETS[0].config);
  private activePropId: PropId = CHARACTER_PRESETS[0].config.defaultProp;
  private activeLiquidColor = '#f0a830';
  private activeMotion: MotionPreset = 'idle';
  private activeSpeed = 0;
  private autoRotate = false;
  private outlinesEnabled = true;

  // Animation loop & metrics throttle
  private rafId = 0;
  private frameCounter = 0;
  private metricsElapsed = 0;
  private resizeObserver: ResizeObserver;

  // Cached overlay DOM references (updated exclusively via EventBus listeners, never inside rAF)
  private overlayStatusContainer!: HTMLElement;
  private overlayMetricsEl!: HTMLElement;

  constructor(elements: SandboxElements) {
    this.elements = elements;

    this.renderer = new THREE.WebGLRenderer({
      canvas: elements.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    // Bright cheerful Nintendo toy-box backdrop
    this.scene.background = new THREE.Color('#c7e2f4');
    this.scene.fog = new THREE.Fog('#c7e2f4', 8.5, 18);

    const { width, height } = this.getCanvasSize();
    this.camera = new THREE.PerspectiveCamera(36, width / Math.max(height, 1), 0.1, 40);
    this.camera.position.set(1.25, 1.55, 2.95);

    this.controls = new OrbitControls(this.camera, elements.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.96, 0);
    this.controls.minDistance = 1.05;
    this.controls.maxDistance = 5.4;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.update();

    this.setupLighting();
    this.setupStudioStage();
    this.scene.add(this.turntableGroup);

    this.character = new LabCharacter(this.activeConfig);
    this.turntableGroup.add(this.character.root);
    this.applyProp(this.activePropId);

    this.buildStageOverlay();
    this.bindEventBusToDom();
    this.renderControlPanel();
    this.emitCharacterState();

    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (elements.canvas.parentElement) {
      this.resizeObserver.observe(elements.canvas.parentElement);
    }

    this.clock.start();
    this.animate();
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.character.dispose();
    this.renderer.dispose();
    this.eventBus.clear();
  }

  // ---------------------------------------------------------------------------
  // 3D Studio Lighting & Nintendo Courtyard Turntable
  // ---------------------------------------------------------------------------

  private setupLighting(): void {
    const hemi = new THREE.HemisphereLight('#ffffff', '#94b3cc', 1.35);
    hemi.position.set(0, 6, 0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff8eb', 1.55);
    keyLight.position.set(3.2, 5.4, 3.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const d = 2.2;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#b5e3ff', 0.65);
    rimLight.position.set(-3.2, 2.8, -3.2);
    this.scene.add(rimLight);
  }

  private setupStudioStage(): void {
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = 256;
    tileCanvas.height = 256;
    const ctx = tileCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#e7decb';
      ctx.fillRect(0, 0, 256, 256);
      ctx.strokeStyle = '#d4c8b0';
      ctx.lineWidth = 4;
      for (let y = 0; y < 256; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
        const offset = (y / 64) % 2 === 0 ? 0 : 64;
        for (let x = offset; x < 256; x += 128) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + 64);
          ctx.stroke();
        }
      }
    }
    const tileTex = new THREE.CanvasTexture(tileCanvas);
    tileTex.colorSpace = THREE.SRGBColorSpace;
    tileTex.wrapS = THREE.RepeatWrapping;
    tileTex.wrapT = THREE.RepeatWrapping;
    tileTex.repeat.set(14, 14);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(10, 48),
      new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.92, metalness: 0.0 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.06;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const baseDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.03, 0.06, 48),
      new THREE.MeshStandardMaterial({ color: '#f3f7fb', roughness: 0.5, metalness: 0.04 })
    );
    baseDisc.position.y = -0.03;
    baseDisc.receiveShadow = true;
    this.turntableGroup.add(baseDisc);

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 0.89, 48),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.002;
    this.turntableGroup.add(outerRing);

    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, 0.1);
    arrowShape.lineTo(-0.07, 0);
    arrowShape.lineTo(0.07, 0);
    arrowShape.closePath();
    const arrowMesh = new THREE.Mesh(
      new THREE.ShapeGeometry(arrowShape),
      new THREE.MeshBasicMaterial({ color: '#0284c7', side: THREE.DoubleSide })
    );
    arrowMesh.rotation.x = Math.PI / 2;
    arrowMesh.position.set(0, 0.003, 0.68);
    this.turntableGroup.add(arrowMesh);

    this.buildHeightRuler();
  }

  private buildHeightRuler(): void {
    const rulerGroup = new THREE.Group();
    rulerGroup.position.set(-0.78, 0, -0.44);

    const poleMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.35 });
    const tickMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 });
    const topTickMat = new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.4 });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 2.0, 10), poleMat);
    pole.position.y = 1.0;
    rulerGroup.add(pole);

    const heights = [0.5, 1.0, 1.5, 1.7, 1.9];
    for (const h of heights) {
      const isStandard = h === 1.7;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(isStandard ? 0.18 : 0.09, 0.012, 0.012),
        isStandard ? topTickMat : tickMat
      );
      bar.position.set(isStandard ? 0.09 : 0.045, h, 0);
      rulerGroup.add(bar);
    }

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 128;
    labelCanvas.height = 48;
    const ctx = labelCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.fillRect(0, 0, 128, 48);
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('1.70 m', 22, 32);
    }
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
    sprite.scale.set(0.26, 0.1, 1);
    sprite.position.set(0.14, 1.78, 0);
    rulerGroup.add(sprite);

    this.scene.add(rulerGroup);
  }

  // ---------------------------------------------------------------------------
  // Render Loop (Strictly 3D-only; zero DOM queries/writes!)
  // ---------------------------------------------------------------------------

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);

    if (this.autoRotate) {
      this.turntableGroup.rotation.y += dt * 0.55;
    }

    this.character.update(dt, this.activeSpeed);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    this.frameCounter++;
    this.metricsElapsed += dt;
    if (this.metricsElapsed >= 0.5) {
      const fps = Math.round(this.frameCounter / this.metricsElapsed);
      this.frameCounter = 0;
      this.metricsElapsed = 0;
      this.eventBus.emit('metrics:updated', {
        fps,
        triangles: this.renderer.info.render.triangles,
        drawCalls: this.renderer.info.render.calls,
      });
    }
  };

  private getCanvasSize(): { width: number; height: number } {
    const parent = this.elements.canvas.parentElement;
    return {
      width: parent?.clientWidth || window.innerWidth,
      height: parent?.clientHeight || window.innerHeight,
    };
  }

  private handleResize(): void {
    const { width, height } = this.getCanvasSize();
    if (width <= 0 || height <= 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  // ---------------------------------------------------------------------------
  // State Mutators
  // ---------------------------------------------------------------------------

  private selectPreset(presetId: string): void {
    const preset = CHARACTER_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    this.activePresetId = preset.id;
    this.activeConfig = cloneCharacterConfig(preset.config);
    this.character.applyConfig(this.activeConfig);
    this.applyProp(this.activeConfig.defaultProp);
    this.renderControlPanel();
    this.emitCharacterState();
  }

  private updateConfig(patch: Partial<CharacterConfig>, rerenderPanel = true): void {
    this.activeConfig = { ...this.activeConfig, ...patch };
    this.character.applyConfig(patch);
    if (rerenderPanel) {
      this.renderControlPanel();
    }
    this.emitCharacterState();
  }

  private applyGenderPreset(gender: GenderType): void {
    const cfg = this.activeConfig;
    const patch: Partial<CharacterConfig> = { gender };
    if (gender === 'female') {
      patch.facialHair = 'none';
      patch.hasBlush = true;
      patch.hasMakeup = true;
      if (MALE_HAIR_SET.has(cfg.hairStyle)) {
        patch.hairStyle = 'long_straight';
      }
      if (cfg.shoeStyle === 'loafers') {
        patch.shoeStyle = 'heels';
      }
    } else if (gender === 'male') {
      patch.hasBlush = false;
      patch.hasMakeup = false;
      if (
        cfg.bottomStyle === 'long_skirt' ||
        cfg.bottomStyle === 'knee_skirt' ||
        cfg.bottomStyle === 'short_skirt' ||
        cfg.bottomStyle === 'mini_skirt'
      ) {
        patch.bottomStyle = 'baggy_jeans';
      }
      if (FEMALE_HAIR_SET.has(cfg.hairStyle)) {
        patch.hairStyle = 'side_part';
      }
      if (cfg.shoeStyle === 'heels') {
        patch.shoeStyle = 'sneakers';
      }
    } else {
      patch.facialHair = 'none';
      patch.hasMakeup = false;
    }
    this.updateConfig(patch, true);
  }

  private applyProp(propId: PropId): void {
    this.activePropId = propId;
    if (propId === 'none') {
      this.character.equipRightHand(null);
      this.character.equipLeftHand(null);
      this.character.setCarryingHeavy(false, null);
    } else {
      const desc = LabPropFactory.getDescriptor(propId);
      const propMesh = LabPropFactory.createProp(propId, {
        liquidColor: this.activeLiquidColor,
        agarColor: propId === 'petri_dish' ? '#f6dc88' : undefined,
      });
      if (desc.carryMode === 'two_hand') {
        this.character.setCarryingHeavy(true, propMesh);
      } else {
        this.character.setCarryingHeavy(false, null);
        this.character.equipRightHand(propMesh, desc.handPose);
      }
    }
    this.renderControlPanel();
    this.emitCharacterState();
  }

  private setMotion(preset: MotionPreset): void {
    this.activeMotion = preset;
    this.activeSpeed = MOTION_SPEEDS[preset];
    this.renderControlPanel();
    this.emitCharacterState();
  }

  private setCameraView(view: 'full' | 'head' | 'back'): void {
    this.turntableGroup.rotation.y = 0;
    if (view === 'full') {
      this.camera.position.set(1.25, 1.55, 2.95);
      this.controls.target.set(0, 0.96, 0);
    } else if (view === 'head') {
      this.camera.position.set(0.35, 1.42, 1.52);
      this.controls.target.set(0, 1.28, 0);
    } else {
      this.camera.position.set(-1.15, 1.52, -2.55);
      this.controls.target.set(0, 1.12, 0);
    }
    this.controls.update();
  }

  private emitCharacterState(): void {
    const propLabel =
      PROP_OPTIONS.find((p) => p.id === this.activePropId)?.label ?? '空手';
    this.eventBus.emit('character:changed', {
      presetId: this.activePresetId,
      roleLabel: `${ROLE_LABELS[this.activeConfig.role]} · ${this.activeConfig.name}`,
      hasLabCoat: this.activeConfig.hasLabCoat,
      hasGloves: this.activeConfig.hasGloves,
      propLabel,
      motionLabel: `${MOTION_LABELS[this.activeMotion]} (${this.activeSpeed.toFixed(1)} m/s)`,
      heightMeters: this.character.getHeightMeters(),
    });
  }

  // ---------------------------------------------------------------------------
  // DOM Overlay & EventBus Wiring
  // ---------------------------------------------------------------------------

  private buildStageOverlay(): void {
    const overlay = this.elements.overlayContainer;
    overlay.innerHTML = `
      <div class="stage-top-bar">
        <div class="stage-badge-group">
          <div class="stage-title">
            <span class="phase-pill">PHASE 0</span>
            <span>微生物實驗室 · 3D 角色與道具檢視沙盒</span>
          </div>
          <div class="stage-status-pills" data-role="status-pills"></div>
        </div>
        <div class="stage-camera-actions">
          <button class="cam-btn" data-cam="full">全身檢視</button>
          <button class="cam-btn" data-cam="head">臉部特寫</button>
          <button class="cam-btn" data-cam="back">背面髮型</button>
          <button class="cam-btn active" data-cam="outline">卡通描邊</button>
          <button class="cam-btn" data-cam="spin">自動旋轉</button>
          ${this.elements.onSwitchToGame ? '<button class="cam-btn active" data-cam="to-game">進入實驗室 (Phase 1)</button>' : ''}
        </div>
      </div>
      <div class="stage-bottom-bar">
        <div class="stage-hint">滑鼠左鍵拖曳：360° 旋轉 ｜ 滾輪：縮放檢視 ｜ 右鍵拖曳：平移視角</div>
        <div class="stage-metrics" data-role="metrics">FPS -- · Tris -- · Calls --</div>
      </div>
    `;

    this.overlayStatusContainer = overlay.querySelector('[data-role="status-pills"]') as HTMLElement;
    this.overlayMetricsEl = overlay.querySelector('[data-role="metrics"]') as HTMLElement;

    overlay.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.cam;
        if (mode === 'to-game') {
          this.elements.onSwitchToGame?.();
        } else if (mode === 'spin') {
          this.autoRotate = !this.autoRotate;
          btn.classList.toggle('active', this.autoRotate);
        } else if (mode === 'outline') {
          this.outlinesEnabled = !this.outlinesEnabled;
          this.character.setOutlinesEnabled(this.outlinesEnabled);
          btn.classList.toggle('active', this.outlinesEnabled);
        } else if (mode === 'full' || mode === 'head' || mode === 'back') {
          this.autoRotate = false;
          overlay.querySelector('[data-cam="spin"]')?.classList.remove('active');
          this.setCameraView(mode);
        }
      });
    });
  }

  private bindEventBusToDom(): void {
    this.eventBus.on('character:changed', (state) => {
      const coatClass = state.hasLabCoat ? 'safe' : 'warn';
      const coatText = state.hasLabCoat ? '已穿實驗衣（可操作器材）' : '便服狀態（無實驗區權限）';

      this.overlayStatusContainer.innerHTML = `
        <span class="status-pill">${state.roleLabel} (${state.heightMeters.toFixed(2)}m)</span>
        <span class="status-pill ${coatClass}">${coatText}</span>
        <span class="status-pill">${state.motionLabel}</span>
      `;
    });

    this.eventBus.on('metrics:updated', ({ fps, triangles, drawCalls }) => {
      this.overlayMetricsEl.textContent = `FPS ${fps} · Tris ${triangles.toLocaleString()} · Calls ${drawCalls}`;
    });
  }

  // ---------------------------------------------------------------------------
  // Right-Side Interactive Control Panel
  // ---------------------------------------------------------------------------

  private renderControlPanel(): void {
    const cfg = this.activeConfig;
    const panel = this.elements.panelContainer;
    const prevScrollTop = panel.querySelector('.panel-scroll')?.scrollTop ?? 0;

    const presetsHtml = CHARACTER_PRESETS.map(
      (p) => `
      <button class="preset-btn ${p.id === this.activePresetId ? 'active' : ''}" data-preset="${p.id}">
        <span class="preset-name">${p.title}</span>
        <span class="preset-meta">${p.subtitle.split('·')[1]?.trim() ?? p.subtitle}</span>
      </button>`
    ).join('');

    const renderHairGroup = (group: 'female' | 'male' | 'unisex', label: string): string => {
      const opts = HAIR_STYLE_OPTIONS.filter((o) => o.group === group)
        .map(
          (opt) =>
            `<option value="${opt.value}" ${cfg.hairStyle === opt.value ? 'selected' : ''}>${opt.label}</option>`
        )
        .join('');
      return `<optgroup label="${label}">${opts}</optgroup>`;
    };

    const hairOptionsHtml =
      renderHairGroup('female', '女生長髮／中長髮／造型') +
      renderHairGroup('male', '男生短髮／油頭造型') +
      renderHairGroup('unisex', '中性／實驗室通用');

    const shoeButtonsHtml = SHOE_STYLE_OPTIONS.map(
      (opt) =>
        `<button class="seg-btn ${cfg.shoeStyle === opt.value ? 'active' : ''}" data-shoe="${opt.value}">${opt.label}</button>`
    ).join('');

    const shoeSwatches = SHOE_COLOR_PALETTE.map(
      (s) =>
        `<button class="swatch-btn ${cfg.shoeColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-shoe-color="${s.hex}"></button>`
    ).join('');

    const skirtButtonsHtml = BOTTOM_SKIRT_OPTIONS.map(
      (opt) =>
        `<button class="seg-btn ${cfg.bottomStyle === opt.value ? 'active' : ''}" data-bottom="${opt.value}">${opt.label}</button>`
    ).join('');

    const pantsButtonsHtml = BOTTOM_PANTS_OPTIONS.map(
      (opt) =>
        `<button class="seg-btn ${cfg.bottomStyle === opt.value ? 'active' : ''}" data-bottom="${opt.value}">${opt.label}</button>`
    ).join('');

    const bottomColorSwatches = BOTTOM_COLOR_PALETTE.map(
      (s) =>
        `<button class="swatch-btn ${cfg.bottomColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-bottom-color="${s.hex}"></button>`
    ).join('');

    const propOptionsHtml = PROP_OPTIONS.map(
      (opt) =>
        `<option value="${opt.id}" ${this.activePropId === opt.id ? 'selected' : ''}>${opt.label}</option>`
    ).join('');

    const baseHairSwatches = MORANDI_BASE_HAIR_PALETTE.map(
      (s) =>
        `<button class="swatch-btn ${cfg.baseHairColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-base-hair="${s.hex}"></button>`
    ).join('');

    const highlightHairSwatches = MORANDI_HIGHLIGHT_PALETTE.map(
      (s) =>
        `<button class="swatch-btn ${cfg.highlightHairColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-highlight-hair="${s.hex}"></button>`
    ).join('');

    const innerTopStyleButtons = INNER_TOP_STYLE_OPTIONS.map(
      (opt) =>
        `<button class="seg-btn ${cfg.innerTopStyle === opt.value ? 'active' : ''}" data-top="${opt.value}">${opt.label}</button>`
    ).join('');

    const innerTopSwatches = INNER_TOP_PALETTE.map(
      (s) =>
        `<button class="swatch-btn ${cfg.innerTopColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-inner-color="${s.hex}"></button>`
    ).join('');

    const ribbonSwatches = [
      { name: '酒紅絲帶', hex: '#9e3b4e' },
      { name: '霧玫瑰粉', hex: '#c97b8e' },
      { name: '深海軍藍', hex: '#2f4569' },
      { name: '焦糖奶茶', hex: '#b57b52' },
      { name: '墨綠絲帶', hex: '#376b5a' },
      { name: '經典黑', hex: '#28303d' },
    ]
      .map(
        (s) =>
          `<button class="swatch-btn ${cfg.tieColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
            style="background:${s.hex}" title="${s.name}" data-tie-color="${s.hex}"></button>`
      )
      .join('');

    const showRibbonRow =
      cfg.innerTopStyle === 'blouse_bow' || cfg.innerTopStyle === 'shirt_tie';

    const gloveSwatches = GLOVE_COLOR_PALETTE.map(
      (s) =>
        `<button class="swatch-btn ${cfg.gloveColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-glove-color="${s.hex}"></button>`
    ).join('');

    const liquidSwatches = LIQUID_SWATCHES.map(
      (s) =>
        `<button class="swatch-btn ${this.activeLiquidColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-liquid-color="${s.hex}"></button>`
    ).join('');

    const quickProps: Array<{ id: PropId; label: string }> = [
      { id: 'none', label: '空手' },
      { id: 'pipette_blue', label: '吸管(藍)' },
      { id: 'pipette_yellow', label: '吸管(黃)' },
      { id: 'clipboard', label: '紀錄板' },
      { id: 'petri_dish', label: '培養皿' },
      { id: 'erlenmeyer_flask', label: '三角燒瓶' },
    ];

    const quickPropsHtml = quickProps
      .map(
        (qp) =>
          `<button class="seg-btn ${this.activePropId === qp.id ? 'active' : ''}" data-quick-prop="${qp.id}">${qp.label}</button>`
      )
      .join('');

    const showLiquidRow =
      this.activePropId === 'erlenmeyer_flask' || this.activePropId === 'serum_bottle';

    const buildLabel =
      cfg.bodyBuild < 0.93 ? '纖瘦' : cfg.bodyBuild > 1.09 ? '微胖' : '標準';
    const heightLabel =
      cfg.heightScale < 0.95 ? '嬌小' : cfg.heightScale > 1.04 ? '高挑' : '標準';

    panel.innerHTML = `
      <header class="panel-header">
        <h1>任天堂公仔風 · 角色檢視沙盒</h1>
        <p>可即時檢視男女妝容差異、胖瘦高矮體型、13 款長短髮、鞋款與實驗器材</p>
      </header>
      <div class="panel-scroll">
        <!-- 1. 五類身分預設檔 -->
        <section class="panel-section">
          <div class="section-title">
            <span>1. 五類身分預設檔</span>
            <span class="section-subtitle">Role Presets</span>
          </div>
          <div class="preset-grid">${presetsHtml}</div>
        </section>

        <!-- 2. 性別、妝容、體型胖瘦高矮與 13 款髮型 -->
        <section class="panel-section">
          <div class="section-title">
            <span>2. 性別妝容、體型與髮型</span>
            <span class="section-subtitle">Gender · Build · Hair</span>
          </div>

          <div class="field-row">
            <div class="field-label">性別設定（自動連動妝容／輪廓／髮型）</div>
            <div class="seg-group">
              <button class="seg-btn ${cfg.gender === 'male' ? 'active' : ''}" data-gender="male">男性</button>
              <button class="seg-btn ${cfg.gender === 'female' ? 'active' : ''}" data-gender="female">女性</button>
              <button class="seg-btn ${cfg.gender === 'neutral' ? 'active' : ''}" data-gender="neutral">中性</button>
            </div>
          </div>

          <div class="toggle-grid">
            <button class="toggle-chip ${cfg.hasMakeup ? 'active' : ''}" data-toggle="makeup">
              <span>女妝（誇張睫毛／唇彩）</span><span class="toggle-dot"></span>
            </button>
            <button class="toggle-chip ${cfg.hasBlush ? 'active' : ''}" data-toggle="blush">
              <span>可愛腮紅</span><span class="toggle-dot"></span>
            </button>
          </div>

          <div class="field-row">
            <div class="field-label">
              <span>體型胖瘦與啤酒肚特徵</span>
              <span class="val">${buildLabel} · ${cfg.bodyBuild.toFixed(2)}x${cfg.hasBeerBelly ? ' · 啤酒肚' : ''}</span>
            </div>
            <div class="seg-group">
              <button class="seg-btn ${cfg.bodyBuild < 0.93 && !cfg.hasBeerBelly ? 'active' : ''}" data-build="0.86" data-belly="false">纖瘦</button>
              <button class="seg-btn ${cfg.bodyBuild >= 0.93 && cfg.bodyBuild <= 1.09 && !cfg.hasBeerBelly ? 'active' : ''}" data-build="1.0" data-belly="false">標準</button>
              <button class="seg-btn ${cfg.bodyBuild > 1.09 || cfg.hasBeerBelly ? 'active' : ''}" data-build="1.20" data-belly="true">微胖啤酒肚</button>
            </div>
            <input class="range-slider" type="range" min="0.80" max="1.28" step="0.02" value="${cfg.bodyBuild}" data-control="build-slider" />
          </div>

          <div class="toggle-grid">
            <button class="toggle-chip ${cfg.hasBeerBelly ? 'active' : ''}" data-toggle="belly">
              <span>立體啤酒肚</span><span class="toggle-dot"></span>
            </button>
            <button class="toggle-chip ${cfg.facialHair !== 'none' ? 'active' : ''}" data-toggle="fhair-cycle">
              <span>鬍鬚：${cfg.facialHair === 'none' ? '無' : cfg.facialHair === 'mustache' ? '八字鬍' : '短鬚'}</span><span class="toggle-dot"></span>
            </button>
          </div>

          <div class="field-row">
            <div class="field-label">
              <span>身高高矮</span>
              <span class="val">${heightLabel} · ${this.character.getHeightMeters().toFixed(2)}m</span>
            </div>
            <div class="seg-group">
              <button class="seg-btn ${cfg.heightScale < 0.95 ? 'active' : ''}" data-height="0.89">嬌小</button>
              <button class="seg-btn ${cfg.heightScale >= 0.95 && cfg.heightScale <= 1.04 ? 'active' : ''}" data-height="1.0">標準</button>
              <button class="seg-btn ${cfg.heightScale > 1.04 ? 'active' : ''}" data-height="1.10">高挑</button>
            </div>
            <input class="range-slider" type="range" min="0.84" max="1.14" step="0.01" value="${cfg.heightScale}" data-control="height-slider" />
          </div>

          <div class="field-row">
            <div class="field-label">五官表情</div>
            <div class="seg-group">
              <button class="seg-btn ${cfg.expression === 'normal' ? 'active' : ''}" data-expr="normal">自然</button>
              <button class="seg-btn ${cfg.expression === 'happy' ? 'active' : ''}" data-expr="happy">微笑</button>
              <button class="seg-btn ${cfg.expression === 'smug' ? 'active' : ''}" data-expr="smug">屁孩壞笑</button>
              <button class="seg-btn ${cfg.expression === 'focused' ? 'active' : ''}" data-expr="focused">專注</button>
              <button class="seg-btn ${cfg.expression === 'angry' ? 'active' : ''}" data-expr="angry">生氣</button>
              <button class="seg-btn ${cfg.expression === 'tired' ? 'active' : ''}" data-expr="tired">黑眼圈</button>
              <button class="seg-btn ${cfg.expression === 'confused' ? 'active' : ''}" data-expr="confused">流汗</button>
            </div>
          </div>

          <div class="field-row">
            <div class="field-label">下半身：裙裝（4 款）</div>
            <div class="seg-group">${skirtButtonsHtml}</div>
          </div>

          <div class="field-row">
            <div class="field-label">下半身：褲裝（4 款）</div>
            <div class="seg-group">${pantsButtonsHtml}</div>
          </div>

          <div class="field-row">
            <div class="field-label">下半身配色<span class="val">${cfg.bottomColor}</span></div>
            <div class="swatch-row">
              ${bottomColorSwatches}
              <input class="color-picker-inline" type="color" value="${cfg.bottomColor}" data-color="bottom-color" title="自訂下著色" />
            </div>
          </div>

          <div class="field-row">
            <div class="field-label">模組化髮型（共 13 款：含長髮、及肩髮、男短髮）</div>
            <select class="control-select" data-control="hair-style">${hairOptionsHtml}</select>
          </div>

          <div class="field-row">
            <div class="field-label">雙色染髮與挑染模式</div>
            <div class="seg-group">
              <button class="seg-btn ${cfg.highlightMode === 'none' ? 'active' : ''}" data-hmode="none">單色</button>
              <button class="seg-btn ${cfg.highlightMode === 'ombre' ? 'active' : ''}" data-hmode="ombre">髮尾漸層</button>
              <button class="seg-btn ${cfg.highlightMode === 'streaks' ? 'active' : ''}" data-hmode="streaks">耳圈/瀏海</button>
              <button class="seg-btn ${cfg.highlightMode === 'both' ? 'active' : ''}" data-hmode="both">全雙色</button>
            </div>
          </div>

          <div class="field-row">
            <div class="field-label">主髮色<span class="val">${cfg.baseHairColor}</span></div>
            <div class="swatch-row">
              ${baseHairSwatches}
              <input class="color-picker-inline" type="color" value="${cfg.baseHairColor}" data-color="base-hair" title="自訂主髮色" />
            </div>
          </div>

          <div class="field-row">
            <div class="field-label">挑染／漸層副髮色<span class="val">${cfg.highlightHairColor}</span></div>
            <div class="swatch-row">
              ${highlightHairSwatches}
              <input class="color-picker-inline" type="color" value="${cfg.highlightHairColor}" data-color="highlight-hair" title="自訂挑染色" />
            </div>
          </div>

          <div class="field-row">
            <div class="field-label">鞋子款式（球鞋／皮鞋／靴子／高跟鞋）</div>
            <div class="seg-group">${shoeButtonsHtml}</div>
            <div class="swatch-row">${shoeSwatches}</div>
          </div>
        </section>

        <!-- 3. 雙層服裝與實驗室防護裝備（無口罩） -->
        <section class="panel-section">
          <div class="section-title">
            <span>3. 穿／脫實驗衣與防護裝備</span>
            <span class="section-subtitle">Biosafety Layer</span>
          </div>

          <div class="bio-banner ${cfg.hasLabCoat ? 'allowed' : 'blocked'}">
            ${
              cfg.hasLabCoat
                ? '✅ 生物安全狀態：已穿實驗衣（允許操作無菌台與抓取實驗器材）'
                : '⚠️ 生物安全狀態：未穿實驗衣（正式遊戲將阻擋抓取器材並引導考核）'
            }
          </div>

          <div class="toggle-grid">
            <button class="toggle-chip ${cfg.hasLabCoat ? 'active' : ''}" data-toggle="labcoat">
              <span>白色實驗衣</span><span class="toggle-dot"></span>
            </button>
            <button class="toggle-chip ${cfg.hasGloves ? 'active' : ''}" data-toggle="gloves">
              <span>丁腈手套</span><span class="toggle-dot"></span>
            </button>
            <button class="toggle-chip ${cfg.hasGlasses ? 'active' : ''}" data-toggle="glasses">
              <span>眼鏡</span><span class="toggle-dot"></span>
            </button>
            <button class="toggle-chip ${cfg.hasIdBadge ? 'active' : ''}" data-toggle="badge">
              <span>門禁識別證</span><span class="toggle-dot"></span>
            </button>
          </div>

          <div class="field-row">
            <div class="field-label">內搭上衣款式（共 7 款：含蝴蝶結／針織／高領／開襟）</div>
            <div class="seg-group">${innerTopStyleButtons}</div>
          </div>

          <div class="field-row">
            <div class="field-label">內搭上衣配色（12 色＋自訂）<span class="val">${cfg.innerTopColor}</span></div>
            <div class="swatch-row">
              ${innerTopSwatches}
              <input class="color-picker-inline" type="color" value="${cfg.innerTopColor}" data-color="inner-top" title="自訂內搭色" />
            </div>
          </div>

          ${
            showRibbonRow
              ? `<div class="field-row">
                  <div class="field-label">蝴蝶結／領帶配色</div>
                  <div class="swatch-row">${ribbonSwatches}</div>
                </div>`
              : ''
          }

          <div class="field-row">
            <div class="field-label">手套配色</div>
            <div class="swatch-row">${gloveSwatches}</div>
          </div>
        </section>

        <!-- 4. 實驗器材持握與走跑動畫測試 -->
        <section class="panel-section">
          <div class="section-title">
            <span>4. 實驗器材與走跑動畫測試</span>
            <span class="section-subtitle">Props &amp; Locomotion</span>
          </div>

          <div class="field-row">
            <div class="field-label">常用器材快捷切換</div>
            <div class="seg-group">${quickPropsHtml}</div>
          </div>

          <div class="field-row">
            <div class="field-label">完整實驗器材庫（單手／雙手端持）</div>
            <select class="control-select" data-control="prop-select">${propOptionsHtml}</select>
          </div>

          ${
            showLiquidRow
              ? `<div class="field-row">
                  <div class="field-label">液體／培養基顏色</div>
                  <div class="swatch-row">${liquidSwatches}</div>
                </div>`
              : ''
          }

          <div class="field-row">
            <div class="field-label">
              <span>動作狀態與移動速率</span>
              <span class="val">${this.activeSpeed.toFixed(1)} m/s</span>
            </div>
            <div class="seg-group">
              <button class="seg-btn ${this.activeMotion === 'idle' ? 'active' : ''}" data-motion="idle">待機 Idle</button>
              <button class="seg-btn ${this.activeMotion === 'walk' ? 'active' : ''}" data-motion="walk">行走 Walk</button>
              <button class="seg-btn ${this.activeMotion === 'run' ? 'active' : ''}" data-motion="run">奔跑 Run</button>
            </div>
            <input class="range-slider" type="range" min="0" max="5" step="0.1" value="${this.activeSpeed}" data-control="speed-slider" />
          </div>
        </section>
      </div>
    `;

    const scrollEl = panel.querySelector('.panel-scroll');
    if (scrollEl) {
      scrollEl.scrollTop = prevScrollTop;
    }

    this.attachPanelListeners(panel);
  }

  private attachPanelListeners(panel: HTMLElement): void {
    panel.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => this.selectPreset(btn.dataset.preset!));
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-gender]').forEach((btn) => {
      btn.addEventListener('click', () => this.applyGenderPreset(btn.dataset.gender as GenderType));
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-build]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const build = parseFloat(btn.dataset.build!);
        const belly = btn.dataset.belly === 'true';
        this.updateConfig({ bodyBuild: build, hasBeerBelly: belly });
      });
    });

    panel.querySelector<HTMLInputElement>('[data-control="build-slider"]')?.addEventListener(
      'input',
      (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        this.updateConfig({ bodyBuild: val }, false);
        const valEl = (e.target as HTMLInputElement).closest('.field-row')?.querySelector('.val');
        const label = val < 0.93 ? '纖瘦' : val > 1.09 ? '微胖' : '標準';
        if (valEl) {
          valEl.textContent = `${label} · ${val.toFixed(2)}x${this.activeConfig.hasBeerBelly ? ' · 啤酒肚' : ''}`;
        }
      }
    );

    panel.querySelectorAll<HTMLButtonElement>('[data-height]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ heightScale: parseFloat(btn.dataset.height!) })
      );
    });

    panel.querySelector<HTMLInputElement>('[data-control="height-slider"]')?.addEventListener(
      'input',
      (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        this.updateConfig({ heightScale: val }, false);
        const valEl = (e.target as HTMLInputElement).closest('.field-row')?.querySelector('.val');
        const label = val < 0.95 ? '嬌小' : val > 1.04 ? '高挑' : '標準';
        if (valEl) valEl.textContent = `${label} · ${this.character.getHeightMeters().toFixed(2)}m`;
      }
    );

    panel.querySelectorAll<HTMLButtonElement>('[data-expr]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const expr = btn.dataset.expr as FacialExpression;
        this.updateConfig({ expression: expr, hasEyeBags: expr === 'tired' });
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-fhair]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ facialHair: btn.dataset.fhair as FacialHairType })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-bottom]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ bottomStyle: btn.dataset.bottom as BottomStyle })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-bottom-color]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ bottomColor: btn.dataset.bottomColor! })
      );
    });

    panel.querySelector<HTMLInputElement>('[data-color="bottom-color"]')?.addEventListener(
      'input',
      (e) => {
        this.updateConfig({ bottomColor: (e.target as HTMLInputElement).value }, false);
      }
    );

    panel.querySelector<HTMLSelectElement>('[data-control="hair-style"]')?.addEventListener(
      'change',
      (e) => {
        const value = (e.target as HTMLSelectElement).value as HairStyle;
        this.updateConfig({ hairStyle: value });
      }
    );

    panel.querySelectorAll<HTMLButtonElement>('[data-hmode]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ highlightMode: btn.dataset.hmode as HighlightMode })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-base-hair]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ baseHairColor: btn.dataset.baseHair! })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-highlight-hair]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ highlightHairColor: btn.dataset.highlightHair! })
      );
    });

    panel.querySelector<HTMLInputElement>('[data-color="base-hair"]')?.addEventListener(
      'input',
      (e) => {
        this.updateConfig({ baseHairColor: (e.target as HTMLInputElement).value }, false);
      }
    );

    panel.querySelector<HTMLInputElement>('[data-color="highlight-hair"]')?.addEventListener(
      'input',
      (e) => {
        this.updateConfig({ highlightHairColor: (e.target as HTMLInputElement).value }, false);
      }
    );

    panel.querySelectorAll<HTMLButtonElement>('[data-shoe]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ shoeStyle: btn.dataset.shoe as ShoeStyle })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-shoe-color]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ shoeColor: btn.dataset.shoeColor! })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggle;
        const cfg = this.activeConfig;
        if (key === 'labcoat') this.updateConfig({ hasLabCoat: !cfg.hasLabCoat });
        else if (key === 'gloves') this.updateConfig({ hasGloves: !cfg.hasGloves });
        else if (key === 'glasses') this.updateConfig({ hasGlasses: !cfg.hasGlasses });
        else if (key === 'badge') this.updateConfig({ hasIdBadge: !cfg.hasIdBadge });
        else if (key === 'blush') this.updateConfig({ hasBlush: !cfg.hasBlush });
        else if (key === 'makeup') this.updateConfig({ hasMakeup: !cfg.hasMakeup });
        else if (key === 'belly') {
          const nextBelly = !cfg.hasBeerBelly;
          this.updateConfig({
            hasBeerBelly: nextBelly,
            bodyBuild: nextBelly ? Math.max(cfg.bodyBuild, 1.16) : Math.min(cfg.bodyBuild, 1.0),
          });
        } else if (key === 'fhair-cycle') {
          const order: FacialHairType[] = ['none', 'mustache', 'beard'];
          const next = order[(order.indexOf(cfg.facialHair) + 1) % order.length];
          this.updateConfig({ facialHair: next });
        }
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-top]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ innerTopStyle: btn.dataset.top as InnerTopStyle })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-inner-color]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ innerTopColor: btn.dataset.innerColor! })
      );
    });

    panel.querySelector<HTMLInputElement>('[data-color="inner-top"]')?.addEventListener(
      'input',
      (e) => {
        this.updateConfig({ innerTopColor: (e.target as HTMLInputElement).value }, false);
      }
    );

    panel.querySelectorAll<HTMLButtonElement>('[data-tie-color]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ tieColor: btn.dataset.tieColor! })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-glove-color]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateConfig({ gloveColor: btn.dataset.gloveColor!, hasGloves: true })
      );
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-quick-prop]').forEach((btn) => {
      btn.addEventListener('click', () => this.applyProp(btn.dataset.quickProp as PropId));
    });

    panel.querySelector<HTMLSelectElement>('[data-control="prop-select"]')?.addEventListener(
      'change',
      (e) => {
        this.applyProp((e.target as HTMLSelectElement).value as PropId);
      }
    );

    panel.querySelectorAll<HTMLButtonElement>('[data-liquid-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeLiquidColor = btn.dataset.liquidColor!;
        this.applyProp(this.activePropId);
      });
    });

    panel.querySelectorAll<HTMLButtonElement>('[data-motion]').forEach((btn) => {
      btn.addEventListener('click', () => this.setMotion(btn.dataset.motion as MotionPreset));
    });

    panel.querySelector<HTMLInputElement>('[data-control="speed-slider"]')?.addEventListener(
      'input',
      (e) => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        this.activeSpeed = val;
        this.activeMotion = val < 0.2 ? 'idle' : val < 3.2 ? 'walk' : 'run';
        this.emitCharacterState();
        const valEl = (e.target as HTMLInputElement)
          .closest('.field-row')
          ?.querySelector('.val');
        if (valEl) valEl.textContent = `${val.toFixed(1)} m/s`;
      }
    );
  }
}
