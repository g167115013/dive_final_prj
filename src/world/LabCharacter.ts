import * as THREE from 'three';
import {
  cloneCharacterConfig,
  type BottomStyle,
  type CharacterConfig,
  type FacialExpression,
  type HairStyle,
  type HighlightMode,
  type ShoeStyle,
} from '../data/characterRoster';
import type { HandPoseType } from './LabPropFactory';

export type MotionPreset = 'idle' | 'walk' | 'run';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Draws the classic 3-arc cartoon anger vein symbol (thick crimson arcs with bold black outlines)
 * matching the exact comic "furious" mark requested for angry characters.
 */
function makeAngryVeinTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    const drawCurvedBracket = (
      cx: number,
      cy: number,
      rInner: number,
      rOuter: number,
      a0: number,
      a1: number
    ): void => {
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, a0, a1, false);
      ctx.arc(cx, cy, rInner, a1, a0, true);
      ctx.closePath();
      ctx.fillStyle = '#dc1f1f';
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#111827';
      ctx.stroke();
    };

    // Exact 3-way comic anger vein geometry (top-left, top-right, bottom bridge)
    drawCurvedBracket(48, 52, 54, 96, 0.05, Math.PI * 0.48);
    drawCurvedBracket(214, 72, 46, 88, Math.PI * 0.56, Math.PI * 1.12);
    drawCurvedBracket(120, 232, 62, 102, Math.PI * 1.22, Math.PI * 1.82);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Shared soft 4-band Nintendo-style cel-shading gradient map
let sharedToonGradient: THREE.DataTexture | null = null;
function getToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  const data = new Uint8Array([155, 204, 240, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

function makeToonMat(color: string | number, map?: THREE.Texture): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    map: map ?? null,
    gradientMap: getToonGradient(),
  });
}

