import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BOTTOM_COLOR_PALETTE,
  BOTTOM_PANTS_OPTIONS,
  BOTTOM_SKIRT_OPTIONS,
  cloneCharacterConfig,
  HAIR_STYLE_OPTIONS,
  INNER_TOP_PALETTE,
  INNER_TOP_STYLE_OPTIONS,
  MORANDI_BASE_HAIR_PALETTE,
  MORANDI_HIGHLIGHT_PALETTE,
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
  type ShoeStyle,
} from '../data/characterRoster';
import { LabCharacter } from '../world/LabCharacter';

const FEMALE_HAIRS: HairStyle[] = [
  'long_straight',
  'shoulder_length',
  'long_wavy',
  'bob',
  'high_ponytail',
  'bun',
  'double_bun',
];

const MALE_HAIRS: HairStyle[] = ['short_messy', 'side_part', 'buzz_undercut', 'slick_back', 'short_neat'];

const RIBBON_SWATCHES = [
  { name: '酒紅絲帶', hex: '#9e3b4e' },
  { name: '霧玫瑰粉', hex: '#c97b8e' },
  { name: '深海軍藍', hex: '#2f4569' },
  { name: '焦糖奶茶', hex: '#b57b52' },
  { name: '墨綠絲帶', hex: '#376b5a' },
  { name: '經典黑', hex: '#28303d' },
];

export interface CustomizerOpenOptions {
  initialConfig: CharacterConfig;
  /** True on first visit when localStorage has no profile yet (blocks cancel until saved) */
  isFirstTime: boolean;
  onConfirm: (config: CharacterConfig) => void;
  onCancel?: () => void;
}

/**
 * Full-featured Nintendo-style Player Avatar Customizer Modal with live 360° 3D preview.
 * Used for both first-time onboarding (when localStorage is empty) and in-game wardrobe edits.
 */
export class CharacterCustomizerModal {
  private readonly host: HTMLElement;
  private modalEl: HTMLElement | null = null;
  private controlsContainer: HTMLElement | null = null;

  // Dedicated lightweight 3D preview stage (disposed cleanly on close)
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private orbit: OrbitControls | null = null;
  private previewChar: LabCharacter | null = null;
  private previewClock = new THREE.Clock();
  private rafId = 0;

  private draftConfig!: CharacterConfig;
  private isFirstTime = true;
  private onConfirmCb: ((cfg: CharacterConfig) => void) | null = null;
  private onCancelCb: (() => void) | null = null;

  constructor(hostContainer: HTMLElement) {
    this.host = hostContainer;
  }

  public isOpen(): boolean {
    return this.modalEl !== null;
  }

  public open(options: CustomizerOpenOptions): void {
    this.close();

    this.draftConfig = cloneCharacterConfig(options.initialConfig);
    this.isFirstTime = options.isFirstTime;
    this.onConfirmCb = options.onConfirm;
    this.onCancelCb = options.onCancel ?? null;

    const modal = document.createElement('div');
    modal.className = 'customizer-backdrop';
    modal.innerHTML = `
      <div class="customizer-dialog" role="dialog" aria-modal="true" aria-label="玩家人物造型設定">
        <div class="customizer-preview-col">
          <div class="customizer-preview-header">
            <span class="phase-pill">${this.isFirstTime ? '歡迎加入實驗室' : '造型更衣室'}</span>
            <h2>${this.isFirstTime ? '建立你的實驗室角色' : '調整玩家人物造型'}</h2>
            <p>拖曳滑鼠可 360° 旋轉檢視，滾輪可縮放</p>
          </div>
          <div class="customizer-canvas-wrap">
            <canvas data-role="preview-canvas"></canvas>
          </div>
          <div class="customizer-preview-actions">
            <button type="button" class="cam-btn" data-action="randomize">🎲 隨機搭配造型</button>
          </div>
        </div>

        <div class="customizer-form-col">
          <div class="customizer-scroll" data-role="controls-scroll"></div>
          <div class="customizer-footer">
            ${
              this.isFirstTime
                ? ''
                : '<button type="button" class="customizer-btn secondary" data-action="cancel">取消</button>'
            }
            <button type="button" class="customizer-btn primary" data-action="confirm">
              ${this.isFirstTime ? '✨ 完成設定，進入實驗室！' : '💾 套用造型並存檔'}
            </button>
          </div>
        </div>
      </div>
    `;

    this.host.appendChild(modal);
    this.modalEl = modal;
    this.controlsContainer = modal.querySelector('[data-role="controls-scroll"]') as HTMLElement;

    const previewCanvas = modal.querySelector('[data-role="preview-canvas"]') as HTMLCanvasElement;
    this.initPreview3D(previewCanvas);
    this.renderFormControls();

    modal.querySelector('[data-action="randomize"]')?.addEventListener('click', () => {
      this.randomizeDraft();
    });

    modal.querySelector('[data-action="cancel"]')?.addEventListener('click', () => {
      const cancel = this.onCancelCb;
      this.close();
      cancel?.();
    });

    modal.querySelector('[data-action="confirm"]')?.addEventListener('click', () => {
      const finalConfig = cloneCharacterConfig(this.draftConfig);
      finalConfig.name = finalConfig.name.trim().slice(0, 16) || '碩一新生';
      const confirm = this.onConfirmCb;
      this.close();
      confirm?.(finalConfig);
    });
  }

