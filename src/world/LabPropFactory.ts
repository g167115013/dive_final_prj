import * as THREE from 'three';
import type { PropId } from '../data/characterRoster';

export type HandPoseType = 'none' | 'hold_tool' | 'hold_board' | 'hold_bottle' | 'hold_box';
export type PropCarryMode = 'single' | 'two_hand';

export interface PropCreateOptions {
  liquidColor?: string;
  agarColor?: string;
  tipColor?: 'blue' | 'yellow';
}

export interface PropDescriptor {
  id: Exclude<PropId, 'none'>;
  name: string;
  carryMode: PropCarryMode;
  handPose: HandPoseType;
  /** Per SPEC.md §4.2: carrying open/liquid lab vessels can restrict sprinting */
  restrictRun: boolean;
}

export const PROP_DESCRIPTORS: Record<Exclude<PropId, 'none'>, PropDescriptor> = {
  pipette_blue: {
    id: 'pipette_blue',
    name: '微量吸管（1000µL 藍 Tip）',
    carryMode: 'single',
    handPose: 'hold_tool',
    restrictRun: false,
  },
  pipette_yellow: {
    id: 'pipette_yellow',
    name: '微量吸管（200µL 黃 Tip）',
    carryMode: 'single',
    handPose: 'hold_tool',
    restrictRun: false,
  },
  clipboard: {
    id: 'clipboard',
    name: '硬殼實驗紀錄板',
    carryMode: 'single',
    handPose: 'hold_board',
    restrictRun: false,
  },
  tablet: {
    id: 'tablet',
    name: '實驗數據平板電腦',
    carryMode: 'single',
    handPose: 'hold_board',
    restrictRun: false,
  },
  inoculation_loop: {
    id: 'inoculation_loop',
    name: '微生物接種環',
    carryMode: 'single',
    handPose: 'hold_tool',
    restrictRun: false,
  },
  serum_bottle: {
    id: 'serum_bottle',
    name: '血清瓶（培養基瓶）',
    carryMode: 'single',
    handPose: 'hold_bottle',
    restrictRun: true,
  },
  sop_manual: {
    id: 'sop_manual',
    name: '實驗室 SOP 手冊',
    carryMode: 'single',
    handPose: 'hold_board',
    restrictRun: false,
  },
  reagent_box: {
    id: 'reagent_box',
    name: '試劑盒',
    carryMode: 'single',
    handPose: 'hold_box',
    restrictRun: false,
  },
  petri_dish: {
    id: 'petri_dish',
    name: '培養皿',
    carryMode: 'two_hand',
    handPose: 'none',
    restrictRun: true,
  },
  erlenmeyer_flask: {
    id: 'erlenmeyer_flask',
    name: '三角燒瓶',
    carryMode: 'two_hand',
    handPose: 'none',
    restrictRun: true,
  },
  test_tube_rack: {
    id: 'test_tube_rack',
    name: '試管架',
    carryMode: 'two_hand',
    handPose: 'none',
    restrictRun: true,
  },
  centrifuge_box: {
    id: 'centrifuge_box',
    name: '離心管盒',
    carryMode: 'two_hand',
    handPose: 'none',
    restrictRun: false,
  },
};

// Shared Nintendo-style 4-band soft toon gradient map
let cachedToonGradient: THREE.DataTexture | null = null;
function getToonGradient(): THREE.DataTexture {
  if (cachedToonGradient) return cachedToonGradient;
  const data = new Uint8Array([155, 200, 238, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonGradient = tex;
  return tex;
}

const OUTLINE_MAT = new THREE.MeshBasicMaterial({
  color: '#253042',
  side: THREE.BackSide,
});

function toyMat(color: string | number, map?: THREE.Texture): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color,
    map: map ?? null,
    gradientMap: getToonGradient(),
  });
}

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    draw(ctx, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createGlassMaterial(opacity = 0.34, tint = '#e8f7ff'): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    roughness: 0.08,
    metalness: 0.02,
    transparent: true,
    opacity,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    depthWrite: false,
  });
}

/**
 * Adds crisp Nintendo/GaiaCraft inverted-hull dark outlines to opaque prop parts
 * and sets consistent cast/receive shadow flags.
 */