function createOutlineShaderMaterial(thickness = 0.011, color = '#222c3c'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: new THREE.Color(color) },
    },
    vertexShader: `
      uniform float uThickness;
      void main() {
        vec3 extruded = position + normalize(normal) * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
  });
}

/**
 * Procedural Nintendo-style chibi vinyl-toy 3D laboratory character.
 * - Height: 1.70 m at heightScale = 1.0 (supports short/tall heightScale & slim/chubby bodyBuild).
 * - Distinct Male vs. Female silhouette & makeup (exaggerated fanning lashes, eyeshadow,
 *   rosy kawaii blush with highlight dots, tinted lip gloss vs. bold male brows/mustache).
 * - 13 modular sculpted hairstyles (including long straight, shoulder-length, wavy, bob,
 *   high ponytail, bun, double bun, spiky, comma side-part, buzz undercut, slick back, hairnet).
 * - 4 sculpted footwear styles (sneakers, dress loafers, mid-calf boots, high heels).
 * - Dual-layer clothing (casual inner layer + seamless LatheGeometry white lab coat & gloves/goggles).
 * - Anti-clipping pose override for single-hand tools & two-hand carry props.
 *
 * Locked Core Module once Phase 0 passes visual sign-off (see AGENTS.md §2).
 */
export class LabCharacter {
  public readonly root = new THREE.Group();
  public readonly rightHandAnchor = new THREE.Group();
  public readonly leftHandAnchor = new THREE.Group();
  public readonly twoHandCarryAnchor = new THREE.Group();

  private config: CharacterConfig;

  // Skeleton hierarchy pivots
  private readonly bodyScaleGroup = new THREE.Group();
  private readonly pelvisGroup = new THREE.Group();
  private readonly torsoPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();

  private readonly rightShoulderPivot = new THREE.Group();
  private readonly leftShoulderPivot = new THREE.Group();
  private readonly rightHipPivot = new THREE.Group();
  private readonly leftHipPivot = new THREE.Group();

  // Dynamic leg/footwear containers (rebuilt cleanly on shoeStyle / bottomStyle change)
  private readonly rightLegVisualGroup = new THREE.Group();
  private readonly leftLegVisualGroup = new THREE.Group();
  private readonly pelvisVisualGroup = new THREE.Group();

  // Hair swing pivots (ponytail / long hair / bob / twin-bun inertia)
  private hairSwingPivots: THREE.Object3D[] = [];

  // Toggleable / rebuildable groups
  private readonly innerTopGroup = new THREE.Group();
  private readonly innerBottomGroup = new THREE.Group();
  private readonly labCoatTorsoGroup = new THREE.Group();
  private readonly innerBellyGroup = new THREE.Group();
  private readonly coatBellyGroup = new THREE.Group();
  private readonly rightCoatSleeveGroup = new THREE.Group();
  private readonly leftCoatSleeveGroup = new THREE.Group();
  private readonly rightGloveGroup = new THREE.Group();
  private readonly leftGloveGroup = new THREE.Group();
  private readonly idBadgeGroup = new THREE.Group();
  private readonly faceRigGroup = new THREE.Group();
  private readonly hairRootGroup = new THREE.Group();
  private readonly glassesGroup = new THREE.Group();
  private headMesh!: THREE.Mesh;
  private doubleChinMesh!: THREE.Mesh;
  private currentBellyFactor = 0;

  // Blinking eye groups
  private eyeBlinkGroups: THREE.Group[] = [];
  private sweatDropMesh: THREE.Object3D | null = null;
  private angerVeinSprite: THREE.Sprite | null = null;

  // Shared materials
  private readonly outlineMat: THREE.ShaderMaterial;
  private readonly skinMat: THREE.MeshToonMaterial;
  private readonly innerTopMat: THREE.MeshToonMaterial;
  private readonly tieMat: THREE.MeshToonMaterial;
  private readonly bottomMat: THREE.MeshToonMaterial;
  private readonly shoeMat: THREE.MeshToonMaterial;
  private readonly labCoatMat: THREE.MeshToonMaterial;
  private readonly gloveMat: THREE.MeshToonMaterial;
  private readonly baseHairMat: THREE.MeshToonMaterial;
  private readonly highlightHairMat: THREE.MeshToonMaterial;

  // Equipped prop & pose state
  private rightHandProp: THREE.Object3D | null = null;
  private leftHandProp: THREE.Object3D | null = null;
  private heavyCarryProp: THREE.Object3D | null = null;
  private rightHandPose: HandPoseType = 'none';
  private leftHandPose: HandPoseType = 'none';
  private isCarryingHeavy = false;

  // Animation accumulators
  private walkPhase = 0;
  private idleTime = 0;
  private blinkTimer = 2.6;
  private blinkProgress = 1;
  private isBlinking = false;
  private smoothSpeed = 0;
  private hairSwingAngle = 0;

  constructor(initialConfig: CharacterConfig) {
    this.config = cloneCharacterConfig(initialConfig);
    this.root.name = `CHAR_${this.config.id}`;

    this.outlineMat = createOutlineShaderMaterial(0.011, '#232d3f');
    this.skinMat = makeToonMat(this.config.skinColor);
    this.innerTopMat = makeToonMat(this.config.innerTopColor);
    this.tieMat = makeToonMat(this.config.tieColor);
    this.bottomMat = makeToonMat(this.config.bottomColor);
    this.shoeMat = makeToonMat(this.config.shoeColor);
    this.labCoatMat = makeToonMat('#f7fafd');
    this.gloveMat = makeToonMat(this.config.gloveColor);
    this.baseHairMat = makeToonMat(this.config.baseHairColor);
    this.highlightHairMat = makeToonMat(this.config.highlightHairColor);

    this.buildGroundShadowDisc();
    this.buildSkeleton();
    this.buildTorsoAndCoat();
    this.buildArmsAndHands();
    this.buildHeadAndAccessories();
    this.applyConfig(this.config);
  }

  // ---------------------------------------------------------------------------
  // Public API (Locked Contract for Phases 1 ~ 5)
  // ---------------------------------------------------------------------------

  public getConfig(): Readonly<CharacterConfig> {
    return this.config;
  }

  public getHeightMeters(): number {
    return Number((1.7 * this.config.heightScale).toFixed(2));
  }

  public setOutlinesEnabled(enabled: boolean): void {
    this.outlineMat.visible = enabled;
  }

  public applyConfig(partial: Partial<CharacterConfig>): void {
    const prev = this.config;
    this.config = { ...this.config, ...partial };
    const cfg = this.config;

    // 1. Height & Body Build (slim / standard / chubby + short / tall)
    const build = clamp(cfg.bodyBuild ?? 1.0, 0.78, 1.32);
    const height = clamp(cfg.heightScale ?? 1.0, 0.82, 1.15);
    this.bodyScaleGroup.scale.setScalar(height);

    // Distinct gender torso silhouette combined with bodyBuild
    const genderWidth = cfg.gender === 'male' ? 1.06 : cfg.gender === 'female' ? 0.90 : 0.99;
    const torsoXZ = build * genderWidth;
    const torsoZ = 0.85 + 0.15 * genderWidth + (build - 1.0) * 0.95;

    this.innerTopGroup.scale.set(torsoXZ, 1.0, torsoZ);
    this.labCoatTorsoGroup.scale.set(torsoXZ, 1.0, torsoZ);
    this.pelvisVisualGroup.scale.set(torsoXZ, 1.0, torsoZ);
    this.innerBottomGroup.scale.set(torsoXZ, 1.0, torsoZ);

    // Subtle cheek fullness for chubby build + beer belly protrusion (especially male!)
    const cheekFactor = 1.0 + (build - 1.0) * 0.16;
    this.headMesh.scale.set(1.06 * cheekFactor, 0.98, 0.98 * (1 + (build - 1.0) * 0.08));

    let bellyFactor = 0;
    if (cfg.hasBeerBelly) {
      bellyFactor = clamp(0.8 + (build - 1.0) * 1.1, 0.72, 1.2);
    } else if (cfg.gender === 'male' && build > 1.05) {
      bellyFactor = clamp((build - 1.05) / 0.21, 0, 1.05);
    } else if (build > 1.14) {
      bellyFactor = clamp((build - 1.14) / 0.2, 0, 0.5);
    }
    this.currentBellyFactor = bellyFactor;

    const showBelly = bellyFactor > 0.04;
    this.innerBellyGroup.visible = showBelly;
    this.coatBellyGroup.visible = showBelly;
    if (showBelly) {
      const bScaleX = lerp(0.75, 1.16, clamp(bellyFactor, 0, 1.2));
      const bScaleY = lerp(0.72, 1.08, clamp(bellyFactor, 0, 1.2));
      const bScaleZ = lerp(0.55, 1.28, clamp(bellyFactor, 0, 1.2));
      this.innerBellyGroup.scale.set(bScaleX, bScaleY, bScaleZ);
      this.coatBellyGroup.scale.set(bScaleX, bScaleY, bScaleZ);
    }
    if (this.doubleChinMesh) {
      this.doubleChinMesh.visible = bellyFactor > 0.35 && cfg.gender === 'male';
    }

    // Scale limb thickness & shoulder/hip spacing proportionally so arms NEVER clip torso!
    const limbThickness =
      lerp(0.84, 1.18, clamp((build - 0.8) / 0.48, 0, 1)) * (cfg.gender === 'female' ? 0.92 : 1.03);
    this.rightShoulderPivot.scale.set(limbThickness, 1.0, limbThickness);
    this.leftShoulderPivot.scale.set(limbThickness, 1.0, limbThickness);
    this.rightHipPivot.scale.set(limbThickness, 1.0, limbThickness);
    this.leftHipPivot.scale.set(limbThickness, 1.0, limbThickness);

    const baseShoulderX = cfg.gender === 'male' ? 0.258 : cfg.gender === 'female' ? 0.222 : 0.242;
    const shoulderX = baseShoulderX * (0.28 + 0.72 * build);
    this.rightShoulderPivot.position.x = -shoulderX;
    this.leftShoulderPivot.position.x = shoulderX;

    const hipX = 0.112 * (0.5 + 0.5 * build);
    this.rightHipPivot.position.x = -hipX;
    this.leftHipPivot.position.x = hipX;

    // Push two-hand carry anchor forward with torso belly depth so props never clip!
    const bellyZBoost = bellyFactor * 0.11;
    this.twoHandCarryAnchor.position.z = 0.345 + Math.max(0, (torsoZ - 1.0) * 0.24) + bellyZBoost;

    // 2. Update shared toon colors
    this.skinMat.color.set(cfg.skinColor);
    this.innerTopMat.color.set(cfg.innerTopColor);
    this.tieMat.color.set(cfg.tieColor);
    this.bottomMat.color.set(cfg.bottomColor);
    this.shoeMat.color.set(cfg.shoeColor);
    this.gloveMat.color.set(cfg.gloveColor);
    this.baseHairMat.color.set(cfg.baseHairColor);
    this.highlightHairMat.color.set(cfg.highlightHairColor);

    // 3. Rebuild modular parts when styles change (or on initial build)
    if (
      this.innerTopGroup.children.length === 0 ||
      prev.innerTopStyle !== cfg.innerTopStyle ||
      (prev.innerTopColor !== cfg.innerTopColor &&
        (cfg.innerTopStyle === 'vneck_knit' || cfg.innerTopStyle === 'cardigan'))
    ) {
      this.rebuildInnerTopDetails();
    }
    if (
      this.pelvisVisualGroup.children.length === 0 ||
      this.rightLegVisualGroup.children.length === 0 ||
      prev.bottomStyle !== cfg.bottomStyle ||
      prev.bottomColor !== cfg.bottomColor ||
      prev.shoeStyle !== cfg.shoeStyle ||
      prev.gender !== cfg.gender
    ) {
      this.rebuildBottomAndLegs();
    }

    // 4. Rebuild sculpted 3D expressive face (makeup, lashes, blush, brows, mouth, facial hair)
    this.rebuildFaceRig();

    // 5. Rebuild modular hair
    if (
      this.hairRootGroup.children.length === 0 ||
      prev.hairStyle !== cfg.hairStyle ||
      prev.highlightMode !== cfg.highlightMode ||
      prev.hasBaseballCap !== cfg.hasBaseballCap ||
      prev.capColor !== cfg.capColor
    ) {
      this.rebuildHair(cfg.hairStyle, cfg.highlightMode);
    }

    // 6. Protective gear toggles (no goggles or masks in this lab)
    this.setLabCoat(cfg.hasLabCoat);
    this.setGloves(cfg.hasGloves, cfg.gloveColor);
    this.setGlasses(cfg.hasGlasses);
    this.setIdBadge(cfg.hasIdBadge);
  }

  public setLabCoat(enabled: boolean): void {
    this.config.hasLabCoat = enabled;
    this.labCoatTorsoGroup.visible = enabled;
    this.rightCoatSleeveGroup.visible = enabled;
    this.leftCoatSleeveGroup.visible = enabled;
    const torsoZ = this.labCoatTorsoGroup.scale.z || 1.0;
    this.idBadgeGroup.position.z = (enabled ? 0.244 : 0.224) * torsoZ + this.currentBellyFactor * 0.055;
  }

  public setGloves(enabled: boolean, color?: string): void {
    this.config.hasGloves = enabled;
    if (color) {
      this.config.gloveColor = color;
      this.gloveMat.color.set(color);
    }
    this.rightGloveGroup.visible = enabled;
    this.leftGloveGroup.visible = enabled;
  }

  public setGlasses(enabled: boolean): void {
    this.config.hasGlasses = enabled;
    this.glassesGroup.visible = enabled;
  }

  public setIdBadge(enabled: boolean): void {
    this.config.hasIdBadge = enabled;
    this.idBadgeGroup.visible = enabled;
  }

  public setExpression(expression: FacialExpression): void {
    this.config.expression = expression;
    this.rebuildFaceRig();
  }

  public equipRightHand(prop: THREE.Object3D | null, poseType: HandPoseType = 'hold_tool'): void {
    if (this.rightHandProp) {
      this.rightHandAnchor.remove(this.rightHandProp);
      this.rightHandProp = null;
    }
    this.rightHandPose = prop ? poseType : 'none';
    if (prop) {
      if (this.isCarryingHeavy) {
        this.setCarryingHeavy(false, null);
      }
      this.rightHandProp = prop;
      this.rightHandAnchor.add(prop);
      this.alignHandProp(prop, poseType, 'right');
    }
  }

  public equipLeftHand(prop: THREE.Object3D | null, poseType: HandPoseType = 'hold_board'): void {
    if (this.leftHandProp) {
      this.leftHandAnchor.remove(this.leftHandProp);
      this.leftHandProp = null;
    }
    this.leftHandPose = prop ? poseType : 'none';
    if (prop) {
      if (this.isCarryingHeavy) {
        this.setCarryingHeavy(false, null);
      }
      this.leftHandProp = prop;
      this.leftHandAnchor.add(prop);
      this.alignHandProp(prop, poseType, 'left');
    }
  }

  public setCarryingHeavy(carrying: boolean, prop?: THREE.Object3D | null): void {
    if (prop !== undefined) {
      if (this.heavyCarryProp) {
        this.twoHandCarryAnchor.remove(this.heavyCarryProp);
        this.heavyCarryProp = null;
      }
      if (prop) {
        if (this.rightHandProp) this.equipRightHand(null);
        if (this.leftHandProp) this.equipLeftHand(null);
        this.heavyCarryProp = prop;
        prop.position.set(0, 0, 0);
        prop.rotation.set(0, 0, 0);
        this.twoHandCarryAnchor.add(prop);
      }
    }
    this.isCarryingHeavy = carrying;
  }

  public getIsCarryingHeavy(): boolean {
    return this.isCarryingHeavy;
  }

  /**
   * Per-frame bouncy Nintendo-toy procedural animation.
   */
  public update(dt: number, speed: number): void {
    const safeDt = Math.min(dt, 0.05);
    this.idleTime += safeDt;

    const blendRate = 1 - Math.exp(-10 * safeDt);
    this.smoothSpeed = lerp(this.smoothSpeed, Math.max(0, speed), blendRate);

    const isMoving = this.smoothSpeed > 0.08;
    const moveFactor = clamp(this.smoothSpeed / 2.2, 0, 1);
    const runFactor = clamp((this.smoothSpeed - 2.3) / 2.1, 0, 1);

    if (isMoving) {
      const strideFreq = lerp(7.6, 12.8, runFactor);
      this.walkPhase += safeDt * strideFreq * clamp(this.smoothSpeed / 1.8, 0.5, 1.5);
    } else {
      this.walkPhase = lerp(this.walkPhase, Math.round(this.walkPhase / Math.PI) * Math.PI, blendRate);
    }

    const sinP = Math.sin(this.walkPhase);

    // 1. Charming Nintendo bouncy hop + gentle breathing
    const breathe = Math.sin(this.idleTime * 2.4) * 0.01;
    const carryDampen = this.isCarryingHeavy ? 0.55 : 1.0;
    const hopBounce = isMoving
      ? Math.abs(sinP) * lerp(0.036, 0.072, runFactor) * moveFactor * carryDampen
      : 0;
    this.pelvisGroup.position.y = 0.40 + hopBounce + breathe * 0.35;

    const waddleAmp = lerp(0.055, 0.095, runFactor) * moveFactor * carryDampen;
    this.pelvisGroup.rotation.z = isMoving ? sinP * waddleAmp : 0;

    this.torsoPivot.rotation.y = isMoving
      ? -sinP * lerp(0.08, 0.14, runFactor) * moveFactor * (this.isCarryingHeavy ? 0.3 : 1)
      : Math.sin(this.idleTime * 1.2) * 0.025;
    this.torsoPivot.rotation.x = lerp(0, 0.14, runFactor) * moveFactor + breathe * 0.4;

    this.headPivot.rotation.y = -this.torsoPivot.rotation.y * 0.35 + Math.sin(this.idleTime * 1.0) * 0.04;
    this.headPivot.rotation.x = -this.torsoPivot.rotation.x * 0.45 + Math.sin(this.idleTime * 2.1) * 0.025;
    this.headPivot.rotation.z = -this.pelvisGroup.rotation.z * 0.45 + Math.sin(this.idleTime * 1.3) * 0.02;

    // 2. Leg stride
    const legAmp = lerp(0.54, 0.92, runFactor) * moveFactor * (this.isCarryingHeavy ? 0.8 : 1);
    this.rightHipPivot.rotation.x = sinP * legAmp;
    this.leftHipPivot.rotation.x = -sinP * legAmp;

    // 3. Arm animation with Anti-Clipping Pose Override
    const armBlend = 1 - Math.exp(-14 * safeDt);
    this.updateArmPose('right', sinP, moveFactor, runFactor, armBlend);
    this.updateArmPose('left', -sinP, moveFactor, runFactor, armBlend);

    if (this.isCarryingHeavy) {
      this.twoHandCarryAnchor.position.y = 0.275 + Math.sin(this.idleTime * 2.4) * 0.005;
      this.twoHandCarryAnchor.rotation.z = -this.pelvisGroup.rotation.z * 0.7;
    }

    // 4. Long hair / ponytail / bob inertial swing
    const targetHairSwing = isMoving
      ? 0.14 + runFactor * 0.24 + Math.abs(sinP) * 0.14 * moveFactor
      : 0.025 + Math.sin(this.idleTime * 2.0) * 0.025;
    this.hairSwingAngle = lerp(this.hairSwingAngle, targetHairSwing, 1 - Math.exp(-9 * safeDt));
    const hairSideSway = isMoving
      ? sinP * 0.12 * moveFactor
      : Math.sin(this.idleTime * 1.5) * 0.025;
    for (const pivot of this.hairSwingPivots) {
      pivot.rotation.x = this.hairSwingAngle;
      pivot.rotation.z = hairSideSway;
    }

    // 5. Animated sweat drop & pulsing anger vein
    if (this.sweatDropMesh) {
      this.sweatDropMesh.position.y = 0.405 + Math.sin(this.idleTime * 4.2) * 0.009;
    }
    if (this.angerVeinSprite) {
      const throb = 1.0 + 0.16 * Math.abs(Math.sin(this.idleTime * 7.5));
      this.angerVeinSprite.scale.set(0.38 * throb, 0.38 * throb, 1);
    }

    // 6. Smooth blinking
    this.updateBlink(safeDt);
  }

  public dispose(): void {
    this.outlineMat.dispose();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else if (obj.material !== this.outlineMat) {
          obj.material.dispose();
        }
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Outline Helper & Ground Contact Shadow
  // ---------------------------------------------------------------------------

  private addOutlinedMesh(
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    withOutline = true
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = !material.transparent;
    mesh.receiveShadow = true;
    if (withOutline && !material.transparent) {
      const outline = new THREE.Mesh(geometry, this.outlineMat);
      outline.userData.isOutline = true;
      mesh.add(outline);
    }
    parent.add(mesh);
    return mesh;
  }

  private buildGroundShadowDisc(): void {
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.37, 32),
      new THREE.MeshBasicMaterial({
        color: '#1e293b',
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.003;
    this.root.add(shadowDisc);
  }

  // ---------------------------------------------------------------------------
  // Skeleton & Chibi Proportions
  // ---------------------------------------------------------------------------

  private buildSkeleton(): void {
    this.root.add(this.bodyScaleGroup);

    this.pelvisGroup.position.set(0, 0.40, 0);
    this.bodyScaleGroup.add(this.pelvisGroup);
    this.pelvisGroup.add(this.pelvisVisualGroup, this.innerBottomGroup);

    this.torsoPivot.position.set(0, 0.02, 0);
    this.pelvisGroup.add(this.torsoPivot);

    this.headPivot.position.set(0, 0.54, 0);
    this.torsoPivot.add(this.headPivot);

    this.rightShoulderPivot.position.set(-0.242, 0.43, 0);
    this.leftShoulderPivot.position.set(0.242, 0.43, 0);
    this.torsoPivot.add(this.rightShoulderPivot, this.leftShoulderPivot);

    this.rightHandAnchor.name = 'rightHandAnchor';
    this.rightHandAnchor.position.set(0, -0.295, 0.04);
    this.rightShoulderPivot.add(this.rightHandAnchor);

    this.leftHandAnchor.name = 'leftHandAnchor';
    this.leftHandAnchor.position.set(0, -0.295, 0.04);
    this.leftShoulderPivot.add(this.leftHandAnchor);

    this.twoHandCarryAnchor.name = 'twoHandCarryAnchor';
    this.twoHandCarryAnchor.position.set(0, 0.275, 0.345);
    this.torsoPivot.add(this.twoHandCarryAnchor);

    this.rightHipPivot.position.set(-0.112, -0.02, 0);
    this.leftHipPivot.position.set(0.112, -0.02, 0);
    this.rightHipPivot.add(this.rightLegVisualGroup);
    this.leftHipPivot.add(this.leftLegVisualGroup);
    this.pelvisGroup.add(this.rightHipPivot, this.leftHipPivot);
  }

  // ---------------------------------------------------------------------------
  // Legs, 8 Bottom Styles (4 Skirts + 4 Pants) & 4 Footwear Styles
  // ---------------------------------------------------------------------------

  private isSkirtBottom(style: BottomStyle): boolean {
    return (
      style === 'long_skirt' ||
      style === 'knee_skirt' ||
      style === 'short_skirt' ||
      style === 'mini_skirt'
    );
  }

  private rebuildBottomAndLegs(): void {
    this.clearGroup(this.pelvisVisualGroup);
    this.clearGroup(this.innerBottomGroup);
    this.clearGroup(this.rightLegVisualGroup);
    this.clearGroup(this.leftLegVisualGroup);

    const style = this.config.bottomStyle;
    const isSkirt = this.isSkirtBottom(style);

    // Smooth rounded pelvis cup
    const pelvisMesh = this.addOutlinedMesh(
      this.pelvisVisualGroup,
      new THREE.SphereGeometry(0.215, 22, 16),
      this.bottomMat,
      true
    );
    pelvisMesh.scale.set(1.04, 0.62, 0.92);
    pelvisMesh.position.y = 0.01;

    // 4 Skirt silhouettes (Mini / Short / Knee / Long Maxi)
    if (isSkirt) {
      let skirtProfile: THREE.Vector2[];
      if (style === 'mini_skirt') {
        // High-waisted short mini-skirt exposing almost full legs
        skirtProfile = [
          new THREE.Vector2(0.195, 0.095),
          new THREE.Vector2(0.23, 0.04),
          new THREE.Vector2(0.278, -0.065),
          new THREE.Vector2(0.285, -0.092),
          new THREE.Vector2(0.22, -0.092),
        ];
      } else if (style === 'short_skirt') {
        // Classic campus A-line short skirt
        skirtProfile = [
          new THREE.Vector2(0.195, 0.095),
          new THREE.Vector2(0.228, 0.04),
          new THREE.Vector2(0.276, -0.115),
          new THREE.Vector2(0.288, -0.155),
          new THREE.Vector2(0.23, -0.155),
        ];
      } else if (style === 'knee_skirt') {
        // Tailored young-professor knee-length pencil / gentle A-line skirt
        skirtProfile = [
          new THREE.Vector2(0.195, 0.095),
          new THREE.Vector2(0.228, 0.04),
          new THREE.Vector2(0.246, -0.09),
          new THREE.Vector2(0.256, -0.215),
          new THREE.Vector2(0.21, -0.215),
        ];
      } else {
        // Flowing ankle-length maxi long skirt
        skirtProfile = [
          new THREE.Vector2(0.195, 0.095),
          new THREE.Vector2(0.228, 0.04),
          new THREE.Vector2(0.268, -0.10),
          new THREE.Vector2(0.305, -0.23),
          new THREE.Vector2(0.322, -0.31),
          new THREE.Vector2(0.25, -0.31),
        ];
      }

      const skirt = this.addOutlinedMesh(
        this.innerBottomGroup,
        new THREE.LatheGeometry(skirtProfile, 28),
        this.bottomMat,
        true
      );
      skirt.scale.set(1.02, 1.0, 0.94);

      // Subtle crisp waistband accent
      const waistBand = this.addOutlinedMesh(
        this.innerBottomGroup,
        new THREE.CylinderGeometry(0.208, 0.216, 0.04, 24),
        makeToonMat(new THREE.Color(this.config.bottomColor).multiplyScalar(0.84).getStyle()),
        false
      );
      waistBand.scale.set(1.03, 1, 0.94);
      waistBand.position.y = 0.075;
    } else if (style === 'baggy_jeans' || style === 'pants' || style === 'shorts') {
      // Subtle casual waist belt + metal buckle for pants/jeans
      const belt = this.addOutlinedMesh(
        this.innerBottomGroup,
        new THREE.CylinderGeometry(0.212, 0.215, 0.036, 24),
        makeToonMat('#262e3d'),
        false
      );
      belt.scale.set(1.04, 1, 0.93);
      belt.position.y = 0.068;

      const buckle = this.addOutlinedMesh(
        this.innerBottomGroup,
        new THREE.BoxGeometry(0.052, 0.042, 0.02),
        makeToonMat('#d4af37'),
        false
      );
      buckle.position.set(0, 0.068, 0.205);
    }

    const shoeStyle = this.config.shoeStyle;
    const baseLegRadius = this.config.gender === 'female' ? 0.064 : 0.072;
    const cuffLightDenimMat = makeToonMat(
      new THREE.Color(this.config.bottomColor).lerp(new THREE.Color('#e2eef7'), 0.42).getStyle()
    );

    const buildLegAndShoe = (legContainer: THREE.Group): void => {
      if (isSkirt) {
        // Bare legs beneath skirt
        const legMesh = this.addOutlinedMesh(
          legContainer,
          new THREE.CapsuleGeometry(baseLegRadius * 0.92, 0.15, 8, 16),
          this.skinMat,
          true
        );
        legMesh.position.y = -0.14;
      } else if (style === 'shorts') {
        // Casual shorts: wider upper thigh cuffs + bare skin calves below!
        const shortTube = this.addOutlinedMesh(
          legContainer,
          new THREE.CylinderGeometry(baseLegRadius * 1.12, baseLegRadius * 1.24, 0.135, 16),
          this.bottomMat,
          true
        );
        shortTube.position.y = -0.075;

        const shortHem = this.addOutlinedMesh(
          legContainer,
          new THREE.TorusGeometry(baseLegRadius * 1.2, 0.011, 8, 18),
          this.bottomMat,
          false
        );
        shortHem.rotation.x = Math.PI / 2;
        shortHem.position.y = -0.142;

        const bareCalf = this.addOutlinedMesh(
          legContainer,
          new THREE.CapsuleGeometry(baseLegRadius * 0.88, 0.12, 8, 16),
          this.skinMat,
          true
        );
        bareCalf.position.y = -0.195;
      } else if (style === 'skinny_pants') {
        // Sleek form-fitting skinny / tapered trousers
        const skinnyLeg = this.addOutlinedMesh(
          legContainer,
          new THREE.CylinderGeometry(baseLegRadius * 0.88, baseLegRadius * 0.72, 0.25, 16),
          this.bottomMat,
          true
        );
        skinnyLeg.position.y = -0.145;
      } else if (style === 'baggy_jeans') {
        // Trendy relaxed wide-leg baggy jeans with rolled light-denim ankle cuff!
        const baggyLeg = this.addOutlinedMesh(
          legContainer,
          new THREE.CylinderGeometry(baseLegRadius * 1.16, baseLegRadius * 1.42, 0.23, 18),
          this.bottomMat,
          true
        );
        baggyLeg.position.y = -0.135;

        const rolledCuff = this.addOutlinedMesh(
          legContainer,
          new THREE.CylinderGeometry(baseLegRadius * 1.46, baseLegRadius * 1.44, 0.044, 18),
          cuffLightDenimMat,
          true
        );
        rolledCuff.position.y = -0.252;
      } else {
        // Regular straight-cut trousers ('pants')
        const legMesh = this.addOutlinedMesh(
          legContainer,
          new THREE.CapsuleGeometry(baseLegRadius, 0.145, 8, 16),
          this.bottomMat,
          true
        );
        legMesh.position.y = -0.135;
      }

      this.buildFootwear(legContainer, shoeStyle, baseLegRadius);
    };

    buildLegAndShoe(this.rightLegVisualGroup);
    buildLegAndShoe(this.leftLegVisualGroup);
  }

  private buildFootwear(parent: THREE.Group, style: ShoeStyle, legRadius: number): void {
    const soleWhiteMat = makeToonMat('#f8fafc');
    const soleDarkMat = makeToonMat('#1f2937');
    const metalGoldMat = makeToonMat('#eab308');

    // Note: hipPivot is at world y = 0.38, so ground y = 0.0 corresponds to local y = -0.38!
    switch (style) {
      case 'sneakers': {
        // White ankle socks + chunky Nintendo rounded sneakers
        const sock = this.addOutlinedMesh(
          parent,
          new THREE.CylinderGeometry(legRadius + 0.005, legRadius + 0.007, 0.055, 16),
          soleWhiteMat,
          true
        );
        sock.position.y = -0.255;

        const shoeGroup = new THREE.Group();
        shoeGroup.position.set(0, -0.33, 0.036);

        const upper = this.addOutlinedMesh(
          shoeGroup,
          new THREE.CapsuleGeometry(0.068, 0.085, 8, 16),
          this.shoeMat,
          true
        );
        upper.rotation.x = Math.PI / 2;
        upper.scale.set(1.05, 1.0, 0.72);
        upper.position.set(0, 0.008, 0.008);

        const sole = this.addOutlinedMesh(
          shoeGroup,
          new THREE.CapsuleGeometry(0.07, 0.09, 6, 16),
          soleWhiteMat,
          true
        );
        sole.rotation.x = Math.PI / 2;
        sole.scale.set(1.08, 1.04, 0.34);
        sole.position.set(0, -0.028, 0.006);

        parent.add(shoeGroup);
        break;
      }

      case 'loafers': {
        // Sleek dress loafers / leather shoes (Professor / Male staff)
        const shoeGroup = new THREE.Group();
        shoeGroup.position.set(0, -0.335, 0.042);

        const upper = this.addOutlinedMesh(
          shoeGroup,
          new THREE.CapsuleGeometry(0.062, 0.105, 8, 16),
          this.shoeMat,
          true
        );
        upper.rotation.x = Math.PI / 2;
        upper.scale.set(0.98, 1.0, 0.62);
        upper.position.set(0, 0.005, 0.008);

        // Classic loafer strap across instep
        const strap = this.addOutlinedMesh(
          shoeGroup,
          new THREE.BoxGeometry(0.115, 0.018, 0.036),
          soleDarkMat,
          false
        );
        strap.position.set(0, 0.036, 0.015);

        const buckle = this.addOutlinedMesh(
          shoeGroup,
          new THREE.BoxGeometry(0.032, 0.012, 0.018),
          metalGoldMat,
          false
        );
        buckle.position.set(0, 0.044, 0.02);

        // Flat dress sole + subtle low heel
        const sole = this.addOutlinedMesh(
          shoeGroup,
          new THREE.BoxGeometry(0.122, 0.02, 0.21),
          soleDarkMat,
          true
        );
        sole.position.set(0, -0.032, 0.005);

        const lowHeel = this.addOutlinedMesh(
          shoeGroup,
          new THREE.BoxGeometry(0.116, 0.028, 0.068),
          soleDarkMat,
          false
        );
        lowHeel.position.set(0, -0.032, -0.062);

        parent.add(shoeGroup);
        break;
      }

      case 'boots': {
        // Stylish mid-calf boots with chunky treaded sole & gold buckle strap!
        const shaft = this.addOutlinedMesh(
          parent,
          new THREE.CylinderGeometry(legRadius + 0.015, legRadius + 0.009, 0.175, 16),
          this.shoeMat,
          true
        );
        shaft.position.y = -0.235;

        // Cuff trim ring at top of boot
        const cuff = this.addOutlinedMesh(
          parent,
          new THREE.TorusGeometry(legRadius + 0.015, 0.012, 8, 18),
          this.shoeMat,
          true
        );
        cuff.rotation.x = Math.PI / 2;
        cuff.position.y = -0.15;

        // Decorative ankle strap & tiny gold buckle
        const strap = this.addOutlinedMesh(
          parent,
          new THREE.CylinderGeometry(legRadius + 0.014, legRadius + 0.014, 0.026, 16),
          soleDarkMat,
          false
        );
        strap.position.y = -0.285;

        const buckle = this.addOutlinedMesh(
          parent,
          new THREE.BoxGeometry(0.024, 0.028, 0.018),
          metalGoldMat,
          false
        );
        buckle.position.set(0, -0.285, legRadius + 0.016);

        // Rounded boot toe & thick lug sole resting at y = -0.38
        const toe = this.addOutlinedMesh(
          parent,
          new THREE.CapsuleGeometry(0.064, 0.09, 8, 16),
          this.shoeMat,
          true
        );
        toe.rotation.x = Math.PI / 2;
        toe.scale.set(1.02, 1.0, 0.72);
        toe.position.set(0, -0.328, 0.044);

        const lugSole = this.addOutlinedMesh(
          parent,
          new THREE.BoxGeometry(0.132, 0.032, 0.215),
          soleDarkMat,
          true
        );
        lugSole.position.set(0, -0.362, 0.04);

        // Distinct block boot heel
        const bootHeel = this.addOutlinedMesh(
          parent,
          new THREE.BoxGeometry(0.12, 0.036, 0.072),
          soleDarkMat,
          false
        );
        bootHeel.position.set(0, -0.362, -0.028);
        break;
      }

      case 'heels': {
        // Elegant Mary-Jane / High-Heel pumps with exposed ankle + slender heel!
        // Exposed slender ankle above the shoe
        const ankle = this.addOutlinedMesh(
          parent,
          new THREE.CylinderGeometry(legRadius * 0.76, legRadius * 0.68, 0.11, 14),
          this.skinMat,
          true
        );
        ankle.position.y = -0.248;

        // Mary-Jane ankle strap
        const maryJaneStrap = this.addOutlinedMesh(
          parent,
          new THREE.TorusGeometry(legRadius * 0.75, 0.011, 8, 16),
          this.shoeMat,
          true
        );
        maryJaneStrap.rotation.x = Math.PI / 2 + 0.18;
        maryJaneStrap.position.set(0, -0.288, 0.015);

        // Sculpted tapered front pump vamp (angled subtly downward toward toe!)
        const pumpGroup = new THREE.Group();
        pumpGroup.position.set(0, -0.325, 0.038);

        const vamp = this.addOutlinedMesh(
          pumpGroup,
          new THREE.CapsuleGeometry(0.052, 0.095, 8, 16),
          this.shoeMat,
          true
        );
        vamp.rotation.x = Math.PI / 2 + 0.18;
        vamp.scale.set(0.92, 1.0, 0.62);
        vamp.position.set(0, 0.0, 0.015);

        // Front platform sole touching ground at y = -0.38
        const frontSole = this.addOutlinedMesh(
          pumpGroup,
          new THREE.CylinderGeometry(0.05, 0.052, 0.016, 14),
          soleDarkMat,
          true
        );
        frontSole.scale.set(0.95, 1, 1.25);
        frontSole.position.set(0, -0.044, 0.048);

        // Cute sculpted high heel post touching ground at y = -0.38!
        const heelPost = this.addOutlinedMesh(
          pumpGroup,
          new THREE.CylinderGeometry(0.022, 0.015, 0.068, 12),
          this.shoeMat,
          true
        );
        heelPost.position.set(0, -0.018, -0.058);

        const heelTip = this.addOutlinedMesh(
          pumpGroup,
          new THREE.CylinderGeometry(0.016, 0.016, 0.012, 10),
          soleDarkMat,
          false
        );
        heelTip.position.set(0, -0.05, -0.058);

        parent.add(pumpGroup);
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Torso & Seamless LatheGeometry White Lab Coat
  // ---------------------------------------------------------------------------

  private buildTorsoAndCoat(): void {
    this.torsoPivot.add(this.innerTopGroup);
    this.torsoPivot.add(this.labCoatTorsoGroup);

    // 1. Upper coat shell with open V-front (phi=0 is +Z front)
    const upperCoatPts = [
      new THREE.Vector2(0.245, 0.14),
      new THREE.Vector2(0.252, 0.24),
      new THREE.Vector2(0.242, 0.37),
      new THREE.Vector2(0.212, 0.455),
      new THREE.Vector2(0.125, 0.51),
      new THREE.Vector2(0.098, 0.51),
    ];
    const upperCoatGeo = new THREE.LatheGeometry(upperCoatPts, 28, Math.PI * 0.17, Math.PI * 1.66);
    const upperCoat = this.addOutlinedMesh(this.labCoatTorsoGroup, upperCoatGeo, this.labCoatMat, true);
    upperCoat.scale.set(1.04, 1.0, 0.94);

    // 2. Seamless flared lower coat skirt
    const lowerCoatPts = [
      new THREE.Vector2(0.22, -0.155),
      new THREE.Vector2(0.278, -0.155),
      new THREE.Vector2(0.268, -0.03),
      new THREE.Vector2(0.252, 0.14),
      new THREE.Vector2(0.245, 0.235),
      new THREE.Vector2(0.19, 0.235),
    ];
    const lowerCoatGeo = new THREE.LatheGeometry(lowerCoatPts, 28);
    const lowerCoat = this.addOutlinedMesh(this.labCoatTorsoGroup, lowerCoatGeo, this.labCoatMat, true);
    lowerCoat.scale.set(1.04, 1.0, 0.94);

    // 3. Tailored V-neck front closure & surface-hugging notched lab coat lapels
    // Helper matching the exact elliptical LatheGeometry surface of upperCoat so nothing protrudes!
    const sampleCoatRadius = (y: number): number => {
      const pts: Array<[number, number]> = [
        [-0.155, 0.278],
        [-0.03, 0.268],
        [0.14, 0.252],
        [0.24, 0.252],
        [0.37, 0.242],
        [0.455, 0.212],
        [0.51, 0.125],
      ];
      if (y <= pts[0][0]) return pts[0][1];
      for (let i = 0; i < pts.length - 1; i++) {
        const [y0, r0] = pts[i];
        const [y1, r1] = pts[i + 1];
        if (y <= y1) {
          const t = (y - y0) / (y1 - y0);
          return r0 + (r1 - r0) * t;
        }
      }
      return pts[pts.length - 1][1];
    };

    const projectOnCoat = (x: number, y: number, zOffset: number): THREE.Vector3 => {
      const r = sampleCoatRadius(y);
      const rx = r * 1.04;
      const rz = r * 0.94;
      const nx = clamp(x / Math.max(rx, 0.01), -0.96, 0.96);
      const z = rz * Math.sqrt(Math.max(0.04, 1 - nx * nx)) + zOffset;
      return new THREE.Vector3(x, y, z);
    };

    const makeCurvedPatch = (
      poly2D: Array<[number, number]>,
      zOffset: number,
      mat: THREE.Material
    ): THREE.Mesh => {
      const shape = new THREE.Shape();
      shape.moveTo(poly2D[0][0], poly2D[0][1]);
      for (let i = 1; i < poly2D.length; i++) {
        shape.lineTo(poly2D[i][0], poly2D[i][1]);
      }
      shape.closePath();

      // Subdivide softly by building a dense triangulated fan from centroid so curved surface stays smooth
      const geo = new THREE.ShapeGeometry(shape, 6);
      const posAttr = geo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vy = posAttr.getY(i);
        const p = projectOnCoat(vx, vy, zOffset);
        posAttr.setXYZ(i, p.x, p.y, p.z);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      return mesh;
    };

    const lapelMat = makeToonMat('#eef4fa');
    const seamLineMat = new THREE.LineBasicMaterial({ color: '#475569' });

    for (const side of [-1, 1]) {
      // (a) Close the wide rectangular front gap into a neat sharp V-neck meeting at (0, 0.25)
      const frontFill: Array<[number, number]> =
        side === 1
          ? [
              [0.0, 0.22],
              [0.145, 0.22],
              [0.142, 0.36],
              [0.122, 0.455],
              [0.082, 0.50],
              [0.052, 0.43],
              [0.024, 0.34],
              [0.0, 0.265],
            ]
          : [
              [0.0, 0.265],
              [-0.024, 0.34],
              [-0.052, 0.43],
              [-0.082, 0.50],
              [-0.122, 0.455],
              [-0.142, 0.36],
              [-0.145, 0.22],
              [0.0, 0.22],
            ];
      this.labCoatTorsoGroup.add(makeCurvedPatch(frontFill, 0.002, this.labCoatMat));

      // (b) Crisp tailored notched lapel folded smoothly flat on top of the V-neck edge
      // Ordered counter-clockwise for side === -1, reversed for side === +1 so normals face +Z!
      const lapelOutline: Array<[number, number]> = [
        [side * 0.004, 0.272],  // V-point near top button
        [side * 0.036, 0.365],  // Mid inner V fold
        [side * 0.072, 0.468],  // Upper collar join
        [side * 0.086, 0.505],  // Top collar edge
        [side * 0.118, 0.468],  // Upper collar wing
        [side * 0.092, 0.442],  // Classic lapel notch indent!
        [side * 0.128, 0.415],  // Tailored lapel outer peak
        [side * 0.096, 0.352],  // Lower outer lapel taper
        [side * 0.048, 0.298],  // Smooth curve toward button
      ];
      const lapelPoly = side === -1 ? lapelOutline : [...lapelOutline].reverse();
      this.labCoatTorsoGroup.add(makeCurvedPatch(lapelPoly, 0.009, lapelMat));

      // (c) Delicate dark-slate tailoring seam along the lapel outer edge & inner V crease
      const outerSeamPts = [
        [side * 0.086, 0.505],
        [side * 0.118, 0.468],
        [side * 0.092, 0.442],
        [side * 0.128, 0.415],
        [side * 0.096, 0.352],
        [side * 0.048, 0.298],
        [side * 0.004, 0.272],
        [side * 0.036, 0.365],
        [side * 0.072, 0.468],
        [side * 0.086, 0.505],
      ].map(([x, y]) => projectOnCoat(x, y, 0.012));
      const outerSeam = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(outerSeamPts),
        seamLineMat
      );
      this.labCoatTorsoGroup.add(outerSeam);
    }

    // Subtle vertical center front button placket seam down the white lab coat
    const placketPts = [0.272, 0.21, 0.14, 0.05, -0.05, -0.14].map((y) =>
      projectOnCoat(0, y, 0.006)
    );
    this.labCoatTorsoGroup.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(placketPts), seamLineMat)
    );

    const collarGeo = new THREE.CylinderGeometry(0.118, 0.128, 0.062, 20, 1, true, Math.PI * 0.25, Math.PI * 1.5);
    const collar = this.addOutlinedMesh(this.labCoatTorsoGroup, collarGeo, lapelMat, false);
    collar.position.set(0, 0.515, -0.008);

    const buttonMat = makeToonMat('#cbd5e1');
    for (let i = 0; i < 3; i++) {
      const btn = this.addOutlinedMesh(
        this.labCoatTorsoGroup,
        new THREE.SphereGeometry(0.015, 10, 8),
        buttonMat,
        false
      );
      btn.scale.set(1, 1, 0.45);
      btn.position.set(0, 0.19 - i * 0.088, 0.238 + i * 0.005);
    }

    const pocketMat = makeToonMat('#e4edf6');
    for (const side of [-1, 1]) {
      const pocket = this.addOutlinedMesh(
        this.labCoatTorsoGroup,
        new THREE.BoxGeometry(0.105, 0.11, 0.022),
        pocketMat,
        true
      );
      pocket.position.set(side * 0.145, 0.015, 0.215);
      pocket.rotation.y = side * 0.45;
    }

    const breastPocket = this.addOutlinedMesh(
      this.labCoatTorsoGroup,
      new THREE.BoxGeometry(0.072, 0.076, 0.018),
      pocketMat,
      true
    );
    breastPocket.position.set(0.132, 0.325, 0.195);
    breastPocket.rotation.y = 0.42;

    const pen = this.addOutlinedMesh(
      this.labCoatTorsoGroup,
      new THREE.CylinderGeometry(0.008, 0.008, 0.055, 8),
      makeToonMat('#1d8ce0'),
      true
    );
    pen.position.set(0.12, 0.375, 0.202);
    pen.rotation.z = 0.12;

    // Outer lab coat beer-belly contour dome (scales smoothly with chubby / beer-belly state)
    this.coatBellyGroup.position.set(0, 0.135, 0.125);
    const coatBellyDome = this.addOutlinedMesh(
      this.coatBellyGroup,
      new THREE.SphereGeometry(0.208, 22, 16),
      this.labCoatMat,
      true
    );
    coatBellyDome.scale.set(1.04, 0.88, 0.92);

    // Extra lower button resting on the protruding coat belly
    const bellyBtn = this.addOutlinedMesh(
      this.coatBellyGroup,
      new THREE.SphereGeometry(0.015, 10, 8),
      buttonMat,
      false
    );
    bellyBtn.scale.set(1, 1, 0.45);
    bellyBtn.position.set(0, -0.02, 0.195);
    this.coatBellyGroup.visible = false;
    this.labCoatTorsoGroup.add(this.coatBellyGroup);

    // Inner casual beer-belly dome (mounted inside innerTopGroup via dedicated holder)
    this.innerBellyGroup.position.set(0, 0.135, 0.115);
    const innerBellyDome = this.addOutlinedMesh(
      this.innerBellyGroup,
      new THREE.SphereGeometry(0.192, 22, 16),
      this.innerTopMat,
      true
    );
    innerBellyDome.scale.set(1.03, 0.86, 0.90);

    // Stretched low-riding belt curve tucked under the beer belly overhang!
    const lowBelt = this.addOutlinedMesh(
      this.innerBellyGroup,
      new THREE.TorusGeometry(0.155, 0.018, 8, 20, Math.PI * 0.85),
      makeToonMat('#262e3d'),
      false
    );
    lowBelt.rotation.x = Math.PI / 2 + 0.15;
    lowBelt.rotation.z = Math.PI * 0.075;
    lowBelt.position.set(0, -0.105, 0.02);
    this.innerBellyGroup.visible = false;

    // Access ID Badge & Lanyard
    this.buildIdBadge();
    this.torsoPivot.add(this.idBadgeGroup);

    // Smooth neck
    const neck = this.addOutlinedMesh(
      this.torsoPivot,
      new THREE.CylinderGeometry(0.082, 0.095, 0.10, 16),
      this.skinMat,
      false
    );
    neck.position.set(0, 0.525, 0);
  }

  private rebuildInnerTopDetails(): void {
    // Detach persistent innerBellyGroup before clearing so its geometry isn't disposed
    if (this.innerBellyGroup.parent === this.innerTopGroup) {
      this.innerTopGroup.remove(this.innerBellyGroup);
    }
    this.clearGroup(this.innerTopGroup);
    this.innerTopGroup.add(this.innerBellyGroup);

    const torsoPts = [
      new THREE.Vector2(0.195, 0.0),
      new THREE.Vector2(0.228, 0.08),
      new THREE.Vector2(0.232, 0.22),
      new THREE.Vector2(0.215, 0.36),
      new THREE.Vector2(0.175, 0.455),
      new THREE.Vector2(0.102, 0.505),
      new THREE.Vector2(0.0, 0.505),
    ];
    const chest = this.addOutlinedMesh(
      this.innerTopGroup,
      new THREE.LatheGeometry(torsoPts, 28),
      this.innerTopMat,
      true
    );
    chest.scale.set(1.04, 1.0, 0.94);

    const style = this.config.innerTopStyle;
    const creamWhiteMat = makeToonMat('#ffffff');
    const goldMat = makeToonMat('#f3c44d');
    const pearlMat = makeToonMat('#fff8eb');

    if (style === 'tshirt') {
      const collarRing = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.TorusGeometry(0.095, 0.018, 8, 22),
        this.innerTopMat,
        false
      );
      collarRing.rotation.x = Math.PI / 2;
      collarRing.position.set(0, 0.495, 0.01);
    } else if (style === 'turtleneck') {
      // Chic ribbed folded turtleneck collar + delicate layered gold pendant necklace
      const turtleNeck = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.CylinderGeometry(0.104, 0.112, 0.105, 20),
        this.innerTopMat,
        true
      );
      turtleNeck.position.set(0, 0.515, 0.0);

      const foldRim = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.TorusGeometry(0.104, 0.016, 8, 22),
        this.innerTopMat,
        false
      );
      foldRim.rotation.x = Math.PI / 2;
      foldRim.position.set(0, 0.562, 0.0);

      // Subtle gold chain draping over turtleneck chest
      const chain = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.TorusGeometry(0.108, 0.0055, 8, 22, Math.PI * 0.9),
        goldMat,
        false
      );
      chain.position.set(0, 0.465, 0.145);
      chain.rotation.z = Math.PI * 1.05;
      chain.rotation.x = -0.58;

      const charm = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.SphereGeometry(0.016, 10, 8),
        goldMat,
        false
      );
      charm.position.set(0, 0.378, 0.21);
    } else if (style === 'blouse_bow') {
      // Feminine chiffon blouse with crisp ruffled stand collar & sculpted silk ribbon bow!
      const collarBand = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.CylinderGeometry(0.104, 0.112, 0.048, 20),
        creamWhiteMat,
        true
      );
      collarBand.position.set(0, 0.502, 0.004);

      // Sculpted 3D silk bow knot + twin bow loops + flowing ribbon tails
      const bowGroup = new THREE.Group();
      bowGroup.position.set(0, 0.455, 0.172);
      bowGroup.rotation.x = -0.25;

      const bowKnot = this.addOutlinedMesh(
        bowGroup,
        new THREE.SphereGeometry(0.022, 10, 8),
        this.tieMat,
        true
      );
      bowKnot.scale.set(1.0, 0.9, 0.75);

      for (const side of [-1, 1]) {
        const loop = this.addOutlinedMesh(
          bowGroup,
          new THREE.SphereGeometry(0.036, 12, 10),
          this.tieMat,
          true
        );
        loop.scale.set(1.25, 0.72, 0.45);
        loop.position.set(side * 0.042, 0.004, 0.002);
        loop.rotation.z = side * 0.22;

        const tail = this.addOutlinedMesh(
          bowGroup,
          new THREE.BoxGeometry(0.026, 0.115, 0.01),
          this.tieMat,
          true
        );
        tail.position.set(side * 0.022, -0.068, 0.012);
        tail.rotation.z = side * 0.24;
      }
      this.innerTopGroup.add(bowGroup);

      // Delicate pearl blouse buttons below bow
      for (let i = 0; i < 3; i++) {
        const pearl = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.SphereGeometry(0.011, 8, 8),
          pearlMat,
          false
        );
        pearl.position.set(0, 0.30 - i * 0.068, 0.228 - i * 0.004);
      }
    } else if (style === 'vneck_knit') {
      // Cozy V-neck knit sweater showing collarbone skin & delicate pearl necklace
      const vSkin = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.ConeGeometry(0.072, 0.135, 3),
        this.skinMat,
        false
      );
      vSkin.rotation.x = Math.PI - 0.34;
      vSkin.scale.set(1.0, 1.0, 0.25);
      vSkin.position.set(0, 0.435, 0.155);

      // Ribbed V-neck border strips
      const trimColor = new THREE.Color(this.config.innerTopColor).multiplyScalar(0.88).getStyle();
      const trimMat = makeToonMat(trimColor);
      for (const side of [-1, 1]) {
        const rib = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.CapsuleGeometry(0.013, 0.135, 6, 8),
          trimMat,
          false
        );
        rib.position.set(side * 0.044, 0.43, 0.168);
        rib.rotation.z = -side * 0.44;
        rib.rotation.x = -0.34;
      }

      // Delicate gold pendant resting neatly on collarbone
      const pendant = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.SphereGeometry(0.013, 10, 8),
        pearlMat,
        false
      );
      pendant.position.set(0, 0.438, 0.168);
    } else if (style === 'cardigan') {
      // Soft knit open cardigan layered over crisp white inner camisole/tee + cute buttons!
      // White inner camisole front panel
      const innerTee = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.BoxGeometry(0.115, 0.44, 0.045),
        creamWhiteMat,
        false
      );
      innerTee.position.set(0, 0.25, 0.205);
      innerTee.rotation.x = -0.05;

      // Subtle scoop-neck skin cutout at top of white inner cami
      const scoop = this.addOutlinedMesh(
        this.innerTopGroup,
        new THREE.SphereGeometry(0.068, 12, 10),
        this.skinMat,
        false
      );
      scoop.scale.set(1.05, 0.72, 0.35);
      scoop.position.set(0, 0.468, 0.145);

      // Soft colored cardigan placket borders framing the white center
      const trimMat = makeToonMat(
        new THREE.Color(this.config.innerTopColor).multiplyScalar(0.9).getStyle()
      );
      for (const side of [-1, 1]) {
        const placket = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.BoxGeometry(0.032, 0.44, 0.025),
          trimMat,
          true
        );
        placket.position.set(side * 0.068, 0.245, 0.214);
        placket.rotation.y = side * 0.24;
      }

      // Cute pearl cardigan buttons along right placket
      for (let i = 0; i < 4; i++) {
        const btn = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.SphereGeometry(0.013, 8, 8),
          pearlMat,
          false
        );
        btn.position.set(0.072, 0.35 - i * 0.078, 0.228);
      }
    } else {
      // Classic collared shirt / formal shirt + tie
      for (const side of [-1, 1]) {
        const collar = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.BoxGeometry(0.072, 0.045, 0.022),
          creamWhiteMat,
          true
        );
        collar.position.set(side * 0.048, 0.485, 0.115);
        collar.rotation.z = -side * 0.35;
        collar.rotation.y = side * 0.28;
      }

      if (style === 'shirt_tie') {
        const tieKnot = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.SphereGeometry(0.024, 10, 8),
          this.tieMat,
          true
        );
        tieKnot.position.set(0, 0.46, 0.155);

        const tieBlade = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.BoxGeometry(0.044, 0.22, 0.018),
          this.tieMat,
          true
        );
        tieBlade.position.set(0, 0.345, 0.198);
        tieBlade.rotation.x = -0.18;

        const tieTip = this.addOutlinedMesh(
          this.innerTopGroup,
          new THREE.ConeGeometry(0.031, 0.045, 4),
          this.tieMat,
          true
        );
        tieTip.rotation.x = Math.PI - 0.18;
        tieTip.rotation.y = Math.PI / 4;
        tieTip.position.set(0, 0.225, 0.218);
      }
    }
  }

  private buildIdBadge(): void {
    const lanyardMat = makeToonMat('#1d8ce0');
    const holderMat = makeToonMat('#1e293b');
    const cardTex = this.createIdBadgeTexture();
    const cardFaceMat = new THREE.MeshBasicMaterial({ map: cardTex });

    for (const side of [-1, 1]) {
      const strap = this.addOutlinedMesh(
        this.idBadgeGroup,
        new THREE.BoxGeometry(0.014, 0.16, 0.008),
        lanyardMat,
        false
      );
      strap.position.set(side * 0.045, 0.395, -0.02);
      strap.rotation.z = side * 0.45;
      strap.rotation.x = -0.22;
    }

    const holder = this.addOutlinedMesh(
      this.idBadgeGroup,
      new THREE.BoxGeometry(0.095, 0.115, 0.014),
      holderMat,
      true
    );
    holder.position.set(0, 0.265, 0.004);

    const cardFace = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.098), cardFaceMat);
    cardFace.position.set(0, 0.265, 0.013);
    this.idBadgeGroup.add(cardFace);

    this.idBadgeGroup.position.set(0, 0, 0.244);
  }

  private createIdBadgeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 128, 160);
      ctx.fillStyle = '#1d8ce0';
      ctx.fillRect(0, 0, 128, 36);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('BSL-2 ID', 22, 24);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(34, 48, 60, 56);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.arc(64, 68, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(64, 100, 22, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#1e293b';
      for (let x = 18; x < 110; x += 8) {
        ctx.fillRect(x, 120, 4, 24);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildArmsAndHands(): void {
    const buildSide = (
      shoulderPivot: THREE.Group,
      coatSleeveGroup: THREE.Group,
      gloveGroup: THREE.Group,
      sideSign: number
    ): void => {
      const sleeve = this.addOutlinedMesh(
        shoulderPivot,
        new THREE.CapsuleGeometry(0.068, 0.16, 8, 16),
        this.innerTopMat,
        true
      );
      sleeve.position.y = -0.125;

      const coatSleeve = this.addOutlinedMesh(
        coatSleeveGroup,
        new THREE.CapsuleGeometry(0.078, 0.17, 8, 16),
        this.labCoatMat,
        true
      );
      coatSleeve.position.y = -0.125;
      shoulderPivot.add(coatSleeveGroup);

      const palm = this.addOutlinedMesh(
        shoulderPivot,
        new THREE.SphereGeometry(0.064, 14, 12),
        this.skinMat,
        true
      );
      palm.scale.set(0.95, 1.05, 0.96);
      palm.position.set(0, -0.275, 0.012);

      const thumb = this.addOutlinedMesh(
        shoulderPivot,
        new THREE.SphereGeometry(0.025, 10, 8),
        this.skinMat,
        false
      );
      thumb.position.set(-sideSign * 0.044, -0.265, 0.044);

      const glovePalm = this.addOutlinedMesh(
        gloveGroup,
        new THREE.SphereGeometry(0.069, 14, 12),
        this.gloveMat,
        true
      );
      glovePalm.scale.set(0.96, 1.06, 0.98);
      glovePalm.position.set(0, -0.275, 0.012);

      const gloveThumb = this.addOutlinedMesh(
        gloveGroup,
        new THREE.SphereGeometry(0.028, 10, 8),
        this.gloveMat,
        false
      );
      gloveThumb.position.set(-sideSign * 0.046, -0.265, 0.046);

      const gloveCuff = this.addOutlinedMesh(
        gloveGroup,
        new THREE.CylinderGeometry(0.066, 0.068, 0.05, 14),
        this.gloveMat,
        true
      );
      gloveCuff.position.set(0, -0.225, 0.005);

      shoulderPivot.add(gloveGroup);
    };

    buildSide(this.rightShoulderPivot, this.rightCoatSleeveGroup, this.rightGloveGroup, -1);
    buildSide(this.leftShoulderPivot, this.leftCoatSleeveGroup, this.leftGloveGroup, 1);
  }

  private buildHeadAndAccessories(): void {
    this.headMesh = this.addOutlinedMesh(
      this.headPivot,
      new THREE.SphereGeometry(0.312, 32, 24),
      this.skinMat,
      true
    );
    this.headMesh.scale.set(1.06, 0.98, 0.98);
    this.headMesh.position.set(0, 0.32, 0);

    // Subtle cute rounded double-chin for chubby male beer-belly look
    this.doubleChinMesh = this.addOutlinedMesh(
      this.headPivot,
      new THREE.SphereGeometry(0.155, 16, 12),
      this.skinMat,
      true
    );
    this.doubleChinMesh.scale.set(1.32, 0.52, 0.95);
    this.doubleChinMesh.position.set(0, 0.058, 0.115);
    this.doubleChinMesh.visible = false;

    const earGeo = new THREE.SphereGeometry(0.06, 12, 10);
    for (const side of [-1, 1]) {
      const ear = this.addOutlinedMesh(this.headPivot, earGeo, this.skinMat, true);
      ear.scale.set(0.55, 1.0, 0.85);
      ear.position.set(side * 0.328, 0.305, -0.01);
    }

    this.headPivot.add(this.faceRigGroup);
    this.headPivot.add(this.hairRootGroup);

    this.buildGlasses();
    this.headPivot.add(this.glassesGroup);
  }

  // ---------------------------------------------------------------------------
  // Expressive 3D Nintendo Face Rig with Distinct Gender & Makeup Features!
  // ---------------------------------------------------------------------------

  private rebuildFaceRig(): void {
    this.clearGroup(this.faceRigGroup);
    this.eyeBlinkGroups = [];
    this.sweatDropMesh = null;
    this.angerVeinSprite = null;

    const cfg = this.config;
    const isMakeup = cfg.hasMakeup;
    const isFemale = cfg.gender === 'female';
    const eyeDarkMat = new THREE.MeshBasicMaterial({ color: '#1a202c' });
    const eyeIrisMat = new THREE.MeshBasicMaterial({ color: cfg.eyeColor });
    const catchlightMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const browMat = makeToonMat(cfg.baseHairColor);
    const noseMat = makeToonMat(new THREE.Color(cfg.skinColor).multiplyScalar(0.92).getStyle());

    const eyeX = 0.105;
    const eyeY = 0.318;
    const eyeZ = 0.288;

    for (const side of [-1, 1]) {
      const eyeHolder = new THREE.Group();
      eyeHolder.position.set(side * eyeX, eyeY, eyeZ);
      eyeHolder.rotation.y = side * 0.31;
      eyeHolder.rotation.x = -0.02;

      const blinkGroup = new THREE.Group();
      eyeHolder.add(blinkGroup);
      this.eyeBlinkGroups.push(blinkGroup);

      // Soft pastel eyeshadow halo above female / makeup eyes
      if (isMakeup) {
        const shadowMat = new THREE.MeshBasicMaterial({
          color: '#f2a2b4',
          transparent: true,
          opacity: 0.46,
          depthWrite: false,
        });
        const eyeShadow = new THREE.Mesh(new THREE.CircleGeometry(0.056, 16, 0, Math.PI), shadowMat);
        eyeShadow.position.set(side * 0.005, 0.016, -0.002);
        eyeShadow.scale.set(1.15, 0.9, 1);
        blinkGroup.add(eyeShadow);
      }

      // Slightly larger sparkling eyes when female/makeup vs crisp sporty eyes for male
      const baseRadius = isMakeup || isFemale ? 0.042 : 0.036;
      const eyeHeight =
        cfg.expression === 'tired'
          ? baseRadius * 1.15
          : baseRadius * (isMakeup || isFemale ? 1.48 : 1.38);

      const eyeBase = new THREE.Mesh(new THREE.SphereGeometry(baseRadius, 16, 12), eyeDarkMat);
      eyeBase.scale.set(0.95, eyeHeight / baseRadius, 0.35);
      blinkGroup.add(eyeBase);

      // Vibrant lower iris crescent
      const iris = new THREE.Mesh(new THREE.SphereGeometry(baseRadius * 0.78, 12, 10), eyeIrisMat);
      iris.scale.set(0.92, 0.88, 0.36);
      iris.position.set(0, -0.012, 0.005);
      blinkGroup.add(iris);

      // Glossy Nintendo dual catchlights (extra bright star-like sparkle for makeup!)
      const sparkle1 = new THREE.Mesh(
        new THREE.SphereGeometry(isMakeup ? 0.016 : 0.013, 10, 8),
        catchlightMat
      );
      sparkle1.scale.set(1.0, 1.0, 0.42);
      sparkle1.position.set(-0.013, 0.02, 0.015);
      blinkGroup.add(sparkle1);

      const sparkle2 = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 8, 8), catchlightMat);
      sparkle2.scale.set(1.0, 1.0, 0.42);
      sparkle2.position.set(0.013, -0.016, 0.015);
      blinkGroup.add(sparkle2);

      // Bold dramatic curved upper lash arch + 3 exaggerated fanning outer eyelashes!
      if (isMakeup) {
        const lashArch = new THREE.Mesh(
          new THREE.TorusGeometry(baseRadius * 1.16, 0.008, 8, 16, Math.PI * 0.92),
          eyeDarkMat
        );
        lashArch.position.set(0, 0.006, 0.008);
        lashArch.rotation.z = Math.PI * 0.04;
        blinkGroup.add(lashArch);

        // 3 distinct sweeping outer eyelashes (classic cute Nintendo / Animal Crossing makeup!)
        const fanSpecs: Array<[number, number, number, number]> = [
          // [offsetX, offsetY, length, angle]
          [0.044, 0.042, 0.038, -0.62],
          [0.052, 0.022, 0.036, -1.02],
          [0.048, 0.002, 0.028, -1.35],
        ];
        for (const [lx, ly, len, ang] of fanSpecs) {
          const lash = new THREE.Mesh(new THREE.ConeGeometry(0.0085, len, 6), eyeDarkMat);
          lash.position.set(side * lx, ly, 0.008);
          lash.rotation.z = side * ang;
          blinkGroup.add(lash);
        }
      }

      // Tired sleepy upper eyelid for Senior / tired expression
      if (cfg.expression === 'tired') {
        const lid = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.038, 0.028), this.skinMat);
        lid.position.set(0, 0.038, 0.008);
        blinkGroup.add(lid);

        const lidLine = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.009, 0.03), eyeDarkMat);
        lidLine.position.set(0, 0.02, 0.009);
        blinkGroup.add(lidLine);
      } else if (cfg.expression === 'angry') {
        // Fierce diagonally chopped glaring upper eyelid + tense lower squint!
        const angryLid = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.056, 0.03), this.skinMat);
        angryLid.position.set(-side * 0.006, 0.044, 0.01);
        angryLid.rotation.z = side * 0.42;
        blinkGroup.add(angryLid);

        const glareLine = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.014, 0.032), eyeDarkMat);
        glareLine.position.set(-side * 0.004, 0.018, 0.012);
        glareLine.rotation.z = side * 0.42;
        blinkGroup.add(glareLine);

        const lowerSquint = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.024, 0.026), this.skinMat);
        lowerSquint.position.set(0, -0.052, 0.008);
        lowerSquint.rotation.z = -side * 0.14;
        blinkGroup.add(lowerSquint);
      }

      this.faceRigGroup.add(eyeHolder);

      // 2. Gender-Distinct Eyebrows (thick bold male brows vs slim arched female brows)
      const baseBrowThick = cfg.gender === 'male' ? 0.0135 : isFemale ? 0.0068 : 0.0095;
      const browThickness = cfg.expression === 'angry' ? Math.max(baseBrowThick * 1.9, 0.0155) : baseBrowThick;
      const brow = new THREE.Mesh(
        new THREE.CapsuleGeometry(browThickness, cfg.expression === 'angry' ? 0.072 : cfg.gender === 'male' ? 0.062 : 0.054, 6, 10),
        browMat
      );
      brow.rotation.z = Math.PI / 2;
      brow.position.set(side * 0.105, isFemale ? 0.408 : 0.396, 0.278);
      brow.rotation.y = side * 0.28;

      if (cfg.expression === 'focused') {
        brow.rotation.z = Math.PI / 2 + side * 0.24;
        brow.position.y -= 0.006;
      } else if (cfg.expression === 'confused') {
        brow.rotation.z = Math.PI / 2 - side * 0.26;
        brow.position.y += 0.006;
      } else if (cfg.expression === 'smug') {
        // Cheeky "屁孩" asymmetrical cocked eyebrow (left brow cocked up, right brow mischievous!)
        if (side === 1) {
          brow.rotation.z = Math.PI / 2 - 0.28;
          brow.position.y += 0.014;
        } else {
          brow.rotation.z = Math.PI / 2 - 0.34;
          brow.position.y -= 0.006;
        }
      } else if (cfg.expression === 'angry') {
        // Steep, heavily crushed V-shaped furious eyebrows pressing down over the eyes!
        brow.rotation.z = Math.PI / 2 + side * 0.56;
        brow.position.y -= 0.032;
        brow.position.x -= side * 0.014;
        brow.position.z += 0.012;
      } else if (cfg.expression === 'tired') {
        brow.rotation.z = Math.PI / 2 - side * 0.18;
      } else if (cfg.expression === 'happy') {
        brow.position.y += 0.008;
      }
      this.faceRigGroup.add(brow);

      // 3. Vibrant Kawaii Makeup Cheek Blush (with cute highlight dot!)
      if (cfg.hasBlush) {
        const blushGroup = new THREE.Group();
        blushGroup.position.set(side * 0.172, 0.252, 0.264);
        blushGroup.rotation.y = side * 0.54;
        blushGroup.rotation.x = 0.14;

        const blushPad = new THREE.Mesh(
          new THREE.CircleGeometry(isMakeup ? 0.052 : 0.042, 18),
          new THREE.MeshBasicMaterial({
            color: isMakeup ? '#ff7c98' : '#f78da0',
            transparent: true,
            opacity: isMakeup ? 0.62 : 0.42,
            depthWrite: false,
          })
        );
        blushPad.scale.set(1.28, 0.74, 1);
        blushGroup.add(blushPad);

        if (isMakeup) {
          // Cute toy-figurine glossy blush highlight dot!
          const dot = new THREE.Mesh(
            new THREE.CircleGeometry(0.009, 10),
            new THREE.MeshBasicMaterial({
              color: '#ffffff',
              transparent: true,
              opacity: 0.75,
              depthWrite: false,
            })
          );
          dot.position.set(-side * 0.016, 0.01, 0.002);
          blushGroup.add(dot);
        }

        this.faceRigGroup.add(blushGroup);
      }

      // 4. Subtle Under-Eye Dark Circles (學長姐熬夜趕實驗)
      if (cfg.hasEyeBags || cfg.expression === 'tired') {
        const bag = new THREE.Mesh(
          new THREE.TorusGeometry(0.038, 0.0058, 6, 14, Math.PI * 0.7),
          new THREE.MeshBasicMaterial({
            color: '#766b94',
            transparent: true,
            opacity: 0.58,
          })
        );
        bag.position.set(side * 0.105, 0.278, 0.289);
        bag.rotation.y = side * 0.3;
        bag.rotation.z = Math.PI * 1.15;
        this.faceRigGroup.add(bag);
      }
    }

    // 5. Cute 3D Button Nose
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), noseMat);
    nose.scale.set(1.0, 0.82, 0.78);
    nose.position.set(0, 0.268, 0.314);
    this.faceRigGroup.add(nose);

    // 6. Sculpted 3D Mustache & Beard
    if (cfg.facialHair === 'mustache' || cfg.facialHair === 'beard') {
      for (const side of [-1, 1]) {
        const stache = this.addOutlinedMesh(
          this.faceRigGroup,
          new THREE.CapsuleGeometry(0.022, 0.055, 6, 10),
          browMat,
          false
        );
        stache.scale.set(1.0, 1.0, 0.6);
        stache.position.set(side * 0.042, 0.228, 0.306);
        stache.rotation.z = Math.PI / 2 - side * 0.28;
        stache.rotation.y = side * 0.14;
      }
    }
    if (cfg.facialHair === 'beard') {
      const goatee = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 10), browMat);
      goatee.scale.set(1.15, 0.75, 0.45);
      goatee.position.set(0, 0.145, 0.284);
      this.faceRigGroup.add(goatee);
    }

    // 7. Expressive Mouth (with rosy lipstick/gloss accent when makeup is ON!)
    const mouthColor = isMakeup ? '#e05874' : '#7a3b3e';
    const mouthMat = new THREE.MeshBasicMaterial({ color: mouthColor });

    if (cfg.expression === 'happy') {
      const mouthOpen = new THREE.Mesh(
        new THREE.CircleGeometry(0.036, 16, Math.PI, Math.PI),
        new THREE.MeshBasicMaterial({ color: isMakeup ? '#c93a58' : '#993842' })
      );
      mouthOpen.position.set(0, 0.205, 0.30);
      mouthOpen.rotation.x = 0.24;

      const tongue = new THREE.Mesh(
        new THREE.CircleGeometry(0.021, 12, 0, Math.PI),
        new THREE.MeshBasicMaterial({ color: '#ff8da1' })
      );
      tongue.position.set(0, 0.175, 0.304);
      tongue.rotation.x = 0.24;
      this.faceRigGroup.add(mouthOpen, tongue);
    } else if (cfg.expression === 'confused') {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.042, 0.195, 0.293),
        new THREE.Vector3(-0.018, 0.206, 0.299),
        new THREE.Vector3(0.018, 0.188, 0.299),
        new THREE.Vector3(0.042, 0.198, 0.293),
      ]);
      const wavyMouth = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0068, 8, false), mouthMat);
      this.faceRigGroup.add(wavyMouth);

      // Glossy animated 3D blue sweat drop
      const dropGroup = new THREE.Group();
      const dropMat = makeToonMat('#38bdf8');
      const dropBottom = this.addOutlinedMesh(
        dropGroup,
        new THREE.SphereGeometry(0.022, 10, 8),
        dropMat,
        true
      );
      dropBottom.scale.set(0.85, 1.0, 0.6);
      const dropTop = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.038, 10), dropMat);
      dropTop.position.y = 0.025;
      dropTop.scale.set(0.85, 1.0, 0.6);
      dropGroup.add(dropTop);

      const dropShine = new THREE.Mesh(new THREE.SphereGeometry(0.006, 8, 6), catchlightMat);
      dropShine.position.set(-0.006, 0.004, 0.013);
      dropGroup.add(dropShine);

      dropGroup.position.set(0.215, 0.405, 0.228);
      dropGroup.rotation.y = 0.62;
      this.faceRigGroup.add(dropGroup);
      this.sweatDropMesh = dropGroup;
    } else if (cfg.expression === 'smug') {
      // Cheeky "屁孩" lopsided smirk with a playful tiny white fang!
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.045, 0.194, 0.292),
        new THREE.Vector3(-0.005, 0.186, 0.299),
        new THREE.Vector3(0.032, 0.198, 0.296),
        new THREE.Vector3(0.056, 0.214, 0.288),
      ]);
      const smirk = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0072, 8, false), mouthMat);
      this.faceRigGroup.add(smirk);

      // Cute mischievous anime/Nintendo little fang peeking from the smirk!
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.018, 4), catchlightMat);
      fang.rotation.x = Math.PI;
      fang.position.set(0.032, 0.188, 0.299);
      this.faceRigGroup.add(fang);
    } else if (cfg.expression === 'angry') {
      // Contorted furious yelling / snarling mouth with bared clenched teeth + brow pinch wrinkles!
      const darkMouthMat = new THREE.MeshBasicMaterial({ color: '#6b111c' });
      const mouthBorderMat = new THREE.MeshBasicMaterial({ color: '#1f1215' });
      const teethMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });

      // Wide twisted snarling mouth cavity (angled slightly for contorted enraged face!)
      const mouthGroup = new THREE.Group();
      mouthGroup.position.set(0, 0.194, 0.299);
      mouthGroup.rotation.x = 0.22;
      mouthGroup.rotation.z = 0.08;

      const mouthOuter = new THREE.Mesh(new THREE.PlaneGeometry(0.118, 0.064), mouthBorderMat);
      const mouthInner = new THREE.Mesh(new THREE.PlaneGeometry(0.104, 0.05), darkMouthMat);
      mouthInner.position.z = 0.002;

      // Clenched bared white upper & lower teeth bars with crisp tooth dividers
      const upperTeeth = new THREE.Mesh(new THREE.PlaneGeometry(0.098, 0.018), teethMat);
      upperTeeth.position.set(0, 0.014, 0.004);
      const lowerTeeth = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.015), teethMat);
      lowerTeeth.position.set(0, -0.015, 0.004);
      mouthGroup.add(mouthOuter, mouthInner, upperTeeth, lowerTeeth);

      for (const tx of [-0.026, 0, 0.026]) {
        const gap = new THREE.Mesh(new THREE.PlaneGeometry(0.0045, 0.048), mouthBorderMat);
        gap.position.set(tx, 0, 0.005);
        mouthGroup.add(gap);
      }
      this.faceRigGroup.add(mouthGroup);

      // Deep furious vertical furrow wrinkles pinched between the eyebrows
      for (const wx of [-0.018, 0.018]) {
        const wrinkle = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.0045, 0.032, 4, 6),
          new THREE.MeshBasicMaterial({ color: '#7f1d1d' })
        );
        wrinkle.position.set(wx, 0.352, 0.304);
        wrinkle.rotation.z = wx < 0 ? 0.14 : -0.14;
        this.faceRigGroup.add(wrinkle);
      }

      // Red-flushed angry forehead tint
      const angerFlush = new THREE.Mesh(
        new THREE.CircleGeometry(0.12, 16),
        new THREE.MeshBasicMaterial({
          color: '#ef4444',
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        })
      );
      angerFlush.scale.set(1.45, 0.55, 1);
      angerFlush.position.set(0, 0.39, 0.296);
      this.faceRigGroup.add(angerFlush);

      // BIG pulsing 3-arc cartoon anger vein symbol (exact match to uploaded PNG!) beside head!
      const veinSprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: makeAngryVeinTexture(),
          transparent: true,
          depthTest: false,
        })
      );
      veinSprite.scale.set(0.38, 0.38, 1);
      veinSprite.position.set(0.32, 0.52, 0.12);
      veinSprite.renderOrder = 8;
      this.faceRigGroup.add(veinSprite);
      this.angerVeinSprite = veinSprite;
    } else if (cfg.expression === 'tired') {
      const flatMouth = new THREE.Mesh(
        new THREE.CapsuleGeometry(isMakeup ? 0.0085 : 0.0055, 0.042, 4, 8),
        mouthMat
      );
      flatMouth.rotation.z = Math.PI / 2 + 0.08;
      flatMouth.position.set(0, 0.192, 0.298);
      this.faceRigGroup.add(flatMouth);
    } else if (cfg.expression === 'focused') {
      const smile = new THREE.Mesh(
        new THREE.TorusGeometry(0.028, isMakeup ? 0.0085 : 0.006, 8, 16, Math.PI * 0.65),
        mouthMat
      );
      smile.position.set(0, 0.212, 0.297);
      smile.rotation.z = Math.PI * 1.18;
      smile.rotation.x = 0.2;
      this.faceRigGroup.add(smile);
    } else {
      const smile = new THREE.Mesh(
        new THREE.TorusGeometry(0.032, isMakeup ? 0.009 : 0.0065, 8, 16, Math.PI * 0.78),
        mouthMat
      );
      smile.position.set(0, 0.214, 0.297);
      smile.rotation.z = Math.PI * 1.11;
      smile.rotation.x = 0.2;
      this.faceRigGroup.add(smile);
    }
  }

  private updateBlink(dt: number): void {
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      if (this.isBlinking) {
        this.isBlinking = false;
        this.blinkTimer = 2.4 + Math.random() * 2.8;
      } else {
        this.isBlinking = true;
        this.blinkTimer = 0.13;
      }
    }
    const target = this.isBlinking ? 0.08 : 1.0;
    this.blinkProgress = lerp(this.blinkProgress, target, 1 - Math.exp(-32 * dt));
    for (const grp of this.eyeBlinkGroups) {
      grp.scale.y = this.blinkProgress;
    }
  }

  // ---------------------------------------------------------------------------
  // Head Accessories (Optional Glasses Only; No Goggles or Masks)
  // ---------------------------------------------------------------------------

  private buildGlasses(): void {
    const frameMat = makeToonMat('#263244');
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: '#e0f4ff',
      roughness: 0.05,
      transparent: true,
      opacity: 0.15,
      clearcoat: 1.0,
      depthWrite: false,
    });

    const ringGeo = new THREE.TorusGeometry(0.072, 0.0085, 8, 22);
    const lensGeo = new THREE.CircleGeometry(0.068, 18);

    for (const side of [-1, 1]) {
      const frame = this.addOutlinedMesh(this.glassesGroup, ringGeo, frameMat, false);
      frame.position.set(side * 0.108, 0.318, 0.328);
      frame.rotation.y = side * 0.22;

      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(side * 0.108, 0.318, 0.328);
      lens.rotation.y = side * 0.22;
      this.glassesGroup.add(lens);

      const temple = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.011, 0.30), frameMat);
      temple.position.set(side * 0.245, 0.318, 0.175);
      temple.rotation.y = -side * 0.44;
      this.glassesGroup.add(temple);
    }

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.011, 0.012), frameMat);
    bridge.position.set(0, 0.324, 0.338);
    this.glassesGroup.add(bridge);
  }

  // ---------------------------------------------------------------------------
  // 13 Modular Sculpted Nintendo Hairstyles + Two-Tone Morandi Highlights
  // ---------------------------------------------------------------------------

  private rebuildHair(style: HairStyle, highlightMode: HighlightMode): void {
    this.clearGroup(this.hairRootGroup);
    this.hairSwingPivots = [];

    const useStreaks = highlightMode === 'streaks' || highlightMode === 'both';
    const useOmbre = highlightMode === 'ombre' || highlightMode === 'both';
    const streakMat = useStreaks ? this.highlightHairMat : this.baseHairMat;
    const tipMat = useOmbre ? this.highlightHairMat : this.baseHairMat;

    if (style === 'hairnet') {
      this.buildHairnetModule();
      return;
    }

    if (style === 'buzz_undercut') {
      this.buildBuzzUndercut(streakMat, tipMat);
      return;
    }

    // 1. Clean Open-Face Hair Crown Dome (never covers eyebrows or eyes!)
    const crown = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.SphereGeometry(0.332, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.44),
      this.baseHairMat,
      true
    );
    crown.scale.set(1.06, 1.0, 1.0);
    crown.position.set(0, 0.335, -0.012);
    crown.rotation.x = -0.22;

    // 2. Clean Back-of-Skull Hair Shell (wide open front face window)
    const backShell = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.SphereGeometry(0.33, 24, 16, Math.PI * 0.84, Math.PI * 1.32, Math.PI * 0.24, Math.PI * 0.56),
      this.baseHairMat,
      true
    );
    backShell.scale.set(1.06, 0.99, 1.0);
    backShell.position.set(0, 0.322, -0.012);

    // 3. Cute Ear-Framing Sideburns / Inner-Ear Highlight Locks
    if (style !== 'bob' && style !== 'long_straight' && style !== 'shoulder_length' && style !== 'long_wavy') {
      for (const side of [-1, 1]) {
        const lock = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.CapsuleGeometry(0.044, 0.135, 6, 10),
          streakMat,
          true
        );
        lock.position.set(side * 0.285, 0.325, 0.115);
        lock.rotation.z = -side * 0.14;
        lock.rotation.x = 0.14;
      }
    }

    // 4. Style-Specific Sculpted Modules
    switch (style) {
      case 'long_straight': {
        // Flowing waist-length straight hair draping smoothly down the back & shoulders!
        this.addAiryStraightBangs(streakMat);

        // Face-framing front hime/side locks reaching collarbone
        for (const side of [-1, 1]) {
          const sideUpper = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.CapsuleGeometry(0.052, 0.28, 8, 12),
            this.baseHairMat,
            true
          );
          sideUpper.position.set(side * 0.292, 0.21, 0.115);
          sideUpper.rotation.z = -side * 0.06;

          const sideTip = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.ConeGeometry(0.05, 0.16, 10),
            streakMat,
            true
          );
          sideTip.rotation.x = Math.PI;
          sideTip.position.set(side * 0.295, 0.01, 0.125);
        }

        // Long swinging back hair curtain (upper base -> lower ombré tip!)
        const longPivot = new THREE.Group();
        longPivot.position.set(0, 0.28, -0.14);

        const backUpper = this.addOutlinedMesh(
          longPivot,
          new THREE.CylinderGeometry(0.32, 0.355, 0.42, 24, 1, false, Math.PI * 0.56, Math.PI * 0.88),
          this.baseHairMat,
          true
        );
        backUpper.scale.set(1.06, 1.0, 0.85);
        backUpper.position.set(0, -0.20, 0.06);

        const backLower = this.addOutlinedMesh(
          longPivot,
          new THREE.CylinderGeometry(0.355, 0.33, 0.28, 24, 1, false, Math.PI * 0.56, Math.PI * 0.88),
          tipMat,
          true
        );
        backLower.scale.set(1.06, 1.0, 0.85);
        backLower.position.set(0, -0.54, 0.06);

        // Soft sculpted bottom hem scallops
        for (let i = -2; i <= 2; i++) {
          const scallop = this.addOutlinedMesh(
            longPivot,
            new THREE.SphereGeometry(0.085, 12, 10),
            tipMat,
            true
          );
          scallop.scale.set(1.0, 0.72, 0.55);
          scallop.position.set(i * 0.115, -0.68, -0.18 + Math.abs(i) * 0.032);
        }

        this.hairRootGroup.add(longPivot);
        this.hairSwingPivots.push(longPivot);
        break;
      }

      case 'shoulder_length': {
        // Graceful layered shoulder-length hair curving gently inward at the tips!
        this.addCutePartedBangs(streakMat);

        // Cheek & shoulder framing locks
        for (const side of [-1, 1]) {
          const lock = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.CapsuleGeometry(0.056, 0.22, 8, 12),
            this.baseHairMat,
            true
          );
          lock.position.set(side * 0.305, 0.225, 0.092);
          lock.rotation.z = side * 0.12;

          const curlTip = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.SphereGeometry(0.066, 12, 10),
            tipMat,
            true
          );
          curlTip.scale.set(1.05, 0.85, 1.15);
          curlTip.position.set(side * 0.285, 0.08, 0.105);
        }

        const midPivot = new THREE.Group();
        midPivot.position.set(0, 0.28, -0.06);

        const upperShell = this.addOutlinedMesh(
          midPivot,
          new THREE.CylinderGeometry(0.34, 0.375, 0.28, 24, 1, false, Math.PI * 0.44, Math.PI * 1.12),
          this.baseHairMat,
          true
        );
        upperShell.scale.set(1.06, 1.0, 0.92);
        upperShell.position.set(0, -0.08, 0.03);

        // Flared-inward collarbone ombré tips
        const lowerTip = this.addOutlinedMesh(
          midPivot,
          new THREE.CylinderGeometry(0.375, 0.345, 0.15, 24, 1, false, Math.PI * 0.44, Math.PI * 1.12),
          tipMat,
          true
        );
        lowerTip.scale.set(1.06, 1.0, 0.92);
        lowerTip.position.set(0, -0.29, 0.03);

        this.hairRootGroup.add(midPivot);
        this.hairSwingPivots.push(midPivot);
        break;
      }

      case 'long_wavy': {
        // Romantic sculpted cascading Nintendo wavy curls!
        this.addCutePartedBangs(streakMat);

        const wavePivot = new THREE.Group();
        wavePivot.position.set(0, 0.28, -0.10);

        // 5 cascading plump wave columns down the back & shoulders
        const cols: Array<[number, number, boolean]> = [
          [-0.27, 0.08, true],
          [-0.145, -0.14, false],
          [0.0, -0.19, false],
          [0.145, -0.14, false],
          [0.27, 0.08, true],
        ];
        for (const [cx, cz, isFrontSide] of cols) {
          for (let tier = 0; tier < 4; tier++) {
            const r = isFrontSide ? 0.072 - tier * 0.006 : 0.095 - tier * 0.008;
            const mat = tier >= 2 ? tipMat : tier === 1 && isFrontSide ? streakMat : this.baseHairMat;
            const waveBall = this.addOutlinedMesh(
              wavePivot,
              new THREE.SphereGeometry(r, 12, 10),
              mat,
              true
            );
            const zigX = cx + (tier % 2 === 0 ? 0.018 : -0.018) * (cx === 0 ? 1 : Math.sign(cx));
            waveBall.scale.set(1.08, 1.18, 0.92);
            waveBall.position.set(zigX, -0.06 - tier * 0.145, cz - tier * 0.012);
          }
        }

        this.hairRootGroup.add(wavePivot);
        this.hairSwingPivots.push(wavePivot);
        break;
      }

      case 'bob': {
        this.addAiryStraightBangs(streakMat);

        const bobPivot = new THREE.Group();
        bobPivot.position.set(0, 0.33, -0.02);

        const bobUpper = this.addOutlinedMesh(
          bobPivot,
          new THREE.CylinderGeometry(0.342, 0.362, 0.22, 26, 1, false, Math.PI * 0.38, Math.PI * 1.24),
          this.baseHairMat,
          true
        );
        bobUpper.scale.set(1.06, 1, 0.99);
        bobUpper.position.set(0, -0.01, 0.01);

        const bobLower = this.addOutlinedMesh(
          bobPivot,
          new THREE.CylinderGeometry(0.362, 0.332, 0.115, 26, 1, false, Math.PI * 0.38, Math.PI * 1.24),
          tipMat,
          true
        );
        bobLower.scale.set(1.06, 1, 0.99);
        bobLower.position.set(0, -0.175, 0.01);

        this.hairRootGroup.add(bobPivot);
        this.hairSwingPivots.push(bobPivot);
        break;
      }

      case 'high_ponytail': {
        this.addCutePartedBangs(streakMat);

        const scrunchy = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.TorusGeometry(0.072, 0.024, 8, 18),
          makeToonMat('#38bdf8'),
          true
        );
        scrunchy.position.set(0, 0.48, -0.31);
        scrunchy.rotation.x = 0.58;

        const ponyPivot = new THREE.Group();
        ponyPivot.position.set(0, 0.475, -0.325);

        const upperTail = this.addOutlinedMesh(
          ponyPivot,
          new THREE.SphereGeometry(0.115, 16, 14),
          this.baseHairMat,
          true
        );
        upperTail.scale.set(0.95, 1.38, 1.0);
        upperTail.position.set(0, -0.095, -0.085);
        upperTail.rotation.x = 0.48;

        const lowerTail = this.addOutlinedMesh(
          ponyPivot,
          new THREE.ConeGeometry(0.105, 0.34, 14),
          tipMat,
          true
        );
        lowerTail.rotation.x = Math.PI + 0.18;
        lowerTail.position.set(0, -0.32, -0.145);

        const highlightRibbon = this.addOutlinedMesh(
          ponyPivot,
          new THREE.CapsuleGeometry(0.036, 0.22, 6, 10),
          streakMat,
          true
        );
        highlightRibbon.position.set(0.068, -0.175, -0.098);
        highlightRibbon.rotation.x = 0.36;
        highlightRibbon.rotation.z = 0.16;

        this.hairRootGroup.add(ponyPivot);
        this.hairSwingPivots.push(ponyPivot);
        break;
      }

      case 'bun': {
        this.addCutePartedBangs(streakMat);

        const bunCore = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.SphereGeometry(0.145, 18, 16),
          this.baseHairMat,
          true
        );
        bunCore.position.set(0, 0.505, -0.32);

        const bunRing = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.TorusGeometry(0.12, 0.032, 8, 18),
          tipMat,
          true
        );
        bunRing.position.set(0, 0.485, -0.295);
        bunRing.rotation.x = 0.48;

        const pin = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.CylinderGeometry(0.012, 0.012, 0.29, 8),
          makeToonMat('#f59e0b'),
          true
        );
        pin.rotation.z = Math.PI / 2 - 0.28;
        pin.position.set(0, 0.51, -0.32);
        break;
      }

      case 'double_bun': {
        this.addCutePartedBangs(streakMat);

        for (const side of [-1, 1]) {
          const bun = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.SphereGeometry(0.125, 16, 14),
            this.baseHairMat,
            true
          );
          bun.position.set(side * 0.265, 0.555, -0.08);

          const tie = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.TorusGeometry(0.105, 0.025, 8, 16),
            tipMat,
            true
          );
          tie.position.set(side * 0.248, 0.525, -0.072);
          tie.rotation.y = side * 0.62;
          tie.rotation.x = 0.36;

          const wispPivot = new THREE.Group();
          wispPivot.position.set(side * 0.265, 0.445, -0.095);
          const wisp = this.addOutlinedMesh(
            wispPivot,
            new THREE.ConeGeometry(0.052, 0.175, 10),
            tipMat,
            true
          );
          wisp.rotation.x = Math.PI;
          wisp.position.y = -0.08;
          this.hairRootGroup.add(wispPivot);
          this.hairSwingPivots.push(wispPivot);
        }
        break;
      }

      case 'short_messy': {
        // Bold Nintendo / GaiaCraft spiky hair
        const spikeSpecs: Array<[number, number, number, number, number, number, number, boolean]> = [
          [0.0, 0.665, -0.02, -0.15, 0, 0.04, 1.12, false],
          [-0.14, 0.625, 0.04, 0.08, 0, 0.42, 1.0, true],
          [0.145, 0.62, 0.03, 0.06, 0, -0.44, 1.02, false],
          [-0.26, 0.51, -0.04, -0.08, 0, 0.82, 0.92, false],
          [0.26, 0.50, -0.04, -0.08, 0, -0.82, 0.92, true],
          [-0.12, 0.54, -0.24, -0.68, 0, 0.32, 0.96, false],
          [0.12, 0.54, -0.24, -0.68, 0, -0.32, 0.96, false],
          [0.0, 0.42, -0.33, -1.18, 0, 0, 0.94, true],
        ];
        for (const [x, y, z, rx, ry, rz, s, isHi] of spikeSpecs) {
          const spike = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.ConeGeometry(0.078 * s, 0.19 * s, 6),
            isHi ? tipMat : this.baseHairMat,
            true
          );
          spike.position.set(x, y, z);
          spike.rotation.set(rx, ry, rz);
        }

        const bangSpecs: Array<[number, number, number, number, boolean]> = [
          [-0.155, 0.475, 0.25, 0.32, false],
          [-0.055, 0.468, 0.278, 0.12, true],
          [0.055, 0.47, 0.278, -0.14, false],
          [0.155, 0.475, 0.25, -0.34, true],
        ];
        for (const [x, y, z, rz, isHi] of bangSpecs) {
          const tuft = this.addOutlinedMesh(
            this.hairRootGroup,
            new THREE.ConeGeometry(0.058, 0.14, 7),
            isHi ? streakMat : this.baseHairMat,
            true
          );
          tuft.rotation.x = Math.PI + 0.32;
          tuft.rotation.z = rz;
          tuft.position.set(x, y, z);
        }
        break;
      }

      case 'side_part': {
        // Sleek forehead-hugging Korean 6:4 curtain bangs (no protruding capsules/rings!)
        const topLift = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.SphereGeometry(0.335, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.36),
          this.baseHairMat,
          false
        );
        topLift.scale.set(1.06, 1.04, 1.01);
        topLift.position.set(0, 0.352, -0.008);
        topLift.rotation.x = -0.18;

        // Asymmetric 6:4 sweeping curtain bangs hugging the forehead curve
        const leftSweep = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.CylinderGeometry(0.338, 0.348, 0.13, 16, 1, false, -0.66, 0.72),
          this.baseHairMat,
          false
        );
        leftSweep.scale.set(1.06, 1.0, 1.0);
        leftSweep.position.set(0, 0.498, -0.008);
        leftSweep.rotation.z = -0.12;
        leftSweep.rotation.x = -0.06;

        const rightSweep = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.CylinderGeometry(0.338, 0.348, 0.12, 14, 1, false, 0.14, 0.52),
          this.baseHairMat,
          false
        );
        rightSweep.scale.set(1.06, 1.0, 1.0);
        rightSweep.position.set(0, 0.502, -0.008);
        rightSweep.rotation.z = 0.14;
        rightSweep.rotation.x = -0.06;

        const hiSweep = new THREE.Mesh(
          new THREE.CylinderGeometry(0.345, 0.354, 0.125, 10, 1, true, -0.22, 0.2),
          streakMat
        );
        hiSweep.scale.set(1.06, 1.0, 1.0);
        hiSweep.position.set(0, 0.497, -0.007);
        hiSweep.rotation.z = -0.12;
        hiSweep.rotation.x = -0.06;
        this.hairRootGroup.add(hiSweep);
        break;
      }

      case 'slick_back': {
        // Smooth sculpted swept-back crown (replaces parallel sausage capsules!)
        const slickCrown = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.SphereGeometry(0.338, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
          this.baseHairMat,
          true
        );
        slickCrown.scale.set(1.05, 1.06, 1.04);
        slickCrown.position.set(0, 0.358, -0.032);
        slickCrown.rotation.x = -0.34;

        const slickStreak = new THREE.Mesh(
          new THREE.SphereGeometry(0.344, 16, 10, -0.35, 0.7, 0.12, 0.32),
          streakMat
        );
        slickStreak.scale.set(1.05, 1.06, 1.04);
        slickStreak.position.set(0, 0.36, -0.03);
        slickStreak.rotation.x = -0.34;
        this.hairRootGroup.add(slickStreak);
        break;
      }

      case 'short_neat': {
        // Clean forehead-hugging 7:3 side-swept short bangs (no protruding capsules!)
        const mainFringe = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.CylinderGeometry(0.338, 0.347, 0.12, 18, 1, false, -0.62, 0.84),
          this.baseHairMat,
          false
        );
        mainFringe.scale.set(1.06, 1.0, 1.0);
        mainFringe.position.set(0, 0.502, -0.006);
        mainFringe.rotation.z = -0.1;
        mainFringe.rotation.x = -0.05;

        const sideTuck = this.addOutlinedMesh(
          this.hairRootGroup,
          new THREE.CylinderGeometry(0.338, 0.346, 0.105, 12, 1, false, 0.28, 0.38),
          this.baseHairMat,
          false
        );
        sideTuck.scale.set(1.06, 1.0, 1.0);
        sideTuck.position.set(0, 0.508, -0.006);
        sideTuck.rotation.z = 0.12;
        sideTuck.rotation.x = -0.05;

        const accentStrip = new THREE.Mesh(
          new THREE.CylinderGeometry(0.344, 0.352, 0.115, 10, 1, true, 0.02, 0.18),
          streakMat
        );
        accentStrip.scale.set(1.06, 1.0, 1.0);
        accentStrip.position.set(0, 0.501, -0.005);
        accentStrip.rotation.z = -0.1;
        accentStrip.rotation.x = -0.05;
        this.hairRootGroup.add(accentStrip);
        break;
      }
    }

    if (this.config.hasBaseballCap) {
      this.buildBaseballCap(this.config.capColor ?? '#2f4569');
    }
  }

  /**
   * Cute Nintendo chibi 3D baseball cap perched cleanly atop the hair crown
   * without blocking eyes or bangs.
   */
  private buildBaseballCap(capHex: string): void {
    const capMat = makeToonMat(capHex);
    const brimMat = makeToonMat(capHex);
    brimMat.color.multiplyScalar(0.84);
    const patchMat = makeToonMat('#f8fafc');

    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.352, -0.012);
    capGroup.rotation.x = -0.13;

    // 1. Snug cap dome slightly larger than hair crown
    const dome = this.addOutlinedMesh(
      capGroup,
      new THREE.SphereGeometry(0.352, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.45),
      capMat,
      true
    );
    dome.scale.set(1.07, 0.96, 1.03);

    // 2. Curved baseball cap front visor / brim
    const brimGeo = new THREE.CylinderGeometry(0.24, 0.27, 0.022, 20, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
    const brim = this.addOutlinedMesh(capGroup, brimGeo, brimMat, true);
    brim.scale.set(1.06, 1.0, 1.28);
    brim.position.set(0, 0.068, 0.205);
    brim.rotation.x = 0.14;

    // 3. Cute top squatchee button
    const topBtn = this.addOutlinedMesh(
      capGroup,
      new THREE.SphereGeometry(0.028, 10, 8),
      brimMat,
      true
    );
    topBtn.scale.set(1.0, 0.65, 1.0);
    topBtn.position.set(0, 0.338, 0);

    // 4. Small embroidered white front emblem patch
    const emblem = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.056, 0.018), patchMat);
    emblem.position.set(0, 0.185, 0.326);
    emblem.rotation.x = -0.34;
    capGroup.add(emblem);

    this.hairRootGroup.add(capGroup);
  }

  private buildBuzzUndercut(
    streakMat: THREE.MeshToonMaterial,
    tipMat: THREE.MeshToonMaterial
  ): void {
    // Sporty clean buzz / crew-cut fade (distinct male short haircut!)
    const fadeMat = makeToonMat(
      new THREE.Color(this.config.baseHairColor).lerp(new THREE.Color(this.config.skinColor), 0.32).getStyle()
    );
    const fadeShell = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.SphereGeometry(0.322, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.44),
      fadeMat,
      true
    );
    fadeShell.scale.set(1.06, 0.99, 0.99);
    fadeShell.position.set(0, 0.33, -0.01);
    fadeShell.rotation.x = -0.22;

    // Crisp textured crew-cut top pad
    const topPad = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.CylinderGeometry(0.24, 0.27, 0.095, 20),
      this.baseHairMat,
      true
    );
    topPad.scale.set(1.02, 1.0, 1.08);
    topPad.position.set(0, 0.615, -0.005);

    // Clean flush front crew-cut edge accent (no protruding capsule quiff!)
    const frontAccent = new THREE.Mesh(
      new THREE.CylinderGeometry(0.244, 0.274, 0.092, 14, 1, true, -0.55, 1.1),
      tipMat !== this.baseHairMat ? tipMat : streakMat
    );
    frontAccent.scale.set(1.02, 1.0, 1.08);
    frontAccent.position.set(0, 0.616, -0.002);
    this.hairRootGroup.add(frontAccent);
  }

  private addAiryStraightBangs(streakMat: THREE.MeshToonMaterial): void {
    const fringe = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.CylinderGeometry(0.34, 0.344, 0.12, 24, 1, false, -0.58, 1.16),
      this.baseHairMat,
      true
    );
    fringe.scale.set(1.06, 1, 0.99);
    fringe.position.set(0, 0.498, -0.005);

    // Subtle flush highlight ribbon hugging the curved fringe (no protruding capsule)
    const bangStreak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.347, 0.351, 0.115, 10, 1, true, 0.18, 0.18),
      streakMat
    );
    bangStreak.scale.set(1.06, 1, 0.99);
    bangStreak.position.set(0, 0.496, -0.005);
    this.hairRootGroup.add(bangStreak);
  }

  /**
   * Smooth forehead-hugging parted curtain bangs (八字中分瀏海) curving naturally
   * around the skull dome with flush highlight ribbons (no chunky protruding capsules!).
   */
  private addCutePartedBangs(streakMat: THREE.MeshToonMaterial): void {
    for (const side of [-1, 1]) {
      // Sweeping curved curtain bang panel draping smoothly from center part toward each temple
      const thetaStart = side === 1 ? 0.08 : -0.68;
      const curtainGeo = new THREE.CylinderGeometry(0.336, 0.348, 0.135, 16, 1, false, thetaStart, 0.6);
      const curtain = this.addOutlinedMesh(this.hairRootGroup, curtainGeo, this.baseHairMat, false);
      curtain.scale.set(1.06, 1.0, 1.0);
      curtain.position.set(0, 0.496, -0.008);
      curtain.rotation.z = side * 0.14;
      curtain.rotation.x = -0.06;

      // Soft lower tapering temple wisp framing the side of the forehead cleanly
      const wispStart = side === 1 ? 0.46 : -0.74;
      const wispGeo = new THREE.CylinderGeometry(0.344, 0.352, 0.12, 10, 1, false, wispStart, 0.28);
      const wisp = this.addOutlinedMesh(this.hairRootGroup, wispGeo, this.baseHairMat, false);
      wisp.scale.set(1.06, 1.0, 1.0);
      wisp.position.set(0, 0.445, -0.008);
      wisp.rotation.z = side * 0.08;

      // Sleek flush highlight accent hugging the curtain bang curve
      const hiStart = side === 1 ? 0.16 : -0.34;
      const hiRibbon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.343, 0.354, 0.13, 10, 1, true, hiStart, 0.18),
        streakMat
      );
      hiRibbon.scale.set(1.06, 1.0, 1.0);
      hiRibbon.position.set(0, 0.494, -0.007);
      hiRibbon.rotation.z = side * 0.14;
      hiRibbon.rotation.x = -0.06;
      this.hairRootGroup.add(hiRibbon);
    }
  }

  private buildHairnetModule(): void {
    const netMat = makeToonMat('#d6effc');
    const rimMat = makeToonMat('#7cc4fa');

    const puff = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.SphereGeometry(0.36, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52),
      netMat,
      true
    );
    puff.scale.set(1.06, 0.96, 1.06);
    puff.position.set(0, 0.365, -0.015);
    puff.rotation.x = -0.2;

    const rim = this.addOutlinedMesh(
      this.hairRootGroup,
      new THREE.TorusGeometry(0.335, 0.024, 8, 28),
      rimMat,
      true
    );
    rim.rotation.x = Math.PI / 2 - 0.22;
    rim.position.set(0, 0.445, -0.008);
  }

  // ---------------------------------------------------------------------------
  // Arm Pose Override & Anti-Clipping Prop Alignment
  // ---------------------------------------------------------------------------

  private alignHandProp(prop: THREE.Object3D, poseType: HandPoseType, side: 'right' | 'left'): void {
    const mirror = side === 'right' ? 1 : -1;
    prop.position.set(0, 0, 0);
    prop.rotation.set(0, 0, 0);

    switch (poseType) {
      case 'hold_tool':
        prop.position.set(0, 0.01, 0.05);
        prop.rotation.set(0.95, 0, mirror * 0.16);
        break;
      case 'hold_board':
        prop.position.set(mirror * 0.025, 0.015, 0.068);
        prop.rotation.set(-0.25, -mirror * 0.35, mirror * 0.12);
        break;
      case 'hold_bottle':
        prop.position.set(0, 0.015, 0.062);
        prop.rotation.set(1.2, 0, 0);
        break;
      case 'hold_box':
        prop.position.set(0, 0.02, 0.075);
        prop.rotation.set(1.05, 0, 0);
        break;
      default:
        break;
    }
  }

  private updateArmPose(
    side: 'right' | 'left',
    oppositeLegSin: number,
    moveFactor: number,
    runFactor: number,
    blend: number
  ): void {
    const isRight = side === 'right';
    const shoulder = isRight ? this.rightShoulderPivot : this.leftShoulderPivot;
    const pose = isRight ? this.rightHandPose : this.leftHandPose;
    const sideSign = isRight ? -1 : 1;

    let targetSX = 0;
    let targetSY = 0;
    let targetSZ = sideSign * 0.24;

    if (this.isCarryingHeavy) {
      targetSX = -1.15 + Math.sin(this.idleTime * 2.4) * 0.02;
      targetSY = -sideSign * 0.32;
      targetSZ = sideSign * 0.08;
    } else if (pose === 'hold_tool') {
      targetSX = -1.05 + Math.sin(this.idleTime * 2.1) * 0.03;
      targetSY = -sideSign * 0.14;
      targetSZ = sideSign * 0.22;
    } else if (pose === 'hold_board') {
      targetSX = -0.95 + Math.sin(this.idleTime * 2.0) * 0.025;
      targetSY = -sideSign * 0.26;
      targetSZ = sideSign * 0.20;
    } else if (pose === 'hold_bottle' || pose === 'hold_box') {
      targetSX = -0.92 + Math.sin(this.idleTime * 2.2) * 0.025;
      targetSY = -sideSign * 0.14;
      targetSZ = sideSign * 0.24;
    } else {
      const swingAmp = lerp(0.55, 0.98, runFactor) * moveFactor;
      const idleSway = Math.sin(this.idleTime * 1.8 + (isRight ? 0 : Math.PI)) * 0.04;
      targetSX = -oppositeLegSin * swingAmp + idleSway;
      targetSZ = sideSign * (0.24 + runFactor * 0.14 * moveFactor);
    }

    shoulder.rotation.x = lerp(shoulder.rotation.x, targetSX, blend);
    shoulder.rotation.y = lerp(shoulder.rotation.y, targetSY, blend);
    shoulder.rotation.z = lerp(shoulder.rotation.z, targetSZ, blend);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
    }
  }
}