  public close(): void {
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;

    if (this.orbit) {
      this.orbit.dispose();
      this.orbit = null;
    }
    if (this.previewChar) {
      this.previewChar.dispose();
      this.previewChar = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;

    if (this.modalEl && this.modalEl.parentElement) {
      this.modalEl.parentElement.removeChild(this.modalEl);
    }
    this.modalEl = null;
    this.controlsContainer = null;
  }

  // ---------------------------------------------------------------------------
  // Live 3D Avatar Preview Stage
  // ---------------------------------------------------------------------------

  private initPreview3D(canvas: HTMLCanvasElement): void {
    const parent = canvas.parentElement;
    const width = parent?.clientWidth || 340;
    const height = parent?.clientHeight || 420;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c7e3f5');

    this.camera = new THREE.PerspectiveCamera(34, width / Math.max(height, 1), 0.1, 30);
    this.camera.position.set(0.65, 1.48, 3.35);

    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.enablePan = false;
    this.orbit.target.set(0, 0.9, 0);
    this.orbit.minDistance = 1.6;
    this.orbit.maxDistance = 5.2;
    this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.orbit.update();

    const hemi = new THREE.HemisphereLight('#ffffff', '#94b3cc', 1.35);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff8eb', 1.5);
    key.position.set(2.8, 5.2, 3.6);
    key.castShadow = true;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#b5e3ff', 0.6);
    rim.position.set(-2.8, 2.4, -2.6);
    this.scene.add(rim);

    // Cute miniature plinth under avatar
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.86, 0.08, 36),
      new THREE.MeshStandardMaterial({ color: '#f3f7fb', roughness: 0.5 })
    );
    plinth.position.y = -0.04;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.68, 0.73, 36),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.scene.add(ring);

    this.previewChar = new LabCharacter(this.draftConfig);
    this.scene.add(this.previewChar.root);

    this.previewClock.start();
    const tick = (): void => {
      if (!this.renderer || !this.scene || !this.camera || !this.orbit || !this.previewChar) return;
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min(this.previewClock.getDelta(), 0.05);
      this.previewChar.update(dt, 0);
      this.orbit.update();
      this.renderer.render(this.scene, this.camera);
    };
    tick();
  }

  // ---------------------------------------------------------------------------
  // Form Controls Rendering & Binding
  // ---------------------------------------------------------------------------

  private updateDraft(patch: Partial<CharacterConfig>, rerender = true): void {
    this.draftConfig = { ...this.draftConfig, ...patch };
    this.previewChar?.applyConfig(patch);
    if (rerender) {
      this.renderFormControls();
    }
  }

  private applyGenderChange(gender: GenderType): void {
    const cfg = this.draftConfig;
    const patch: Partial<CharacterConfig> = { gender };
    if (gender === 'female') {
      patch.facialHair = 'none';
      patch.hasBlush = true;
      patch.hasMakeup = true;
      patch.hasBeerBelly = false;
      patch.bodyBuild = Math.min(cfg.bodyBuild, 0.94);
      if (MALE_HAIRS.includes(cfg.hairStyle)) {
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
        patch.bottomStyle = 'pants';
      }
      if (FEMALE_HAIRS.includes(cfg.hairStyle)) {
        patch.hairStyle = 'side_part';
      }
      if (cfg.shoeStyle === 'heels') {
        patch.shoeStyle = 'sneakers';
      }
    } else {
      patch.facialHair = 'none';
      patch.hasMakeup = false;
    }
    this.updateDraft(patch, true);
  }

  private randomizeDraft(): void {
    const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const gender = pick<GenderType>(['male', 'female']);
    const isFemale = gender === 'female';
    const hairPool = isFemale ? FEMALE_HAIRS : MALE_HAIRS;
    const bottomPool: BottomStyle[] = isFemale
      ? ['long_skirt', 'knee_skirt', 'short_skirt', 'mini_skirt', 'skinny_pants', 'baggy_jeans']
      : ['pants', 'shorts', 'skinny_pants', 'baggy_jeans'];
    const topPool: InnerTopStyle[] = isFemale
      ? ['blouse_bow', 'vneck_knit', 'turtleneck', 'cardigan', 'collar_shirt', 'tshirt']
      : ['tshirt', 'collar_shirt', 'shirt_tie', 'vneck_knit'];
    const shoePool: ShoeStyle[] = isFemale
      ? ['heels', 'boots', 'sneakers']
      : ['sneakers', 'loafers', 'boots'];

    const chubbyMale = !isFemale && Math.random() < 0.25;
    this.updateDraft({
      gender,
      heightScale: Number((0.91 + Math.random() * 0.16).toFixed(2)),
      bodyBuild: chubbyMale ? 1.2 : Number((isFemale ? 0.86 + Math.random() * 0.1 : 0.94 + Math.random() * 0.14).toFixed(2)),
      hasBeerBelly: chubbyMale,
      hasMakeup: isFemale,
      hasBlush: isFemale,
      facialHair: 'none',
      hasGlasses: Math.random() < 0.35,
      expression: pick<FacialExpression>(['normal', 'happy', 'focused', 'smug', 'confused']),
      hairStyle: pick(hairPool),
      baseHairColor: pick(MORANDI_BASE_HAIR_PALETTE).hex,
      highlightHairColor: pick(MORANDI_HIGHLIGHT_PALETTE).hex,
      highlightMode: pick<HighlightMode>(['none', 'streaks', 'ombre', 'both']),
      innerTopStyle: pick(topPool),
      innerTopColor: pick(INNER_TOP_PALETTE).hex,
      tieColor: pick(RIBBON_SWATCHES).hex,
      bottomStyle: pick(bottomPool),
      bottomColor: pick(BOTTOM_COLOR_PALETTE).hex,
      shoeStyle: pick(shoePool),
      shoeColor: pick(SHOE_COLOR_PALETTE).hex,
    });
  }

  private renderFormControls(): void {
    if (!this.controlsContainer) return;
    const cfg = this.draftConfig;
    const prevScroll = this.controlsContainer.scrollTop;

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
      renderHairGroup('female', '女生髮型') +
      renderHairGroup('male', '男生髮型') +
      renderHairGroup('unisex', '中性／通用');

    const baseHairSwatches = MORANDI_BASE_HAIR_PALETTE.map(
      (s) =>
        `<button type="button" class="swatch-btn ${cfg.baseHairColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-base-hair="${s.hex}"></button>`
    ).join('');

    const highlightHairSwatches = MORANDI_HIGHLIGHT_PALETTE.map(
      (s) =>
        `<button type="button" class="swatch-btn ${cfg.highlightHairColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-highlight-hair="${s.hex}"></button>`
    ).join('');

    const topButtons = INNER_TOP_STYLE_OPTIONS.map(
      (o) =>
        `<button type="button" class="seg-btn ${cfg.innerTopStyle === o.value ? 'active' : ''}" data-top="${o.value}">${o.label}</button>`
    ).join('');

    const topSwatches = INNER_TOP_PALETTE.map(
      (s) =>
        `<button type="button" class="swatch-btn ${cfg.innerTopColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-top-color="${s.hex}"></button>`
    ).join('');

    const ribbonSwatches = RIBBON_SWATCHES.map(
      (s) =>
        `<button type="button" class="swatch-btn ${cfg.tieColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-tie-color="${s.hex}"></button>`
    ).join('');

    const skirtButtons = BOTTOM_SKIRT_OPTIONS.map(
      (o) =>
        `<button type="button" class="seg-btn ${cfg.bottomStyle === o.value ? 'active' : ''}" data-bottom="${o.value}">${o.label}</button>`
    ).join('');

    const pantsButtons = BOTTOM_PANTS_OPTIONS.map(
      (o) =>
        `<button type="button" class="seg-btn ${cfg.bottomStyle === o.value ? 'active' : ''}" data-bottom="${o.value}">${o.label}</button>`
    ).join('');

    const bottomSwatches = BOTTOM_COLOR_PALETTE.map(
      (s) =>
        `<button type="button" class="swatch-btn ${cfg.bottomColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-bottom-color="${s.hex}"></button>`
    ).join('');

    const shoeButtons = SHOE_STYLE_OPTIONS.map(
      (o) =>
        `<button type="button" class="seg-btn ${cfg.shoeStyle === o.value ? 'active' : ''}" data-shoe="${o.value}">${o.label}</button>`
    ).join('');

    const shoeSwatches = SHOE_COLOR_PALETTE.map(
      (s) =>
        `<button type="button" class="swatch-btn ${cfg.shoeColor.toLowerCase() === s.hex.toLowerCase() ? 'active' : ''}"
          style="background:${s.hex}" title="${s.name}" data-shoe-color="${s.hex}"></button>`
    ).join('');

    const showRibbonRow = cfg.innerTopStyle === 'blouse_bow' || cfg.innerTopStyle === 'shirt_tie';

    this.controlsContainer.innerHTML = `
      <div class="panel-section">
        <div class="section-title"><span>基本資料與性別</span><span class="section-subtitle">Profile</span></div>
        <div class="field-row">
          <div class="field-label">玩家暱稱（顯示於遊戲介面）</div>
          <input type="text" class="customizer-text-input" maxlength="16" placeholder="輸入你的實驗室暱稱..." value="${this.escapeAttr(cfg.name)}" data-control="nickname" />
        </div>
        <div class="field-row">
          <div class="field-label">性別</div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${cfg.gender === 'male' ? 'active' : ''}" data-gender="male">男性</button>
            <button type="button" class="seg-btn ${cfg.gender === 'female' ? 'active' : ''}" data-gender="female">女性</button>
            <button type="button" class="seg-btn ${cfg.gender === 'neutral' ? 'active' : ''}" data-gender="neutral">中性</button>
          </div>
        </div>
        <div class="toggle-grid">
          <button type="button" class="toggle-chip ${cfg.hasMakeup ? 'active' : ''}" data-toggle="makeup">
            <span>女妝（睫毛／唇彩）</span><span class="toggle-dot"></span>
          </button>
          <button type="button" class="toggle-chip ${cfg.hasBlush ? 'active' : ''}" data-toggle="blush">
            <span>可愛腮紅</span><span class="toggle-dot"></span>
          </button>
          <button type="button" class="toggle-chip ${cfg.hasGlasses ? 'active' : ''}" data-toggle="glasses">
            <span>戴眼鏡</span><span class="toggle-dot"></span>
          </button>
          <button type="button" class="toggle-chip ${cfg.hasBeerBelly ? 'active' : ''}" data-toggle="belly">
            <span>立體啤酒肚</span><span class="toggle-dot"></span>
          </button>
        </div>
        <div class="field-row">
          <div class="field-label">五官表情</div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${cfg.expression === 'normal' ? 'active' : ''}" data-expr="normal">自然</button>
            <button type="button" class="seg-btn ${cfg.expression === 'happy' ? 'active' : ''}" data-expr="happy">微笑</button>
            <button type="button" class="seg-btn ${cfg.expression === 'smug' ? 'active' : ''}" data-expr="smug">屁孩壞笑</button>
            <button type="button" class="seg-btn ${cfg.expression === 'focused' ? 'active' : ''}" data-expr="focused">專注</button>
            <button type="button" class="seg-btn ${cfg.expression === 'angry' ? 'active' : ''}" data-expr="angry">生氣</button>
            <button type="button" class="seg-btn ${cfg.expression === 'confused' ? 'active' : ''}" data-expr="confused">流汗</button>
          </div>
        </div>
        <div class="field-row">
          <div class="field-label"><span>體型胖瘦</span><span class="val">${cfg.bodyBuild.toFixed(2)}x</span></div>
          <input class="range-slider" type="range" min="0.82" max="1.26" step="0.02" value="${cfg.bodyBuild}" data-control="build" />
        </div>
        <div class="field-row">
          <div class="field-label"><span>身高比例</span><span class="val">${(1.7 * cfg.heightScale).toFixed(2)} m</span></div>
          <input class="range-slider" type="range" min="0.86" max="1.12" step="0.01" value="${cfg.heightScale}" data-control="height" />
        </div>
      </div>

      <div class="panel-section">
        <div class="section-title"><span>髮型與雙色挑染</span><span class="section-subtitle">Hairstyle</span></div>
        <div class="field-row">
          <select class="control-select" data-control="hair">${hairOptionsHtml}</select>
        </div>
        <div class="field-row">
          <div class="seg-group">
            <button type="button" class="seg-btn ${cfg.highlightMode === 'none' ? 'active' : ''}" data-hmode="none">單色</button>
            <button type="button" class="seg-btn ${cfg.highlightMode === 'ombre' ? 'active' : ''}" data-hmode="ombre">髮尾漸層</button>
            <button type="button" class="seg-btn ${cfg.highlightMode === 'streaks' ? 'active' : ''}" data-hmode="streaks">耳圈挑染</button>
            <button type="button" class="seg-btn ${cfg.highlightMode === 'both' ? 'active' : ''}" data-hmode="both">全雙色</button>
          </div>
        </div>
        <div class="field-row">
          <div class="field-label">主髮色</div>
          <div class="swatch-row">
            ${baseHairSwatches}
            <input class="color-picker-inline" type="color" value="${cfg.baseHairColor}" data-color="base-hair" />
          </div>
        </div>
        <div class="field-row">
          <div class="field-label">挑染副髮色</div>
          <div class="swatch-row">
            ${highlightHairSwatches}
            <input class="color-picker-inline" type="color" value="${cfg.highlightHairColor}" data-color="highlight-hair" />
          </div>
        </div>
      </div>

      <div class="panel-section">
        <div class="section-title"><span>上衣、下著與鞋款穿搭</span><span class="section-subtitle">Outfit</span></div>
        <div class="field-row">
          <div class="field-label">上衣款式</div>
          <div class="seg-group">${topButtons}</div>
          <div class="swatch-row">
            ${topSwatches}
            <input class="color-picker-inline" type="color" value="${cfg.innerTopColor}" data-color="top-color" />
          </div>
        </div>
        ${
          showRibbonRow
            ? `<div class="field-row"><div class="field-label">蝴蝶結／領帶配色</div><div class="swatch-row">${ribbonSwatches}</div></div>`
            : ''
        }
        <div class="field-row">
          <div class="field-label">裙裝</div>
          <div class="seg-group">${skirtButtons}</div>
        </div>
        <div class="field-row">
          <div class="field-label">褲裝</div>
          <div class="seg-group">${pantsButtons}</div>
          <div class="swatch-row">
            ${bottomSwatches}
            <input class="color-picker-inline" type="color" value="${cfg.bottomColor}" data-color="bottom-color" />
          </div>
        </div>
        <div class="field-row">
          <div class="field-label">鞋子款式</div>
          <div class="seg-group">${shoeButtons}</div>
          <div class="swatch-row">${shoeSwatches}</div>
        </div>
      </div>
    `;

    this.controlsContainer.scrollTop = prevScroll;
    this.bindControlListeners(this.controlsContainer);
  }

  private bindControlListeners(root: HTMLElement): void {
    root.querySelector<HTMLInputElement>('[data-control="nickname"]')?.addEventListener('input', (e) => {
      this.draftConfig.name = (e.target as HTMLInputElement).value;
    });

    root.querySelectorAll<HTMLButtonElement>('[data-gender]').forEach((btn) => {
      btn.addEventListener('click', () => this.applyGenderChange(btn.dataset.gender as GenderType));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggle;
        const c = this.draftConfig;
        if (key === 'makeup') this.updateDraft({ hasMakeup: !c.hasMakeup });
        else if (key === 'blush') this.updateDraft({ hasBlush: !c.hasBlush });
        else if (key === 'glasses') this.updateDraft({ hasGlasses: !c.hasGlasses });
        else if (key === 'belly') {
          const next = !c.hasBeerBelly;
          this.updateDraft({
            hasBeerBelly: next,
            bodyBuild: next ? Math.max(c.bodyBuild, 1.16) : Math.min(c.bodyBuild, 1.0),
          });
        }
      });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-expr]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ expression: btn.dataset.expr as FacialExpression })
      );
    });

    root.querySelector<HTMLInputElement>('[data-control="build"]')?.addEventListener('input', (e) => {
      const val = parseFloat((e.target as HTMLInputElement).value);
      this.updateDraft({ bodyBuild: val }, false);
      const v = (e.target as HTMLInputElement).closest('.field-row')?.querySelector('.val');
      if (v) v.textContent = `${val.toFixed(2)}x`;
    });

    root.querySelector<HTMLInputElement>('[data-control="height"]')?.addEventListener('input', (e) => {
      const val = parseFloat((e.target as HTMLInputElement).value);
      this.updateDraft({ heightScale: val }, false);
      const v = (e.target as HTMLInputElement).closest('.field-row')?.querySelector('.val');
      if (v) v.textContent = `${(1.7 * val).toFixed(2)} m`;
    });

    root.querySelector<HTMLSelectElement>('[data-control="hair"]')?.addEventListener('change', (e) => {
      this.updateDraft({ hairStyle: (e.target as HTMLSelectElement).value as HairStyle });
    });

    root.querySelectorAll<HTMLButtonElement>('[data-hmode]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ highlightMode: btn.dataset.hmode as HighlightMode })
      );
    });

    root.querySelectorAll<HTMLButtonElement>('[data-base-hair]').forEach((btn) => {
      btn.addEventListener('click', () => this.updateDraft({ baseHairColor: btn.dataset.baseHair! }));
    });
    root.querySelector<HTMLInputElement>('[data-color="base-hair"]')?.addEventListener('input', (e) => {
      this.updateDraft({ baseHairColor: (e.target as HTMLInputElement).value }, false);
    });

    root.querySelectorAll<HTMLButtonElement>('[data-highlight-hair]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ highlightHairColor: btn.dataset.highlightHair! })
      );
    });
    root.querySelector<HTMLInputElement>('[data-color="highlight-hair"]')?.addEventListener('input', (e) => {
      this.updateDraft({ highlightHairColor: (e.target as HTMLInputElement).value }, false);
    });

    root.querySelectorAll<HTMLButtonElement>('[data-top]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ innerTopStyle: btn.dataset.top as InnerTopStyle })
      );
    });
    root.querySelectorAll<HTMLButtonElement>('[data-top-color]').forEach((btn) => {
      btn.addEventListener('click', () => this.updateDraft({ innerTopColor: btn.dataset.topColor! }));
    });
    root.querySelector<HTMLInputElement>('[data-color="top-color"]')?.addEventListener('input', (e) => {
      this.updateDraft({ innerTopColor: (e.target as HTMLInputElement).value }, false);
    });
    root.querySelectorAll<HTMLButtonElement>('[data-tie-color]').forEach((btn) => {
      btn.addEventListener('click', () => this.updateDraft({ tieColor: btn.dataset.tieColor! }));
    });

    root.querySelectorAll<HTMLButtonElement>('[data-bottom]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ bottomStyle: btn.dataset.bottom as BottomStyle })
      );
    });
    root.querySelectorAll<HTMLButtonElement>('[data-bottom-color]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ bottomColor: btn.dataset.bottomColor! })
      );
    });
    root.querySelector<HTMLInputElement>('[data-color="bottom-color"]')?.addEventListener('input', (e) => {
      this.updateDraft({ bottomColor: (e.target as HTMLInputElement).value }, false);
    });

    root.querySelectorAll<HTMLButtonElement>('[data-shoe]').forEach((btn) => {
      btn.addEventListener('click', () =>
        this.updateDraft({ shoeStyle: btn.dataset.shoe as ShoeStyle })
      );
    });
    root.querySelectorAll<HTMLButtonElement>('[data-shoe-color]').forEach((btn) => {
      btn.addEventListener('click', () => this.updateDraft({ shoeColor: btn.dataset.shoeColor! }));
    });

    // Retain FacialHairType import cleanly if extended later
    const _unusedTypeCheck: FacialHairType | null = null;
    void _unusedTypeCheck;
  }

  private escapeAttr(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  }
}