function stylizeProp(root: THREE.Object3D, outlineScale = 1.08): void {
  const meshesToOutline: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      obj.castShadow = !mat.transparent;
      obj.receiveShadow = true;
      if (!mat.transparent && !obj.userData.noOutline) {
        meshesToOutline.push(obj);
      }
    }
  });

  for (const mesh of meshesToOutline) {
    const outline = new THREE.Mesh(mesh.geometry, OUTLINE_MAT);
    outline.scale.setScalar(outlineScale);
    outline.userData.isOutline = true;
    mesh.add(outline);
  }
}

/**
 * Procedural 3D microbiology laboratory prop & equipment generator.
 * Styled with chunky Nintendo toy proportions + crisp cel shading & outlines.
 * Locked Core Module once Phase 0 passes visual sign-off (AGENTS.md §2).
 */
export class LabPropFactory {
  private static textureCache = new Map<string, THREE.CanvasTexture>();

  private static getCachedTexture(
    key: string,
    w: number,
    h: number,
    draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
  ): THREE.CanvasTexture {
    const existing = this.textureCache.get(key);
    if (existing) return existing;
    const tex = makeCanvasTexture(w, h, draw);
    this.textureCache.set(key, tex);
    return tex;
  }

  static getDescriptor(propId: Exclude<PropId, 'none'>): PropDescriptor {
    return PROP_DESCRIPTORS[propId];
  }

  static createProp(propId: Exclude<PropId, 'none'>, options: PropCreateOptions = {}): THREE.Group {
    let group: THREE.Group;
    switch (propId) {
      case 'pipette_blue':
        group = this.createPipette('blue');
        break;
      case 'pipette_yellow':
        group = this.createPipette('yellow');
        break;
      case 'clipboard':
        group = this.createClipboard();
        break;
      case 'tablet':
        group = this.createTablet();
        break;
      case 'inoculation_loop':
        group = this.createInoculationLoop();
        break;
      case 'serum_bottle':
        group = this.createSerumBottle(options.liquidColor ?? '#e06377');
        break;
      case 'sop_manual':
        group = this.createSopManual();
        break;
      case 'reagent_box':
        group = this.createReagentBox();
        break;
      case 'petri_dish':
        group = this.createPetriDish(options.agarColor ?? '#f6dc88');
        break;
      case 'erlenmeyer_flask':
        group = this.createErlenmeyerFlask(options.liquidColor ?? '#f0a830');
        break;
      case 'test_tube_rack':
        group = this.createTestTubeRack();
        break;
      case 'centrifuge_box':
        group = this.createCentrifugeBox();
        break;
    }
    group.name = `PROP_${propId}`;
    group.userData.propId = propId;
    group.userData.descriptor = PROP_DESCRIPTORS[propId];
    stylizeProp(group, 1.08);
    return group;
  }

  /**
   * Chunky Nintendo-style micropipette with blue (1000µL) or yellow (200µL) disposable tip.
   */
  static createPipette(tipColor: 'blue' | 'yellow' = 'blue'): THREE.Group {
    const group = new THREE.Group();
    const isBlue = tipColor === 'blue';
    const accentHex = isBlue ? '#1c8ce6' : '#e6a519';
    const tipHex = isBlue ? '#3aa8ff' : '#ffd24c';

    const bodyMat = toyMat('#f4f8fc');
    const gripMat = toyMat('#3a485c');
    const accentMat = toyMat(accentHex);
    const tipMat = new THREE.MeshPhysicalMaterial({
      color: tipHex,
      roughness: 0.16,
      transparent: true,
      opacity: 0.85,
      clearcoat: 0.8,
    });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.15, 14), bodyMat);
    handle.position.y = 0.015;
    group.add(handle);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.022, 0.075, 14), gripMat);
    sleeve.position.y = -0.005;
    group.add(sleeve);

    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.048), accentMat);
    hook.position.set(0, 0.082, -0.028);
    hook.rotation.x = 0.25;
    group.add(hook);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.036, 10), bodyMat);
    stem.position.y = 0.105;
    group.add(stem);

    const plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.017, 0.018, 14), accentMat);
    plunger.position.y = 0.13;
    group.add(plunger);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.014, 0.032, 12), accentMat);
    collar.position.y = -0.075;
    group.add(collar);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.095, 12), bodyMat);
    shaft.position.y = -0.138;
    group.add(shaft);

    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.0025, 0.085, 12), tipMat);
    tip.position.y = -0.22;
    group.add(tip);

    return group;
  }

  /**
   * Chunky toy-style hard-cover clipboard with crisp checklist sheet & silver clip.
   */
  static createClipboard(): THREE.Group {
    const group = new THREE.Group();
    const boardMat = toyMat('#4b5d78');
    const metalMat = toyMat('#dce4ee');

    const paperTex = this.getCachedTexture('clipboard_paper_v2', 256, 320, (ctx, w, h) => {
      ctx.fillStyle = '#fffdf8';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1d8ce0';
      ctx.fillRect(16, 20, w - 32, 32);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('LAB CHECKLIST', 28, 42);
      for (let i = 0; i < 6; i++) {
        const y = 80 + i * 36;
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3;
        ctx.strokeRect(22, y - 12, 18, 18);
        if (i < 4) {
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(25, y - 3);
          ctx.lineTo(30, y + 4);
          ctx.lineTo(39, y - 10);
          ctx.stroke();
        }
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(52, y - 5, w - 76 - (i % 2) * 32, 8);
      }
    });

    const board = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.022), boardMat);
    board.position.set(-0.04, 0.09, 0.012);
    group.add(board);

    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.30, 0.008), toyMat('#ffffff', paperTex));
    paper.position.set(-0.04, 0.08, 0.025);
    paper.userData.noOutline = true;
    group.add(paper);

    const clipBase = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.036, 0.024), metalMat);
    clipBase.position.set(-0.04, 0.245, 0.03);
    group.add(clipBase);

    return group;
  }

  /**
   * Sleek toy laboratory tablet with glowing microbial growth curve screen.
   */
  static createTablet(): THREE.Group {
    const group = new THREE.Group();
    const frameMat = toyMat('#293548');
    const screenTex = this.getCachedTexture('tablet_screen_v2', 320, 240, (ctx, w, h) => {
      ctx.fillStyle = '#0d1b2e';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#19355a';
      ctx.fillRect(0, 0, w, 38);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('OD600 MONITOR', 16, 25);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i <= 30; i++) {
        const t = i / 30;
        const x = 26 + t * (w - 52);
        const yVal = 1 / (1 + Math.exp(-9 * (t - 0.48)));
        const y = h - 38 - yVal * (h - 102);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });

    const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.23, 0.02), frameMat);
    body.position.set(-0.05, 0.07, 0.012);
    group.add(body);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.265, 0.195), screenMat);
    screen.position.set(-0.05, 0.07, 0.024);
    screen.userData.noOutline = true;
    group.add(screen);

    return group;
  }

  /**
   * Inoculation loop (metallic handle + bright cyan grip + fine loop).
   */
  static createInoculationLoop(): THREE.Group {
    const group = new THREE.Group();
    const metalMat = toyMat('#cbd5e1');
    const gripMat = toyMat('#1cb0f6');

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.18, 12), metalMat);
    handle.position.y = 0.015;
    group.add(handle);

    const gripBand = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.068, 12), gripMat);
    gripBand.position.y = 0.0;
    group.add(gripBand);

    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.12, 8), metalMat);
    wire.position.y = -0.135;
    group.add(wire);

    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.003, 8, 16), metalMat);
    loop.position.y = -0.205;
    group.add(loop);

    return group;
  }

  /**
   * Cute chunky borosilicate serum / culture media bottle with bright blue cap.
   */
  static createSerumBottle(liquidColor = '#e06377'): THREE.Group {
    const group = new THREE.Group();
    const glassMat = createGlassMaterial(0.34, '#e8f7ff');
    const capMat = toyMat('#1d8ce0');
    const liquidMat = toyMat(liquidColor);

    const labelTex = this.getCachedTexture('serum_label_v2', 256, 128, (ctx, w, h) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1d8ce0';
      ctx.fillRect(0, 0, w, 30);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 18px sans-serif';
      ctx.fillText('DMEM 500mL', 16, 22);
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 15px monospace';
      ctx.fillText('STERILE pH7.4', 16, 62);
    });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.064, 0.155, 16), glassMat);
    body.position.y = 0.015;
    group.add(body);

    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.056, 0.098, 16), liquidMat);
    liquid.position.y = -0.008;
    group.add(liquid);

    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.063, 0.064, 0.066, 16, 1, true, -Math.PI * 0.45, Math.PI * 0.9),
      toyMat('#ffffff', labelTex)
    );
    label.position.y = 0.018;
    label.userData.noOutline = true;
    group.add(label);

    const shoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.062, 0.036, 16), glassMat);
    shoulder.position.y = 0.11;
    group.add(shoulder);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 16), capMat);
    cap.position.y = 0.145;
    group.add(cap);

    return group;
  }

  /**
   * Bright Nintendo-styled Laboratory Biosafety SOP Manual booklet.
   */
  static createSopManual(): THREE.Group {
    const group = new THREE.Group();
    const coverTex = this.getCachedTexture('sop_cover_v2', 256, 320, (ctx, w, h) => {
      ctx.fillStyle = '#0d9488';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(0, 38, w, 24);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px sans-serif';
      ctx.fillText('LAB SOP', 28, 122);
      ctx.font = 'bold 18px sans-serif';
      ctx.fillStyle = '#ccfbf1';
      ctx.fillText('BIOSAFETY GUIDE', 28, 158);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(w / 2, 232, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w / 2 - 5, 212, 10, 24);
      ctx.beginPath();
      ctx.arc(w / 2, 248, 6, 0, Math.PI * 2);
      ctx.fill();
    });

    const coverMat = toyMat('#ffffff', coverTex);
    const spineMat = toyMat('#0f766e');
    const pagesMat = toyMat('#fffbeb');

    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.30, 0.034),
      [pagesMat, spineMat, pagesMat, pagesMat, coverMat, spineMat]
    );
    book.position.set(-0.03, 0.075, 0.015);
    group.add(book);

    return group;
  }

  /**
   * Compact laboratory reagent kit box.
   */
  static createReagentBox(): THREE.Group {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.15), toyMat('#f1f5f9'));
    base.position.set(0, 0.05, 0.025);
    group.add(base);

    const lid = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.038, 0.16), toyMat('#1d8ce0'));
    lid.position.set(0, 0.125, 0.025);
    group.add(lid);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.008), toyMat('#22c55e'));
    stripe.position.set(0, 0.045, 0.102);
    stripe.userData.noOutline = true;
    group.add(stripe);

    return group;
  }

  /**
   * Hero Petri Dish with glossy agar & colorful cute microbial colonies (two-hand carry).
   */
  static createPetriDish(agarColor = '#f6dc88'): THREE.Group {
    const group = new THREE.Group();
    const radius = 0.155;

    const dishGlassMat = createGlassMaterial(0.32, '#eaf7ff');
    const rimMat = toyMat('#7dd3fc');
    const agarMat = toyMat(agarColor);

    // Subtle crisp toy tray ring under the dish so it pops cleanly
    const bottomPlate = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.01, 28), dishGlassMat);
    bottomPlate.position.y = 0.005;
    group.add(bottomPlate);

    const bottomRim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.007, 8, 28), rimMat);
    bottomRim.rotation.x = Math.PI / 2;
    bottomRim.position.y = 0.01;
    group.add(bottomRim);

    const agar = new THREE.Mesh(new THREE.CylinderGeometry(radius - 0.008, radius - 0.008, 0.02, 28), agarMat);
    agar.position.y = 0.018;
    group.add(agar);

    // Cute vivid raised microbial colonies
    const colonySpecs: Array<[number, number, number, string]> = [
      [-0.056, 0.026, 0.018, '#fff7cc'],
      [-0.022, 0.052, 0.014, '#facc15'],
      [0.022, 0.058, 0.017, '#fb7185'],
      [0.064, 0.026, 0.013, '#fff7cc'],
      [0.046, -0.034, 0.019, '#38bdf8'],
      [0.004, -0.052, 0.015, '#fb7185'],
      [-0.052, -0.036, 0.017, '#facc15'],
      [-0.006, 0.006, 0.021, '#fef08a'],
      [0.072, -0.006, 0.012, '#34d399'],
      [-0.075, -0.004, 0.014, '#fb7185'],
    ];

    for (const [cx, cz, cr, hex] of colonySpecs) {
      const col = new THREE.Mesh(new THREE.SphereGeometry(cr, 10, 8), toyMat(hex));
      col.scale.set(1, 0.45, 1);
      col.position.set(cx, 0.031, cz);
      col.userData.noOutline = true;
      group.add(col);
    }

    const lidTop = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.007, radius + 0.007, 0.008, 28), dishGlassMat);
    lidTop.position.y = 0.05;
    group.add(lidTop);

    const lidRim = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.007, 0.006, 8, 28), rimMat);
    lidRim.rotation.x = Math.PI / 2;
    lidRim.position.y = 0.05;
    group.add(lidRim);

    return group;
  }

  /**
   * Chunky Nintendo-style Erlenmeyer flask with colorful broth & fluffy stopper (two-hand carry).
   */
  static createErlenmeyerFlask(liquidColor = '#f0a830'): THREE.Group {
    const group = new THREE.Group();
    const glassMat = createGlassMaterial(0.32, '#ebf8ff');
    const liquidMat = toyMat(liquidColor);
    const stopperMat = toyMat('#fffaf0');

    const glassPoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.125, 0.0),
      new THREE.Vector2(0.132, 0.018),
      new THREE.Vector2(0.048, 0.22),
      new THREE.Vector2(0.048, 0.30),
      new THREE.Vector2(0.058, 0.312),
      new THREE.Vector2(0.044, 0.312),
    ];
    group.add(new THREE.Mesh(new THREE.LatheGeometry(glassPoints, 24), glassMat));

    const liquidPoints = [
      new THREE.Vector2(0.0, 0.01),
      new THREE.Vector2(0.116, 0.01),
      new THREE.Vector2(0.12, 0.024),
      new THREE.Vector2(0.078, 0.13),
      new THREE.Vector2(0.0, 0.13),
    ];
    group.add(new THREE.Mesh(new THREE.LatheGeometry(liquidPoints, 24), liquidMat));

    const lipRing = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.007, 8, 20), toyMat('#bae6fd'));
    lipRing.rotation.x = Math.PI / 2;
    lipRing.position.y = 0.308;
    group.add(lipRing);

    const stopper = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.068, 16), stopperMat);
    stopper.position.y = 0.325;
    group.add(stopper);

    return group;
  }

  /**
   * Chunky 6-slot test tube rack with vibrant broths (two-hand carry).
   */
  static createTestTubeRack(): THREE.Group {
    const group = new THREE.Group();
    const rackMat = toyMat('#2589d8');
    const glassMat = createGlassMaterial(0.34, '#eef8ff');

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.018, 0.11), rackMat);
    base.position.y = 0.009;
    group.add(base);

    const topPlate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 0.11), rackMat);
    topPlate.position.y = 0.12;
    group.add(topPlate);

    const postGeo = new THREE.BoxGeometry(0.018, 0.12, 0.106);
    const leftPost = new THREE.Mesh(postGeo, rackMat);
    leftPost.position.set(-0.151, 0.064, 0);
    const rightPost = new THREE.Mesh(postGeo, rackMat);
    rightPost.position.set(0.151, 0.064, 0);
    group.add(leftPost, rightPost);

    const colors = ['#f59e0b', '#22c55e', '#ef4444', '#38bdf8', '#a855f7', '#eab308'];
    for (let i = 0; i < 6; i++) {
      const x = -0.108 + i * 0.0432;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.19, 12), glassMat);
      tube.position.set(x, 0.115, 0);
      group.add(tube);

      const fillHeight = 0.075 + (i % 3) * 0.022;
      const liquid = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.012, fillHeight, 12),
        toyMat(colors[i])
      );
      liquid.position.set(x, 0.024 + fillHeight / 2, 0);
      liquid.userData.noOutline = true;
      group.add(liquid);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.016, 0.024, 12), toyMat(colors[i]));
      cap.position.set(x, 0.215, 0);
      group.add(cap);
    }

    return group;
  }

  /**
   * Chunky Cryo / microcentrifuge tube box with colorful Eppendorf caps (two-hand carry).
   */
  static createCentrifugeBox(): THREE.Group {
    const group = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.076, 0.22), toyMat('#dbeafe'));
    base.position.y = 0.038;
    group.add(base);

    const capPalette = ['#f472b6', '#38bdf8', '#facc15', '#34d399'];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.016, 0.016, 0.022, 10),
          toyMat(capPalette[(r + c) % capPalette.length])
        );
        cap.position.set(-0.075 + c * 0.05, 0.082, -0.055 + r * 0.055);
        cap.userData.noOutline = true;
        group.add(cap);
      }
    }

    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(0.268, 0.032, 0.228),
      createGlassMaterial(0.4, '#bfdbfe')
    );
    lid.position.y = 0.094;
    group.add(lid);

    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.036, 0.018), toyMat('#1d8ce0'));
    clasp.position.set(0, 0.076, 0.118);
    group.add(clasp);

    return group;
  }
}
