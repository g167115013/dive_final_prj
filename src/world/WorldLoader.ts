import * as THREE from 'three';
import {
  acceleratedRaycast,
  computeBoundsTree,
  disposeBoundsTree,
  MeshBVH,
  StaticGeometryGenerator,
} from 'three-mesh-bvh';
import {
  FREEZER_UNITS,
  MAIN_LAB_BENCHES,
  ROOM_SCENES,
  WORLD_CONSTANTS,
  type BenchConfig,
  type DoorPortalConfig,
  type FreezerUnitConfig,
  type RoomSceneConfig,
  type ZoneId,
} from '../data/worldConfig';
import { LabPropFactory } from './LabPropFactory';

// Patch Three.js prototypes once for BVH accelerated raycasting
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

interface DoorVisualRuntime {
  config: DoorPortalConfig;
  leftLeaf?: THREE.Object3D;
  rightLeaf?: THREE.Object3D;
  matRing: THREE.Mesh;
  openProgress: number;
  slideDistance: number;
}

export interface LoadedRoom {
  config: RoomSceneConfig;
  root: THREE.Group;
  /** Includes invisible cutaway edge boundaries so player stays inside the diorama */
  playerBvh: MeshBVH;
  /** Only solid opaque walls/furniture so the South cutaway edge NEVER blocks the camera */
  cameraColliderMesh: THREE.Mesh;
  doors: DoorPortalConfig[];
  update: (dt: number, elapsed: number, actorPositions: THREE.Vector3[]) => void;
  dispose: () => void;
}

function makeTileTexture(
  baseHex: string,
  lineHex: string,
  repeatX: number,
  repeatY: number,
  pattern: 'grid' | 'brick' | 'wood' = 'grid'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = lineHex;

    if (pattern === 'grid') {
      ctx.lineWidth = 4;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
    } else if (pattern === 'brick') {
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
    } else {
      ctx.lineWidth = 3;
      for (let y = 0; y < 256; y += 32) {
        ctx.fillStyle = y % 64 === 0 ? baseHex : '#d7be96';
        ctx.fillRect(0, y, 256, 32);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  isBiohazard = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#142033';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 512, 16);
    if (isBiohazard) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 110, 512, 18);
      ctx.fillStyle = '#111827';
      for (let x = -20; x < 530; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, 110);
        ctx.lineTo(x + 18, 110);
        ctx.lineTo(x + 6, 128);
        ctx.lineTo(x - 12, 128);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 66);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 20px "Microsoft JhengHei", sans-serif';
    ctx.fillText(subtitle, 256, 98);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFloorPortalMatTexture(
  label: string,
  arrow: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, 492, 172);

    ctx.fillStyle = accentHex;
    ctx.font = 'bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(arrow, 256, 66);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px "Microsoft JhengHei", sans-serif';
    ctx.fillText(label, 256, 136);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeFloatingBadgeTexture(
  label: string,
  sublabel: string,
  accentHex: string,
  isBiohazard = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rounded pill card with glowing border
    const r = 28;
    ctx.beginPath();
    ctx.moveTo(r + 8, 10);
    ctx.lineTo(504 - r, 10);
    ctx.quadraticCurveTo(504, 10, 504, 10 + r);
    ctx.lineTo(504, 150 - r);
    ctx.quadraticCurveTo(504, 150, 504 - r, 150);
    ctx.lineTo(r + 8, 150);
    ctx.quadraticCurveTo(8, 150, 8, 150 - r);
    ctx.lineTo(8, 10 + r);
    ctx.quadraticCurveTo(8, 10, r + 8, 10);
    ctx.closePath();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = accentHex;
    ctx.stroke();

    // Accent header dot / biohazard icon
    const prefix = isBiohazard ? '☣ ' : '➜ ';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 46px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${prefix}${label}`, 256, 82);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = 'bold 24px "Microsoft JhengHei", sans-serif';
    ctx.fillText(sublabel, 256, 124);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeMonitorScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0f1b2e';
    ctx.fillRect(0, 0, 256, 160);
    ctx.fillStyle = '#1d3557';
    ctx.fillRect(0, 0, 256, 26);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('LAB RESEARCH PORTAL', 12, 18);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 38, 110, 98);
    ctx.fillRect(136, 38, 106, 44);
    ctx.fillRect(136, 92, 106, 44);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(22, 120);
    ctx.lineTo(52, 95);
    ctx.lineTo(80, 104);
    ctx.lineTo(114, 54);
    ctx.stroke();
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(148, 54, 72, 10);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(148, 108, 60, 10);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Per-Room Standalone Diorama Builder (Nintendo Animal Crossing / Link's Awakening style):
 * - Builds only the requested room (`corridor`, `main_lab`, `prof_office`, `p2_lab`, `freezer_room`).
 * - South (camera-facing) wall is open cutaway so walls NEVER block the camera view!
 * - Builds separate `playerBvh` (solid geometry + invisible South boundary) and
 *   `cameraColliderMesh` (solid walls only) using three-mesh-bvh.
 */
export class WorldLoader {
  public static buildRoomScene(roomId: ZoneId): LoadedRoom {
    const cfg = ROOM_SCENES[roomId];
    const root = new THREE.Group();
    root.name = `ROOM_${roomId}`;

    // Solid colliders (walls, floor, furniture) -> used by BOTH player & camera
    const solidColGroup = new THREE.Group();
    solidColGroup.name = 'COL_SOLID_GROUP';
    root.add(solidColGroup);

    // Invisible cutaway edge barriers -> used ONLY by playerBvh (never blocks camera!)
    const boundaryColGroup = new THREE.Group();
    boundaryColGroup.name = 'COL_BOUNDARY_GROUP';
    root.add(boundaryColGroup);

    const decoGroup = new THREE.Group();
    decoGroup.name = 'DECO_STATIC_GROUP';
    root.add(decoGroup);

    const doorVisuals: DoorVisualRuntime[] = [];

    const halfW = cfg.width / 2;
    const halfD = cfg.depth / 2;
    const H = cfg.wallHeight;
    const T = WORLD_CONSTANTS.wallThickness;

    const wallMat = new THREE.MeshStandardMaterial({ color: '#f4f7fb', roughness: 0.85 });
    const wallLowerMat = new THREE.MeshStandardMaterial({ color: '#dbe6f0', roughness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.55 });
    const slabRimMat = new THREE.MeshStandardMaterial({ color: '#243247', roughness: 0.65 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#d8f1ff',
      roughness: 0.08,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });

    const addSolidBox = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: THREE.Material,
      castShadow = true
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.name = name.startsWith('COL_') ? name : `COL_${name}`;
      mesh.position.set(x, y, z);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      solidColGroup.add(mesh);
      return mesh;
    };

    // -------------------------------------------------------------------------
    // 1. Diorama Floor Slab + Crisp Miniature Plinth Rim
    // -------------------------------------------------------------------------
    const floorTex = makeTileTexture(
      cfg.floorColor,
      cfg.floorLineColor,
      Math.max(2, Math.round(cfg.width / 1.4)),
      Math.max(2, Math.round(cfg.depth / 1.4)),
      cfg.floorPattern
    );
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: cfg.floorPattern === 'wood' ? 0.72 : 0.85,
      metalness: 0.02,
    });

    addSolidBox(`COL_Floor_${roomId}`, cfg.width, 0.24, cfg.depth, 0, -0.12, 0, floorMat, false);

    // Miniature toy-box plinth rim framing the bottom of the diorama
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width + 0.44, 0.26, cfg.depth + 0.44),
      slabRimMat
    );
    plinth.position.set(0, -0.26, 0);
    decoGroup.add(plinth);

    // Subtle low curb on cutaway South edge (looks neat & never blocks camera!)
    const southCurb = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width + 0.28, 0.14, 0.14),
      trimMat
    );
    southCurb.position.set(0, 0.07, halfD + 0.07);
    decoGroup.add(southCurb);

    // Invisible South boundary collider (keeps player strictly inside the diorama, ignored by camera!)
    const southBound = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width + 0.5, H, 0.3),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    southBound.name = 'COL_Bound_South';
    southBound.position.set(0, H / 2, halfD + 0.18);
    boundaryColGroup.add(southBound);

    // -------------------------------------------------------------------------
    // 2. Build North, West, East Full Walls with Doorway Cutouts & Windows
    // -------------------------------------------------------------------------
    const buildWallWithDoors = (side: 'north' | 'west' | 'east'): void => {
      const isHorizontal = side === 'north';
      const span = isHorizontal ? cfg.width : cfg.depth;
      const wallDoors = cfg.doors
        .filter((d) => d.side === side)
        .sort((a, b) => (isHorizontal ? a.x - b.x : a.z - b.z));

      const fixedCoord = side === 'north' ? -halfD : side === 'west' ? -halfW : halfW;

      let cursor = -span / 2;

      const emitWallChunk = (start: number, end: number, idx: number): void => {
        const len = end - start;
        if (len < 0.08) return;
        const center = (start + end) / 2;
        const w = isHorizontal ? len : T;
        const d = isHorizontal ? T : len;
        const x = isHorizontal ? center : fixedCoord;
        const z = isHorizontal ? fixedCoord : center;

        // Add nice sunlit window on wide plain North walls (e.g. Professor's Office & P2 Lab!)
        const shouldPutWindow =
          side === 'north' &&
          len >= 4.0 &&
          (roomId === 'prof_office' || roomId === 'p2_lab' || roomId === 'corridor');

        if (shouldPutWindow) {
          const winW = Math.min(len - 1.2, 4.4);
          const winStart = center - winW / 2;
          const winEnd = center + winW / 2;
          // Left solid pier
          if (winStart - start > 0.08) {
            const lw = winStart - start;
            addSolidBox(`COL_Wall_${side}_${idx}L`, lw, H, T, (start + winStart) / 2, H / 2, z, wallMat);
          }
          // Right solid pier
          if (end - winEnd > 0.08) {
            const rw = end - winEnd;
            addSolidBox(`COL_Wall_${side}_${idx}R`, rw, H, T, (winEnd + end) / 2, H / 2, z, wallMat);
          }
          // Window sill & header + glass pane
          addSolidBox(`COL_WinLow_${side}_${idx}`, winW, 1.05, T, center, 0.525, z, wallLowerMat);
          addSolidBox(`COL_WinTop_${side}_${idx}`, winW, H - 2.45, T, center, 2.45 + (H - 2.45) / 2, z, wallMat);
          const winCol = new THREE.Mesh(
            new THREE.BoxGeometry(winW, 1.4, 0.08),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          winCol.name = `COL_WinPane_${side}_${idx}`;
          winCol.position.set(center, 1.75, z);
          solidColGroup.add(winCol);

          const glassPane = new THREE.Mesh(new THREE.BoxGeometry(winW, 1.4, 0.04), glassMat);
          glassPane.position.set(center, 1.75, z);
          const sillBar = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.07, 0.16), trimMat);
          sillBar.position.set(center, 1.08, z);
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.07, 0.16), trimMat);
          topBar.position.set(center, 2.42, z);
          decoGroup.add(glassPane, sillBar, topBar);
        } else {
          addSolidBox(`COL_Wall_${side}_${idx}`, w, H, d, x, H / 2, z, wallMat);
          const base = new THREE.Mesh(
            new THREE.BoxGeometry(isHorizontal ? len : T + 0.02, 0.14, isHorizontal ? T + 0.02 : len),
            trimMat
          );
          base.position.set(x, 0.07, z);
          decoGroup.add(base);
        }
      };

      let segIdx = 0;
      for (const door of wallDoors) {
        const doorCenter = isHorizontal ? door.x : door.z;
        const dStart = doorCenter - door.width / 2;
        const dEnd = doorCenter + door.width / 2;

        emitWallChunk(cursor, dStart, segIdx++);

        // Transom header above door
        const transomH = H - door.height;
        if (transomH > 0.05) {
          addSolidBox(
            `COL_Transom_${door.id}`,
            isHorizontal ? door.width : T,
            transomH,
            isHorizontal ? T : door.width,
            isHorizontal ? doorCenter : fixedCoord,
            door.height + transomH / 2,
            isHorizontal ? fixedCoord : doorCenter,
            wallMat
          );
        }

        // Invisible stopper right behind the door plane so player triggers portal without falling into void
        const stopper = new THREE.Mesh(
          new THREE.BoxGeometry(
            isHorizontal ? door.width + 0.2 : 0.2,
            H,
            isHorizontal ? 0.2 : door.width + 0.2
          ),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        stopper.name = `COL_DoorBackstop_${door.id}`;
        const backOff = side === 'north' ? -0.22 : side === 'west' ? -0.22 : 0.22;
        stopper.position.set(
          isHorizontal ? doorCenter : fixedCoord + backOff,
          H / 2,
          isHorizontal ? fixedCoord + backOff : doorCenter
        );
        boundaryColGroup.add(stopper);

        cursor = dEnd;
      }

      emitWallChunk(cursor, span / 2, segIdx++);
    };

    buildWallWithDoors('north');

    if (roomId === 'corridor') {
      // Corridor has NO visible West/East end walls — invisible BVH boundaries stop the player
      // while visual North wall & floor extend seamlessly left and right for an open-hallway feel!
      for (const side of [-1, 1]) {
        const endBound = new THREE.Mesh(
          new THREE.BoxGeometry(0.3, H, cfg.depth + 0.6),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        endBound.name = `COL_Bound_Corridor_${side < 0 ? 'West' : 'East'}`;
        endBound.position.set(side * (halfW - 0.15), H / 2, 0);
        boundaryColGroup.add(endBound);

        // Visual-only floor & North wall extensions continuing beyond the invisible stoppers
        const extLen = 7.0;
        const extCenterX = side * (halfW + extLen / 2);

        const extFloor = new THREE.Mesh(
          new THREE.BoxGeometry(extLen, 0.24, cfg.depth),
          floorMat
        );
        extFloor.position.set(extCenterX, -0.12, 0);
        extFloor.receiveShadow = true;
        decoGroup.add(extFloor);

        const extPlinth = new THREE.Mesh(
          new THREE.BoxGeometry(extLen, 0.26, cfg.depth + 0.44),
          slabRimMat
        );
        extPlinth.position.set(extCenterX, -0.26, 0);
        decoGroup.add(extPlinth);

        const extCurb = new THREE.Mesh(
          new THREE.BoxGeometry(extLen, 0.14, 0.14),
          trimMat
        );
        extCurb.position.set(extCenterX, 0.07, halfD + 0.07);
        decoGroup.add(extCurb);

        const extNorthWall = new THREE.Mesh(
          new THREE.BoxGeometry(extLen, H, T),
          wallMat
        );
        extNorthWall.position.set(extCenterX, H / 2, -halfD);
        extNorthWall.receiveShadow = true;
        decoGroup.add(extNorthWall);

        const extBase = new THREE.Mesh(
          new THREE.BoxGeometry(extLen, 0.14, T + 0.02),
          trimMat
        );
        extBase.position.set(extCenterX, 0.07, -halfD);
        decoGroup.add(extBase);
      }
    } else {
      buildWallWithDoors('west');
      buildWallWithDoors('east');
    }

    // -------------------------------------------------------------------------
    // 3. Build All Doors & Glowing Floor Portal Mats
    // -------------------------------------------------------------------------
    for (const doorCfg of cfg.doors) {
      doorVisuals.push(this.buildDoorPortalVisual(doorCfg, decoGroup, glassMat));
    }

    // -------------------------------------------------------------------------
    // 4. Populate Room-Specific Furnishings
    // -------------------------------------------------------------------------
    if (roomId === 'corridor') {
      this.buildCorridorFurniture(solidColGroup, decoGroup);
    } else if (roomId === 'main_lab') {
      this.buildMainLabFurniture(solidColGroup, decoGroup);
    } else if (roomId === 'prof_office') {
      this.buildProfessorOfficeFurniture(solidColGroup, decoGroup);
    } else if (roomId === 'p2_lab') {
      this.buildP2LabFurniture(solidColGroup, decoGroup);
    } else if (roomId === 'freezer_room') {
      this.buildFreezerRoomFurniture(solidColGroup, decoGroup);
    } else if (roomId === 'grad_lounge') {
      this.buildGradLoungeFurniture(solidColGroup, decoGroup);
    }

    // -------------------------------------------------------------------------
    // 5. Build Two Clean three-mesh-bvh Spatial Trees:
    //    (Autonomous roaming NPCs are managed persistently by NpcDirector)
    // -------------------------------------------------------------------------
    root.updateMatrixWorld(true);

    const camGen = new StaticGeometryGenerator([solidColGroup]);
    camGen.attributes = ['position'];
    const camGeo = camGen.generate();
    camGeo.boundsTree = new MeshBVH(camGeo);
    const cameraColliderMesh = new THREE.Mesh(
      camGeo,
      new THREE.MeshBasicMaterial({ visible: false })
    );
    cameraColliderMesh.name = 'COL_CAMERA_BVH';
    root.add(cameraColliderMesh);

    const playerGen = new StaticGeometryGenerator([solidColGroup, boundaryColGroup]);
    playerGen.attributes = ['position'];
    const playerGeo = playerGen.generate();
    const playerBvh = new MeshBVH(playerGeo);
    playerGeo.boundsTree = playerBvh;

    const update = (dt: number, elapsed: number, actorPositions: THREE.Vector3[]): void => {
      const pulse = 0.55 + Math.sin(elapsed * 3.4) * 0.25;
      for (const dv of doorVisuals) {
        (dv.matRing.material as THREE.MeshBasicMaterial).opacity = pulse;

        if (dv.leftLeaf && dv.rightLeaf) {
          let anyoneNear = false;
          for (const pos of actorPositions) {
            if (Math.hypot(pos.x - dv.config.x, pos.z - dv.config.z) < 2.45) {
              anyoneNear = true;
              break;
            }
          }
          const target = anyoneNear ? 1 : 0;
          dv.openProgress += (target - dv.openProgress) * (1 - Math.exp(-9 * dt));
          const offset = dv.openProgress * dv.slideDistance;
          if (dv.config.side === 'north') {
            dv.leftLeaf.position.x = -dv.config.width * 0.25 - offset;
            dv.rightLeaf.position.x = dv.config.width * 0.25 + offset;
          } else {
            dv.leftLeaf.position.z = -dv.config.width * 0.25 - offset;
            dv.rightLeaf.position.z = dv.config.width * 0.25 + offset;
          }
        }
      }
    };

    const dispose = (): void => {
      camGeo.disposeBoundsTree?.();
      camGeo.dispose();
      playerGeo.disposeBoundsTree?.();
      playerGeo.dispose();
      root.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    };

    return {
      config: cfg,
      root,
      playerBvh,
      cameraColliderMesh,
      doors: cfg.doors,
      update,
      dispose,
    };
  }

  // ---------------------------------------------------------------------------
  // Doorway Visuals (Wall Sliding Doors + Open Cutaway South Exit Mats)
  // ---------------------------------------------------------------------------

  private static buildDoorPortalVisual(
    cfg: DoorPortalConfig,
    decoGroup: THREE.Group,
    glassMat: THREE.Material
  ): DoorVisualRuntime {
    const group = new THREE.Group();
    group.name = `DECO_Portal_${cfg.id}`;
    decoGroup.add(group);

    // 1. Clean floor threshold mat aligned strictly PARALLEL to the doorway!
    const matGroup = new THREE.Group();
    const isSouth = cfg.side === 'south';
    const floorMatTex = makeFloorPortalMatTexture(
      `前往 ${cfg.label}`,
      isSouth ? '▼' : '▲',
      cfg.accentColor
    );
    const floorMatPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.7),
      new THREE.MeshBasicMaterial({ map: floorMatTex })
    );
    floorMatPlane.rotation.x = -Math.PI / 2;
    matGroup.add(floorMatPlane);

    if (cfg.side === 'north') {
      matGroup.position.set(cfg.x, 0.015, cfg.z + 0.62);
      matGroup.rotation.y = 0;
    } else if (cfg.side === 'south') {
      matGroup.position.set(cfg.x, 0.015, cfg.z - 0.56);
      matGroup.rotation.y = 0;
    } else if (cfg.side === 'west') {
      // Rotated +PI/2 so long edge is strictly PARALLEL to West doorway & ▲ points West (-X) into the door!
      matGroup.position.set(cfg.x + 0.62, 0.015, cfg.z);
      matGroup.rotation.y = Math.PI / 2;
    } else {
      // Rotated -PI/2 so long edge is strictly PARALLEL to East doorway & ▲ points East (+X) into the door!
      matGroup.position.set(cfg.x - 0.62, 0.015, cfg.z);
      matGroup.rotation.y = -Math.PI / 2;
    }
    group.add(matGroup);

    // 2. Soft glowing portal trigger ring on the floor
    const matRing = new THREE.Mesh(
      new THREE.RingGeometry(0.54, 0.72, 28),
      new THREE.MeshBasicMaterial({
        color: cfg.accentColor,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      })
    );
    matRing.rotation.x = -Math.PI / 2;
    matRing.position.set(cfg.triggerX, 0.011, cfg.triggerZ);
    group.add(matRing);

    const frameMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45 });
    const accentMat = new THREE.MeshStandardMaterial({ color: cfg.accentColor, roughness: 0.4 });

    if (cfg.side === 'south') {
      // South cutaway door: twin low bollards (floor portal mat cleanly labels the destination)
      for (const side of [-1, 1]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.62, 12), frameMat);
        bollard.position.set(cfg.x + side * (cfg.width / 2), 0.31, cfg.z - 0.05);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), accentMat);
        cap.position.set(cfg.x + side * (cfg.width / 2), 0.65, cfg.z - 0.05);
        group.add(bollard, cap);
      }
      return { config: cfg, matRing, openProgress: 0, slideDistance: 0 };
    }

    // North / West / East wall doors: sliding glass double doors + mounted lintel plaque
    const isHorizontal = cfg.side === 'north';
    const doorRoot = new THREE.Group();
    doorRoot.position.set(cfg.x, 0, cfg.z);
    group.add(doorRoot);

    const leafFrameMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 });
    const halfW = cfg.width / 2;

    const postGeo = new THREE.BoxGeometry(0.12, cfg.height, 0.34);
    const postL = new THREE.Mesh(postGeo, frameMat);
    const postR = new THREE.Mesh(postGeo, frameMat);
    if (isHorizontal) {
      postL.position.set(-halfW, cfg.height / 2, 0);
      postR.position.set(halfW, cfg.height / 2, 0);
    } else {
      postL.rotation.y = Math.PI / 2;
      postR.rotation.y = Math.PI / 2;
      postL.position.set(0, cfg.height / 2, -halfW);
      postR.position.set(0, cfg.height / 2, halfW);
    }
    doorRoot.add(postL, postR);

    // Physical illuminated plaque mounted flush above the door frame (parallel to the wall!)
    const signTex = makeSignTexture(cfg.label, cfg.sublabel, cfg.accentColor, cfg.isBiohazard);
    const signMat = new THREE.MeshBasicMaterial({ map: signTex });
    const signW = Math.min(cfg.width + 0.55, 2.55);
    const signH = 0.58;

    const signBox = new THREE.Mesh(
      new THREE.BoxGeometry(isHorizontal ? signW : 0.12, signH, isHorizontal ? 0.12 : signW),
      frameMat
    );
    signBox.position.set(0, cfg.height + 0.36, 0);
    doorRoot.add(signBox);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(signW - 0.06, signH - 0.06), signMat);
    if (cfg.side === 'north') {
      face.position.set(0, cfg.height + 0.36, 0.068);
    } else if (cfg.side === 'west') {
      face.position.set(0.068, cfg.height + 0.36, 0);
      face.rotation.y = Math.PI / 2;
    } else {
      face.position.set(-0.068, cfg.height + 0.36, 0);
      face.rotation.y = -Math.PI / 2;
    }
    doorRoot.add(face);

    const leafW = cfg.width * 0.5 - 0.04;
    const makeLeaf = (): THREE.Group => {
      const leaf = new THREE.Group();
      const lowerKick = new THREE.Mesh(
        new THREE.BoxGeometry(isHorizontal ? leafW : 0.06, 0.85, isHorizontal ? 0.06 : leafW),
        leafFrameMat
      );
      lowerKick.position.y = 0.43;

      const glassPane = new THREE.Mesh(
        new THREE.BoxGeometry(
          isHorizontal ? leafW - 0.06 : 0.03,
          cfg.height - 0.95,
          isHorizontal ? 0.03 : leafW - 0.06
        ),
        glassMat
      );
      glassPane.position.y = 0.85 + (cfg.height - 0.95) / 2;

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(isHorizontal ? leafW : 0.07, 0.1, isHorizontal ? 0.07 : leafW),
        accentMat
      );
      stripe.position.y = 1.25;

      leaf.add(lowerKick, glassPane, stripe);
      return leaf;
    };

    const leftLeaf = makeLeaf();
    const rightLeaf = makeLeaf();
    if (isHorizontal) {
      leftLeaf.position.set(-cfg.width * 0.25, 0, 0);
      rightLeaf.position.set(cfg.width * 0.25, 0, 0);
    } else {
      leftLeaf.position.set(0, 0, -cfg.width * 0.25);
      rightLeaf.position.set(0, 0, cfg.width * 0.25);
    }
    doorRoot.add(leftLeaf, rightLeaf);

    return {
      config: cfg,
      leftLeaf,
      rightLeaf,
      matRing,
      openProgress: 0,
      slideDistance: leafW * 0.9,
    };
  }

  // ---------------------------------------------------------------------------
  // Room-Specific Furnishings
  // ---------------------------------------------------------------------------

  private static buildCorridorFurniture(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    const lockerMat = new THREE.MeshStandardMaterial({ color: '#6087a8', roughness: 0.55 });
    const potMat = new THREE.MeshStandardMaterial({ color: '#c47c5a', roughness: 0.8 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#45a86b', roughness: 0.7 });
    const boardMat = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.8 });

    // Student lockers cleanly flushed against the North wall (left of Lab entrance)
    const lockers = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.85, 0.55), lockerMat);
    lockers.name = 'COL_CorridorLockers';
    lockers.position.set(-3.45, 0.925, -2.06);
    lockers.castShadow = true;
    colGroup.add(lockers);

    // Notice bulletin board on North corridor wall (right of Lab entrance)
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.0, 0.08), boardMat);
    board.position.set(3.25, 1.65, -2.32);
    decoGroup.add(board);

    // Potted plants flanking the Main Lab Entrance
    for (const x of [-1.75, 1.75]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.42, 14), potMat);
      pot.name = `COL_CorridorPot_${x > 0 ? 'R' : 'L'}`;
      pot.position.set(x, 0.21, -2.0);
      pot.castShadow = true;
      colGroup.add(pot);

      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), leafMat);
      bush.position.set(x, 0.62, -2.0);
      bush.castShadow = true;
      decoGroup.add(bush);
    }

    // Subtle distant decorative hallway lockers/plants on the visual extensions to sell depth
    for (const side of [-1, 1]) {
      const farPot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.4, 12), potMat);
      farPot.position.set(side * 7.6, 0.2, -1.95);
      const farBush = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), leafMat);
      farBush.position.set(side * 7.6, 0.58, -1.95);
      decoGroup.add(farPot, farBush);
    }
  }

  private static buildMainLabFurniture(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    // Central spine aisle floor guide pointing straight from South Entry -> Prof. Lin's Office Door!
    const aisleGuide = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 9.6),
      new THREE.MeshBasicMaterial({ color: '#dbeafe', transparent: true, opacity: 0.48 })
    );
    aisleGuide.rotation.x = -Math.PI / 2;
    aisleGuide.position.set(0, 0.005, -0.1);
    decoGroup.add(aisleGuide);

    // 4 Vertical (North-South) lab benches (each with an integrated single-basin end sink!)
    for (const bench of MAIN_LAB_BENCHES) {
      this.buildLabBench(bench, colGroup, decoGroup);
    }

    // Wall-mounted glass-door reagent & equipment storage cabinets along North, West & East walls
    const cabinetSpecs: Array<{
      id: string;
      x: number;
      z: number;
      rotY: number;
      variant: 'reagents' | 'glassware';
    }> = [
      { id: 'Cab_NW1', x: -5.75, z: -5.0, rotY: 0, variant: 'reagents' },
      { id: 'Cab_NW2', x: -3.55, z: -5.0, rotY: 0, variant: 'glassware' },
      { id: 'Cab_NE1', x: 3.55, z: -5.0, rotY: 0, variant: 'reagents' },
      { id: 'Cab_NE2', x: 5.75, z: -5.0, rotY: 0, variant: 'glassware' },
      { id: 'Cab_WN', x: -7.38, z: -3.45, rotY: Math.PI / 2, variant: 'reagents' },
    ];
    for (const cab of cabinetSpecs) {
      this.buildWallStorageCabinet(cab.id, cab.x, cab.z, cab.rotY, cab.variant, colGroup, decoGroup);
    }

    // Lv.1 Washing & Biohazard Waste Classification Station (West-South wall)
    this.buildWashAndWasteStation(colGroup, decoGroup);

    // Lv.2 Instrument Zone: High-Speed Centrifuge & Vertical Autoclave (East-South wall)
    this.buildInstrumentStation(colGroup, decoGroup);

    // Entry Lab Coat Rack (closer to South door & Bench B sink -> Wash -> Coat -> Gloves flow!)
    const coatX = -3.1;
    const rackMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.45 });
    const coatMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.78 });

    const rackCol = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.75, 0.45),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    rackCol.name = 'COL_CoatRack';
    rackCol.position.set(coatX, 0.875, 4.65);
    colGroup.add(rackCol);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 10), rackMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(coatX, 1.62, 4.65);
    decoGroup.add(bar);

    for (const xOff of [-0.65, 0.65]) {
      const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.66, 10), rackMat);
      stand.position.set(coatX + xOff, 0.83, 4.65);
      decoGroup.add(stand);
    }
    for (let i = -1; i <= 1; i++) {
      const coat = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.16), coatMat);
      coat.position.set(coatX + i * 0.38, 1.12, 4.65);
      coat.castShadow = true;
      decoGroup.add(coat);
    }

    // Floating crisp station label above Coat Rack
    const coatSignTex = makeFloatingBadgeTexture('實驗衣架', '穿 / 脫實驗衣', '#38bdf8', false);
    const coatSign = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: coatSignTex, transparent: true })
    );
    coatSign.scale.set(1.55, 0.48, 1);
    coatSign.position.set(coatX, 2.08, 4.65);
    decoGroup.add(coatSign);

    // Entry Nitrile Glove Dispenser & Doffing Bin Station (west of Coat Rack -> step 3!)
    const gloveX = -4.9;
    const gloveTableMat = new THREE.MeshStandardMaterial({ color: '#e2ebf4', roughness: 0.65 });
    const gloveTopMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45 });
    const blueBoxMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.35 });
    const purpleBoxMat = new THREE.MeshStandardMaterial({ color: '#a855f7', roughness: 0.35 });
    const binMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.5 });

    const gloveCol = new THREE.Mesh(
      new THREE.BoxGeometry(1.15, 1.1, 0.52),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    gloveCol.name = 'COL_GloveStation';
    gloveCol.position.set(gloveX, 0.55, 4.65);
    colGroup.add(gloveCol);

    const gStand = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.8, 0.48), gloveTableMat);
    gStand.position.set(gloveX, 0.4, 4.65);
    gStand.castShadow = true;
    const gTop = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.05, 0.52), gloveTopMat);
    gTop.position.set(gloveX, 0.825, 4.65);
    const blueGloveBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.2), blueBoxMat);
    blueGloveBox.position.set(gloveX - 0.18, 0.915, 4.65);
    const purpleGloveBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.2), purpleBoxMat);
    purpleGloveBox.position.set(gloveX + 0.2, 0.915, 4.65);
    const gloveTrash = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.52, 12), binMat);
    gloveTrash.position.set(gloveX - 0.65, 0.26, 4.65);
    decoGroup.add(gStand, gTop, blueGloveBox, purpleGloveBox, gloveTrash);

    const gloveSignTex = makeFloatingBadgeTexture('丁腈手套站', '戴 / 脫手套', '#a855f7', false);
    const gloveSign = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: gloveSignTex, transparent: true })
    );
    gloveSign.scale.set(1.5, 0.46, 1);
    gloveSign.position.set(gloveX, 1.48, 4.65);
    decoGroup.add(gloveSign);
  }

  private static buildLabBench(
    cfg: BenchConfig,
    colGroup: THREE.Group,
    decoGroup: THREE.Group
  ): void {
    const cabinetMat = new THREE.MeshStandardMaterial({ color: '#e6eef5', roughness: 0.72 });
    const drawerTrimMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.5 });
    const topMat = new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.42 });
    const shelfMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.55 });
    const stoolSeatMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.5 });

    const base = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width - 0.08, cfg.height - 0.06, cfg.depth - 0.08),
      cabinetMat
    );
    base.name = `COL_${cfg.id}_Base`;
    base.position.set(cfg.x, (cfg.height - 0.06) / 2, cfg.z);
    base.castShadow = true;
    base.receiveShadow = true;
    colGroup.add(base);

    const top = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, 0.06, cfg.depth), topMat);
    top.name = `COL_${cfg.id}_Top`;
    top.position.set(cfg.x, cfg.height - 0.03, cfg.z);
    top.castShadow = true;
    top.receiveShadow = true;
    colGroup.add(top);

    const benchDecor = new THREE.Group();
    benchDecor.position.set(cfg.x, 0, cfg.z);

    // Drawer handles along East/West sides
    for (let i = -2; i <= 2; i++) {
      for (const xDir of [-1, 1]) {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.3), drawerTrimMat);
        handle.position.set(xDir * (cfg.width / 2 - 0.02), 0.66, i * (cfg.depth / 5.5));
        benchDecor.add(handle);
      }
    }

    // Overhead central reagent shelf running North-South
    const shelfH = 0.54;
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, cfg.depth - 0.36), shelfMat);
    shelf.position.set(0, cfg.height + shelfH, 0);
    shelf.castShadow = true;
    benchDecor.add(shelf);

    for (const zOff of [-cfg.depth * 0.42, 0, cfg.depth * 0.42]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, shelfH, 0.05), drawerTrimMat);
      post.position.set(0, cfg.height + shelfH / 2, zOff);
      benchDecor.add(post);
    }

    // Tabletop laboratory glassware & equipment
    const flask = LabPropFactory.createProp('erlenmeyer_flask', { liquidColor: '#f0a830' });
    flask.position.set(0.28, cfg.height, -1.65);

    const rack = LabPropFactory.createProp('test_tube_rack');
    rack.rotation.y = Math.PI / 2;
    rack.position.set(-0.28, cfg.height, 1.45);

    const dish = LabPropFactory.createProp('petri_dish');
    dish.position.set(0.28, cfg.height, 0.35);

    const bottle1 = LabPropFactory.createProp('serum_bottle', { liquidColor: '#e06377' });
    bottle1.position.set(0, cfg.height + shelfH + 0.09, -0.85);

    const bottle2 = LabPropFactory.createProp('serum_bottle', { liquidColor: '#38bdf8' });
    bottle2.position.set(0, cfg.height + shelfH + 0.09, 0.95);

    const cryo = LabPropFactory.createProp('centrifuge_box');
    cryo.position.set(-0.28, cfg.height, -0.5);

    // Compact tabletop cylindrical trash bin (桌上小型圓型垃圾桶 / Tip 廢棄桶)
    const miniBin = new THREE.Group();
    miniBin.position.set(0.34, cfg.height, 1.82);

    const miniBinBodyMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45 });
    const miniBinAccentMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.42 });
    const miniBinLidMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45 });
    const miniBinInnerMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });

    const miniBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.092, 0.24, 18),
      miniBinBodyMat
    );
    miniBody.position.y = 0.12;
    miniBody.castShadow = true;

    const miniBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.109, 0.104, 0.045, 18),
      miniBinAccentMat
    );
    miniBand.position.y = 0.145;

    const miniRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.015, 8, 18),
      miniBinLidMat
    );
    miniRim.rotation.x = Math.PI / 2;
    miniRim.position.y = 0.24;

    const miniOpening = new THREE.Mesh(
      new THREE.CircleGeometry(0.102, 16),
      miniBinInnerMat
    );
    miniOpening.rotation.x = -Math.PI / 2;
    miniOpening.position.y = 0.236;

    // Classic flip/swing half-lid perched cleanly on top
    const miniSwingLid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.112, 0.116, 0.04, 18, 1, false, 0, Math.PI),
      miniBinLidMat
    );
    miniSwingLid.position.y = 0.258;
    miniSwingLid.rotation.y = Math.PI * 0.15;

    miniBin.add(miniBody, miniBand, miniRim, miniOpening, miniSwingLid);

    benchDecor.add(flask, rack, dish, bottle1, bottle2, cryo, miniBin);

    // South narrow end fixture: either single-basin lab sink (Bench B & C) or twin pedal trash bins (Bench A & D)
    if (cfg.endFixture === 'trash') {
      this.buildBenchEndTrashBins(cfg, colGroup, decoGroup);
    } else {
      this.buildBenchEndSink(cfg, colGroup, decoGroup);
    }

    // Tucked lab stools on outer sides
    const stoolSide = cfg.x < 0 ? -1 : 1;
    for (const zOff of [-1.45, 1.45]) {
      const stool = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 14), stoolSeatMat);
      seat.position.y = 0.54;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 0.52, 10), drawerTrimMat);
      leg.position.y = 0.26;
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.04, 14), topMat);
      foot.position.y = 0.02;
      stool.add(seat, leg, foot);
      stool.position.set(stoolSide * (cfg.width / 2 + 0.22), 0, zOff);
      benchDecor.add(stool);
    }

    decoGroup.add(benchDecor);
  }

  /**
   * Single-basin laboratory handwashing sink with gooseneck faucet, soap dispenser & paper towel box,
   * attached seamlessly to the South narrow end of every island lab bench.
   */
  private static buildBenchEndSink(
    cfg: BenchConfig,
    colGroup: THREE.Group,
    decoGroup: THREE.Group
  ): void {
    const sinkDepth = 0.68;
    const sinkCenterZ = cfg.z + cfg.depth / 2 + sinkDepth / 2;
    const h = cfg.height;

    const cabMat = new THREE.MeshStandardMaterial({ color: '#dce6f0', roughness: 0.72 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.42 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.72 });
    const basinInnerMat = new THREE.MeshStandardMaterial({ color: '#8fa3b8', roughness: 0.35, metalness: 0.5 });
    const soapMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', roughness: 0.35 });
    const paperMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });

    // Sink cabinet collider flush against the narrow South end of the bench
    const sinkBase = new THREE.Mesh(
      new THREE.BoxGeometry(cfg.width - 0.06, h - 0.06, sinkDepth - 0.04),
      cabMat
    );
    sinkBase.name = `COL_${cfg.id}_Sink`;
    sinkBase.position.set(cfg.x, (h - 0.06) / 2, sinkCenterZ);
    sinkBase.castShadow = true;
    sinkBase.receiveShadow = true;
    colGroup.add(sinkBase);

    const sinkGroup = new THREE.Group();
    sinkGroup.position.set(cfg.x, h, sinkCenterZ);

    // Top deck surrounding the recessed single basin
    const rimFront = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, 0.06, 0.12), rimMat);
    rimFront.position.set(0, -0.03, sinkDepth / 2 - 0.06);
    const rimBack = new THREE.Mesh(new THREE.BoxGeometry(cfg.width, 0.06, 0.14), rimMat);
    rimBack.position.set(0, -0.03, -sinkDepth / 2 + 0.07);
    const rimLeft = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, sinkDepth), rimMat);
    rimLeft.position.set(-cfg.width / 2 + 0.14, -0.03, 0);
    const rimRight = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, sinkDepth), rimMat);
    rimRight.position.set(cfg.width / 2 - 0.14, -0.03, 0);
    sinkGroup.add(rimFront, rimBack, rimLeft, rimRight);

    // Recessed single basin floor & stainless inner walls
    const basinW = cfg.width - 0.56;
    const basinD = sinkDepth - 0.26;
    const basinFloor = new THREE.Mesh(new THREE.BoxGeometry(basinW, 0.03, basinD), basinInnerMat);
    basinFloor.position.set(0, -0.14, 0.01);
    const drain = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.015, 12),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.6 })
    );
    drain.position.set(0, -0.122, 0.01);
    sinkGroup.add(basinFloor, drain);

    // Tall chrome laboratory gooseneck faucet on the back edge of the basin
    const faucetStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.28, 10), steelMat);
    faucetStem.position.set(0, 0.14, -sinkDepth / 2 + 0.08);
    const faucetArch = new THREE.Mesh(
      new THREE.TorusGeometry(0.085, 0.016, 8, 14, Math.PI),
      steelMat
    );
    faucetArch.rotation.y = Math.PI / 2;
    faucetArch.position.set(0, 0.28, -sinkDepth / 2 + 0.165);
    const faucetNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.06, 8), steelMat);
    faucetNozzle.position.set(0, 0.255, -sinkDepth / 2 + 0.25);

    // Blue/Red water valve knobs
    const knobCold = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.025, 10),
      new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.3 })
    );
    knobCold.position.set(-0.09, 0.02, -sinkDepth / 2 + 0.08);
    const knobHot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.025, 10),
      new THREE.MeshStandardMaterial({ color: '#ef4444', roughness: 0.3 })
    );
    knobHot.position.set(0.09, 0.02, -sinkDepth / 2 + 0.08);
    sinkGroup.add(faucetStem, faucetArch, faucetNozzle, knobCold, knobHot);

    // Hand soap pump bottle (left rim) + paper towel dispenser box (right rim)
    const soapBody = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.13, 12), soapMat);
    soapBody.position.set(-cfg.width / 2 + 0.14, 0.065, -0.08);
    const soapPump = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.045, 8), paperMat);
    soapPump.position.set(-cfg.width / 2 + 0.14, 0.145, -0.08);

    const towelBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.24), paperMat);
    towelBox.position.set(cfg.width / 2 - 0.14, 0.055, -0.05);
    sinkGroup.add(soapBody, soapPump, towelBox);

    // Subtle front cabinet door handles
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.03), steelMat);
    handle.position.set(0, -0.22, sinkDepth / 2);
    sinkGroup.add(handle);

    decoGroup.add(sinkGroup);
  }

  /**
   * Twin foot-pedal laboratory trash bins (General Waste + Recycling) neatly tucked
   * at the South narrow end of outer benches (Bench A & Bench D).
   */
  private static buildBenchEndTrashBins(
    cfg: BenchConfig,
    colGroup: THREE.Group,
    decoGroup: THREE.Group
  ): void {
    const binCenterZ = cfg.z + cfg.depth / 2 + 0.34;
    const pedalMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.65 });
    const rimMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });

    // Single tidy collider covering the twin trash bin pair
    const binCol = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.78, 0.56),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    binCol.name = `COL_${cfg.id}_TrashBins`;
    binCol.position.set(cfg.x, 0.39, binCenterZ);
    colGroup.add(binCol);

    const bins: Array<{
      xOff: number;
      bodyColor: string;
      lidColor: string;
      title: string;
      sub: string;
    }> = [
      { xOff: -0.28, bodyColor: '#475569', lidColor: '#94a3b8', title: '一般垃圾', sub: 'TRASH' },
      { xOff: 0.28, bodyColor: '#0284c7', lidColor: '#38bdf8', title: '資源回收', sub: 'RECYCLE' },
    ];

    for (const b of bins) {
      const binGroup = new THREE.Group();
      binGroup.position.set(cfg.x + b.xOff, 0, binCenterZ);

      const bodyMat = new THREE.MeshStandardMaterial({ color: b.bodyColor, roughness: 0.55 });
      const lidMat = new THREE.MeshStandardMaterial({ color: b.lidColor, roughness: 0.42 });

      // Tapered square-ish pedal bin body
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.44), bodyMat);
      body.position.y = 0.32;
      body.castShadow = true;
      body.receiveShadow = true;

      // Dark upper collar trim
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.05, 0.47), rimMat);
      collar.position.y = 0.65;

      // Slightly angled hinged dome lid on top
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.075, 0.45), lidMat);
      lid.position.set(0, 0.71, -0.01);
      lid.rotation.x = 0.06;
      lid.castShadow = true;

      // Silver foot pedal sticking out at the South front base
      const pedal = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.09), pedalMat);
      pedal.position.set(0, 0.045, 0.245);

      // Crisp front label plaque
      const labelTex = makeSignTexture(b.title, b.sub, b.lidColor);
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(0.36, 0.14),
        new THREE.MeshBasicMaterial({ map: labelTex })
      );
      label.position.set(0, 0.42, 0.226);

      binGroup.add(body, collar, lid, pedal, label);
      decoGroup.add(binGroup);
    }
  }

  /**
   * Tall wall-mounted laboratory storage cabinet with lower drawers and upper glass doors
   * displaying colorful chemical reagent bottles, reagent boxes, flasks & labware inside.
   */
  private static buildWallStorageCabinet(
    id: string,
    x: number,
    z: number,
    rotY: number,
    variant: 'reagents' | 'glassware',
    colGroup: THREE.Group,
    decoGroup: THREE.Group
  ): void {
    const w = 1.65;
    const h = 2.08;
    const d = 0.58;

    const frameMat = new THREE.MeshStandardMaterial({ color: '#dde7f0', roughness: 0.65 });
    const interiorMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.8 });
    const trimMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.45 });
    const glassDoorMat = new THREE.MeshPhysicalMaterial({
      color: '#e0f4ff',
      roughness: 0.08,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });

    // Collider box aligned with rotated footprint
    const isRotated90 = Math.abs(Math.abs(rotY) - Math.PI / 2) < 0.1;
    const colBox = new THREE.Mesh(
      new THREE.BoxGeometry(isRotated90 ? d : w, h, isRotated90 ? w : d),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    colBox.name = `COL_${id}`;
    colBox.position.set(x, h / 2, z);
    colGroup.add(colBox);

    const cab = new THREE.Group();
    cab.name = `DECO_${id}`;
    cab.position.set(x, 0, z);
    cab.rotation.y = rotY;

    // Lower solid drawer section (y = 0 -> 0.72)
    const lowerBox = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, d), frameMat);
    lowerBox.position.y = 0.36;
    lowerBox.castShadow = true;
    lowerBox.receiveShadow = true;
    cab.add(lowerBox);

    // Lower cabinet handles
    for (const side of [-1, 1]) {
      const hdl = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.2, 0.035), trimMat);
      hdl.position.set(side * 0.12, 0.5, d / 2 + 0.018);
      cab.add(hdl);
    }

    // Upper open-front display cabinet shell (back, left, right, top) so contents shine through glass!
    const upperH = h - 0.72;
    const backPanel = new THREE.Mesh(new THREE.BoxGeometry(w, upperH, 0.05), interiorMat);
    backPanel.position.set(0, 0.72 + upperH / 2, -d / 2 + 0.025);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.06, upperH, d), frameMat);
    sideL.position.set(-w / 2 + 0.03, 0.72 + upperH / 2, 0);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.06, upperH, d), frameMat);
    sideR.position.set(w / 2 - 0.03, 0.72 + upperH / 2, 0);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.07, d + 0.04), trimMat);
    topCap.position.set(0, h - 0.035, 0);
    cab.add(backPanel, sideL, sideR, topCap);

    // 2 Interior Shelves (making 3 display tiers at y = 0.74, 1.18, 1.60)
    const shelfYs = [0.74, 1.18, 1.6];
    for (const sy of [1.16, 1.58]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 0.035, d - 0.1), trimMat);
      shelf.position.set(0, sy, -0.01);
      cab.add(shelf);
    }

    // Populate shelves with colorful visible reagents, media bottles, reagent kits & labware!
    const bottleColors = ['#b45309', '#e06377', '#38bdf8', '#22c55e', '#a855f7', '#eab308'];
    const capColors = ['#1d8ce0', '#ef4444', '#facc15', '#ffffff'];

    if (variant === 'reagents') {
      // Bottom & middle shelves: neat rows of amber & colored chemical reagent bottles
      for (let tier = 0; tier < 2; tier++) {
        const y = shelfYs[tier];
        for (let i = 0; i < 5; i++) {
          const bx = -0.58 + i * 0.29;
          const bh = 0.24 + ((i + tier) % 2) * 0.06;
          const bottle = new THREE.Mesh(
            new THREE.CylinderGeometry(0.062, 0.065, bh, 10),
            new THREE.MeshStandardMaterial({
              color: bottleColors[(i + tier * 2) % bottleColors.length],
              roughness: 0.25,
            })
          );
          bottle.position.set(bx, y + bh / 2, -0.02);
          const cap = new THREE.Mesh(
            new THREE.CylinderGeometry(0.036, 0.036, 0.045, 8),
            new THREE.MeshStandardMaterial({
              color: capColors[(i + tier) % capColors.length],
              roughness: 0.35,
            })
          );
          cap.position.set(bx, y + bh + 0.022, -0.02);
          cab.add(bottle, cap);
        }
      }
      // Top shelf: reagent kit boxes & cryoboxes
      for (let i = 0; i < 3; i++) {
        const box = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.22, 0.3),
          new THREE.MeshStandardMaterial({
            color: i === 1 ? '#bae6fd' : '#f1f5f9',
            roughness: 0.45,
          })
        );
        box.position.set(-0.48 + i * 0.48, shelfYs[2] + 0.11, -0.02);
        const labelBand = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.06, 0.01),
          new THREE.MeshStandardMaterial({
            color: i === 0 ? '#0284c7' : i === 1 ? '#10b981' : '#f59e0b',
            roughness: 0.4,
          })
        );
        labelBand.position.set(-0.48 + i * 0.48, shelfYs[2] + 0.14, 0.135);
        cab.add(box, labelBand);
      }
    } else {
      // Glassware & Equipment cabinet: flasks, test tube racks, stacked petri dishes & boxes!
      const flask1 = LabPropFactory.createProp('erlenmeyer_flask', { liquidColor: '#38bdf8' });
      flask1.position.set(-0.48, shelfYs[0], 0);
      const flask2 = LabPropFactory.createProp('erlenmeyer_flask', { liquidColor: '#34d399' });
      flask2.position.set(0.0, shelfYs[0], 0);
      const rack = LabPropFactory.createProp('test_tube_rack');
      rack.position.set(0.48, shelfYs[0], 0);
      cab.add(flask1, flask2, rack);

      // Middle shelf: reagent box, centrifuge box, serum bottle
      const rBox = LabPropFactory.createProp('reagent_box');
      rBox.position.set(-0.48, shelfYs[1], -0.02);
      const cBox = LabPropFactory.createProp('centrifuge_box');
      cBox.position.set(0.05, shelfYs[1], 0);
      const sBottle = LabPropFactory.createProp('serum_bottle', { liquidColor: '#e06377' });
      sBottle.position.set(0.54, shelfYs[1] + 0.08, 0);
      cab.add(rBox, cBox, sBottle);

      // Top shelf: neat stacks of sterile petri dishes & tip boxes
      for (let s = 0; s < 3; s++) {
        for (let k = 0; k < 3; k++) {
          const sleeve = new THREE.Mesh(
            new THREE.CylinderGeometry(0.11, 0.11, 0.045, 14),
            new THREE.MeshStandardMaterial({
              color: k % 2 === 0 ? '#f6dc88' : '#e0f2fe',
              roughness: 0.3,
            })
          );
          sleeve.position.set(-0.46 + s * 0.46, shelfYs[2] + 0.025 + k * 0.05, -0.02);
          cab.add(sleeve);
        }
      }
    }

    // Translucent front double glass doors + slim vertical center frame & chrome handles
    const glassFront = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, upperH - 0.1, 0.02), glassDoorMat);
    glassFront.position.set(0, 0.72 + upperH / 2 - 0.02, d / 2 - 0.02);
    const centerMullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, upperH - 0.08, 0.03), trimMat);
    centerMullion.position.set(0, 0.72 + upperH / 2 - 0.02, d / 2 - 0.015);
    cab.add(glassFront, centerMullion);

    for (const side of [-1, 1]) {
      const glassHandle = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.24, 0.035), trimMat);
      glassHandle.position.set(side * 0.08, 1.25, d / 2 + 0.015);
      cab.add(glassHandle);
    }

    decoGroup.add(cab);
  }

  /**
   * Lv.1 Washing & Biohazard Waste Classification Station along West-South wall of Main Lab:
   * - Stainless washing sink counter + general trash bin + red biohazard autoclave bin + yellow gooseneck-tied autoclave bags
   */
  private static buildWashAndWasteStation(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    const x = -7.22;
    const z = 2.65;

    const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.65 });
    const cabMat = new THREE.MeshStandardMaterial({ color: '#e2ebf4', roughness: 0.65 });
    const redBinMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.45 });
    const yellowBagMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.55 });
    const greyBinMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.6 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });

    // Collider covering the entire station footprint along West wall
    const col = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 1.55, 2.75),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    col.name = 'COL_MainLab_WashWasteStation';
    col.position.set(x, 0.775, z);
    colGroup.add(col);

    const group = new THREE.Group();
    group.name = 'DECO_WashWasteStation';
    group.position.set(x, 0, z);

    // Wash basin counter (north half of station)
    const counter = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.84, 1.25), cabMat);
    counter.position.set(0, 0.42, -0.68);
    counter.castShadow = true;
    const steelTop = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.06, 1.3), steelMat);
    steelTop.position.set(0, 0.87, -0.68);
    const basin = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.72), darkMat);
    basin.position.set(0.04, 0.885, -0.68);
    const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.34, 10), steelMat);
    faucet.position.set(-0.24, 1.06, -0.68);
    group.add(counter, steelTop, basin, faucet);

    // Red Biohazard Autoclave Waste Bin (middle) with yellow autoclave bag peeking out
    const redBin = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.23, 0.74, 16), redBinMat);
    redBin.position.set(0.04, 0.37, 0.25);
    redBin.castShadow = true;
    const yellowBag = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), yellowBagMat);
    yellowBag.scale.set(1.0, 0.82, 1.0);
    yellowBag.position.set(0.04, 0.76, 0.25);
    // Gooseneck folded tie neck on top of autoclave bag
    const bagNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.16, 10), yellowBagMat);
    bagNeck.rotation.z = 0.42;
    bagNeck.position.set(0.06, 0.94, 0.25);
    const bioBand = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.265, 0.12, 16), yellowBagMat);
    bioBand.position.set(0.04, 0.44, 0.25);
    group.add(redBin, yellowBag, bagNeck, bioBand);

    // General Non-Infectious Trash Bin (south end)
    const greyBin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.68, 0.48), greyBinMat);
    greyBin.position.set(0.04, 0.34, 0.95);
    greyBin.castShadow = true;
    const greyLid = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.52), darkMat);
    greyLid.position.set(0.04, 0.71, 0.95);
    group.add(greyBin, greyLid);

    // Wall plaque mounted above station on West wall
    const signTex = makeSignTexture('洗滌與廢棄物分類區', 'BIOHAZARD & WASHING · LV.1', '#ef4444', true);
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.95, 0.48),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signMesh.rotation.y = Math.PI / 2;
    signMesh.position.set(-0.42, 2.15, 0.0);
    group.add(signMesh);

    decoGroup.add(group);
  }

  /**
   * Lv.2 Instrument Zone along East-South wall of Main Lab:
   * - Benchtop High-Speed Centrifuge (高速離心機) with digital RPM display
   * - Floor-standing Vertical High-Pressure Autoclave (高壓滅菌鍋) with pressure dial & wheel lock
   */
  private static buildInstrumentStation(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    const x = 7.15;
    const z = 2.65;

    const benchMat = new THREE.MeshStandardMaterial({ color: '#e2ebf4', roughness: 0.65 });
    const topMat = new THREE.MeshStandardMaterial({ color: '#2b3442', roughness: 0.42 });
    const deviceMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
    const accentBlueMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.38 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.72 });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4 });
    const gaugeMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

    const col = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 1.65, 2.75),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    col.name = 'COL_MainLab_InstrumentStation';
    col.position.set(x, 0.825, z);
    colGroup.add(col);

    const group = new THREE.Group();
    group.name = 'DECO_InstrumentStation';
    group.position.set(x, 0, z);

    // 1. Instrument Table + High-Speed Centrifuge (north half)
    const tableBase = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.82, 1.32), benchMat);
    tableBase.position.set(0, 0.41, -0.62);
    tableBase.castShadow = true;
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.06, 1.38), topMat);
    tableTop.position.set(0, 0.85, -0.62);
    group.add(tableBase, tableTop);

    // High-Speed Centrifuge body
    const centBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.72), deviceMat);
    centBody.position.set(0.02, 1.09, -0.62);
    centBody.castShadow = true;
    const centLid = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.64), accentBlueMat);
    centLid.position.set(0.02, 1.33, -0.62);
    const centPanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.48), darkMat);
    centPanel.position.set(-0.3, 1.09, -0.62);
    const centScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.1), gaugeMat);
    centScreen.rotation.y = -Math.PI / 2;
    centScreen.position.set(-0.33, 1.13, -0.62);
    group.add(centBody, centLid, centPanel, centScreen);

    // 2. Floor-Standing Vertical High-Pressure Autoclave (south half)
    const autoBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.12, 0.82), steelMat);
    autoBody.position.set(0, 0.56, 0.72);
    autoBody.castShadow = true;
    const autoChamberRim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.14, 18), darkMat);
    autoChamberRim.position.set(0, 1.18, 0.72);
    const autoWheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.026, 8, 16), darkMat);
    autoWheel.rotation.x = Math.PI / 2;
    autoWheel.position.set(0, 1.3, 0.72);
    const autoGauge = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.04, 14), deviceMat);
    autoGauge.rotation.z = Math.PI / 2;
    autoGauge.position.set(-0.39, 0.92, 0.72);
    const autoLed = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.08),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' })
    );
    autoLed.rotation.y = -Math.PI / 2;
    autoLed.position.set(-0.39, 0.72, 0.72);
    group.add(autoBody, autoChamberRim, autoWheel, autoGauge, autoLed);

    // Wall plaque mounted above station on East wall
    const signTex = makeSignTexture('儀器區：離心機／滅菌鍋', 'CENTRIFUGE & AUTOCLAVE · LV.2', '#f59e0b', false);
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.05, 0.48),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signMesh.rotation.y = -Math.PI / 2;
    signMesh.position.set(0.49, 2.15, 0.0);
    group.add(signMesh);

    decoGroup.add(group);
  }

  private static buildProfessorOfficeFurniture(
    colGroup: THREE.Group,
    decoGroup: THREE.Group
  ): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: '#9c6e46', roughness: 0.62 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.65 });
    const chairMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.55 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.3, metalness: 0.6 });
    const pcFrameMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35 });
    const sofaMat = new THREE.MeshStandardMaterial({ color: '#5b7fa6', roughness: 0.85 });
    const potMat = new THREE.MeshStandardMaterial({ color: '#c47c5a', roughness: 0.78 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#45a86b', roughness: 0.7 });

    // Executive Office Desk centered facing South doorway
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 1.02), woodMat);
    deskTop.name = 'COL_OfficeDesk_Top';
    deskTop.position.set(0, 0.74, -0.95);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    colGroup.add(deskTop);

    const deskBase = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.9), darkWoodMat);
    deskBase.name = 'COL_OfficeDesk_Base';
    deskBase.position.set(0, 0.35, -0.95);
    deskBase.castShadow = true;
    colGroup.add(deskBase);

    // Desktop Computer (angled slightly right so Prof. Lin's face stays 100% clear from doorway!)
    const screenTex = makeMonitorScreenTexture();
    const screenMat = new THREE.MeshBasicMaterial({ map: screenTex });

    const pcGroup = new THREE.Group();
    pcGroup.position.set(0.62, 0.78, -0.92);
    pcGroup.rotation.y = -0.35;

    const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.18), metalMat);
    standBase.position.y = 0.012;
    const standNeck = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.04), metalMat);
    standNeck.position.set(0, 0.1, -0.02);
    const monitorBezel = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.4, 0.045), pcFrameMat);
    monitorBezel.position.set(0, 0.3, 0);
    monitorBezel.castShadow = true;
    const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.34), screenMat);
    screenPlane.position.set(0, 0.3, -0.025);
    screenPlane.rotation.y = Math.PI;
    pcGroup.add(standBase, standNeck, monitorBezel, screenPlane);
    decoGroup.add(pcGroup);

    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.4), pcFrameMat);
    tower.position.set(1.0, 0.98, -0.98);
    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.022, 0.16), pcFrameMat);
    keyboard.position.set(0.04, 0.795, -1.22);
    const mouse = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.025, 0.1), pcFrameMat);
    mouse.position.set(0.36, 0.795, -1.22);

    const tabletProp = LabPropFactory.createProp('tablet');
    tabletProp.rotation.set(-Math.PI / 2, 0, 0.2);
    tabletProp.position.set(-0.7, 0.8, -0.95);

    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.042, 0.095, 12),
      new THREE.MeshStandardMaterial({ color: '#e07a5f', roughness: 0.4 })
    );
    mug.position.set(-0.96, 0.83, -1.16);
    decoGroup.add(tower, keyboard, mouse, tabletProp, mug);

    // Executive Swivel Chair behind desk where Prof. Lin sits facing the door
    const chairGroup = new THREE.Group();
    chairGroup.position.set(0, 0, -1.96);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.1, 0.62), chairMat);
    seat.position.y = 0.44;
    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.88, 0.1), chairMat);
    backrest.position.set(0, 0.88, -0.28);
    backrest.castShadow = true;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.36, 10), metalMat);
    stem.position.y = 0.22;
    const starBase = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 12), pcFrameMat);
    starBase.position.y = 0.04;
    chairGroup.add(seat, backrest, stem, starBase);
    decoGroup.add(chairGroup);

    // Bookshelf (West wall), Visitor Sofa + Coffee Table (South-East wall), Potted plant
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.2, 2.8), woodMat);
    shelf.name = 'COL_OfficeBookshelf';
    shelf.position.set(-3.88, 1.1, -0.8);
    shelf.castShadow = true;
    colGroup.add(shelf);

    // Side Study Desk + Open Laptop & Swivel Chair (North-East corner) for Xiaoping Senior!
    const sideDeskTop = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.06, 0.68), woodMat);
    sideDeskTop.name = 'COL_OfficeSideDesk_Top';
    sideDeskTop.position.set(2.85, 0.72, -1.85);
    sideDeskTop.castShadow = true;
    sideDeskTop.receiveShadow = true;
    colGroup.add(sideDeskTop);

    const sideDeskBase = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.69, 0.6), darkWoodMat);
    sideDeskBase.name = 'COL_OfficeSideDesk_Base';
    sideDeskBase.position.set(2.85, 0.345, -1.85);
    sideDeskBase.castShadow = true;
    colGroup.add(sideDeskBase);

    // Sleek open silver laptop on the side desk (facing North toward Xiaoping's seat!)
    const laptopGroup = new THREE.Group();
    laptopGroup.position.set(2.85, 0.76, -1.9);
    const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.018, 0.24), metalMat);
    const laptopLid = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.23, 0.016), metalMat);
    laptopLid.position.set(0, 0.115, 0.12);
    laptopLid.rotation.x = 0.24;
    const laptopScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.19),
      new THREE.MeshBasicMaterial({ color: '#38bdf8' })
    );
    laptopScreen.position.set(0, 0.115, 0.11);
    laptopScreen.rotation.y = Math.PI;
    laptopScreen.rotation.x = -0.24;
    laptopGroup.add(laptopBase, laptopLid, laptopScreen);
    decoGroup.add(laptopGroup);

    // Swivel chair behind side desk where Xiaoping sits facing South (+Z)
    const sideChair = new THREE.Group();
    sideChair.position.set(2.85, 0, -2.62);
    const sSeat = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.09, 0.52), chairMat);
    sSeat.position.y = 0.43;
    const sBack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.72, 0.08), chairMat);
    sBack.position.set(0, 0.78, -0.23);
    const sStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 10), metalMat);
    sStem.position.y = 0.21;
    const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.045, 12), pcFrameMat);
    sBase.position.y = 0.035;
    sideChair.add(sSeat, sBack, sStem, sBase);
    decoGroup.add(sideChair);

    const sofa = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 2.0), sofaMat);
    sofa.name = 'COL_OfficeSofa';
    sofa.position.set(3.7, 0.4, 0.65);
    sofa.castShadow = true;
    colGroup.add(sofa);

    const coffeeTable = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.44, 1.2), woodMat);
    coffeeTable.name = 'COL_OfficeCoffeeTable';
    coffeeTable.position.set(2.55, 0.22, 0.65);
    coffeeTable.castShadow = true;
    colGroup.add(coffeeTable);

    const plantPot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.44, 14), potMat);
    plantPot.name = 'COL_OfficePlant';
    plantPot.position.set(-3.5, 0.22, -2.65);
    colGroup.add(plantPot);
    const plantTop = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), leafMat);
    plantTop.position.set(-3.5, 0.72, -2.65);
    decoGroup.add(plantTop);
  }

  private static buildP2LabFurniture(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    const bscBodyMat = new THREE.MeshStandardMaterial({ color: '#eef4f8', roughness: 0.5 });
    const bscAccentMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 });
    const bscChamberMat = new THREE.MeshBasicMaterial({ color: '#d6f5ff' });
    const incubatorMat = new THREE.MeshStandardMaterial({ color: '#dce6ef', roughness: 0.45 });
    const binMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 });

    // Yellow biosafety entrance threshold stripe on East entry
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.01, 2.2),
      new THREE.MeshBasicMaterial({ color: '#facc15' })
    );
    stripe.position.set(3.45, 0.006, 0);
    decoGroup.add(stripe);

    // 2 Biosafety Cabinets (BSC / 無菌操作台) along West wall facing East
    for (const z of [-1.45, 1.25]) {
      const bsc = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 2.0), bscBodyMat);
      bsc.name = `COL_P2_BSC_${z}`;
      bsc.position.set(-3.25, 1.05, z);
      bsc.castShadow = true;
      colGroup.add(bsc);

      const chamber = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 0.7), bscChamberMat);
      chamber.rotation.y = Math.PI / 2;
      chamber.position.set(-2.76, 1.26, z);

      const header = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.24, 2.04), bscAccentMat);
      header.position.set(-3.25, 1.98, z);
      decoGroup.add(chamber, header);
    }

    // 2 CO2 Incubators (培養箱) along North wall facing South
    for (const x of [-1.35, 0.25]) {
      const inc = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 0.9), incubatorMat);
      inc.name = `COL_P2_Incubator_${x}`;
      inc.position.set(x, 0.825, -2.95);
      inc.castShadow = true;
      colGroup.add(inc);

      const led = new THREE.Mesh(
        new THREE.PlaneGeometry(0.3, 0.12),
        new THREE.MeshBasicMaterial({ color: '#22c55e' })
      );
      led.position.set(x, 1.48, -2.48);
      decoGroup.add(led);
    }

    // Red Biohazard Autoclave Waste Bin
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.24, 0.72, 14), binMat);
    bin.name = 'COL_P2_BiohazardBin';
    bin.position.set(2.35, 0.36, -2.85);
    bin.castShadow = true;
    colGroup.add(bin);
  }

  private static buildFreezerRoomFurniture(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    for (const unit of FREEZER_UNITS) {
      this.buildFreezerUnit(unit, colGroup, decoGroup);
    }
  }

  private static buildFreezerUnit(
    cfg: FreezerUnitConfig,
    colGroup: THREE.Group,
    decoGroup: THREE.Group
  ): void {
    const isULT = cfg.kind === 'minus80';
    const isGlassFridge = cfg.kind === 'fridge4';

    const w = isULT ? 1.15 : 0.95;
    const h = isULT ? 2.05 : 1.95;
    const d = 0.92;

    const bodyColor = isULT ? '#c4d9eb' : isGlassFridge ? '#f1f5f9' : '#e2ebf4';
    const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.45 });
    const handleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.35, metalness: 0.5 });

    const isRotated90 = Math.abs(Math.abs(cfg.rotY) - Math.PI / 2) < 0.1;
    const colBox = new THREE.Mesh(
      new THREE.BoxGeometry(isRotated90 ? d : w, h, isRotated90 ? w : d),
      bodyMat
    );
    colBox.name = `COL_${cfg.id}`;
    colBox.position.set(cfg.x, h / 2, cfg.z);
    colBox.castShadow = true;
    colBox.receiveShadow = true;
    colGroup.add(colBox);

    const frontGroup = new THREE.Group();
    frontGroup.position.set(cfg.x, 0, cfg.z);
    frontGroup.rotation.y = cfg.rotY;

    const dispCanvas = document.createElement('canvas');
    dispCanvas.width = 256;
    dispCanvas.height = 64;
    const ctx = dispCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = isULT ? '#ef4444' : isGlassFridge ? '#38bdf8' : '#60a5fa';
      ctx.font = 'bold 34px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(cfg.label, 128, 44);
    }
    const dispTex = new THREE.CanvasTexture(dispCanvas);
    dispTex.colorSpace = THREE.SRGBColorSpace;
    const disp = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.14),
      new THREE.MeshBasicMaterial({ map: dispTex })
    );
    disp.position.set(0, h - 0.18, d / 2 + 0.015);
    frontGroup.add(disp);

    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.07), handleMat);
    handle.position.set(-w * 0.36, 1.15, d / 2 + 0.04);
    frontGroup.add(handle);

    if (isGlassFridge) {
      const windowFace = new THREE.Mesh(
        new THREE.PlaneGeometry(w - 0.18, h - 0.5),
        new THREE.MeshStandardMaterial({ color: '#bae6fd', roughness: 0.15, metalness: 0.1 })
      );
      windowFace.position.set(0, 0.92, d / 2 + 0.012);
      frontGroup.add(windowFace);
    } else if (isULT) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.02, 0.12, 0.03),
        new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 })
      );
      stripe.position.set(0, 1.52, d / 2 + 0.01);
      frontGroup.add(stripe);
    }

    decoGroup.add(frontGroup);
  }

  /**
   * Graduate Student Lounge (研究生休息室):
   * - 2 back-to-back rows of 3 study desks + overhead upper cabinets + swivel chairs (6 total),
   *   3 facing the West wall & 3 facing the East wall with a wide cozy center aisle.
   * - Fixed seats labeled for 小英學姊, 卡比, 佳玲學姊, 騎雞學長 + 2 shared seats for undergrads.
   * - North wall tea/microwave/water-dispenser pantry counter for lunch, snacks, and afternoon naps.
   */
  private static buildGradLoungeFurniture(colGroup: THREE.Group, decoGroup: THREE.Group): void {
    const deskWoodMat = new THREE.MeshStandardMaterial({ color: '#cfa678', roughness: 0.65 });
    const cabinetBodyMat = new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.55 });
    const cabinetDoorMat = new THREE.MeshStandardMaterial({ color: '#e5dfd2', roughness: 0.5 });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.45 });
    const metalMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.35, metalness: 0.55 });
    const chairBaseMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45 });
    const screenMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const bookColors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];

    // Cozy warm runner rug down the central aisle
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(2.15, 5.4),
      new THREE.MeshStandardMaterial({ color: '#c8b8a2', roughness: 0.92 })
    );
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.006, -0.55);
    rug.receiveShadow = true;
    decoGroup.add(rug);

    interface LoungeDeskSpec {
      id: string;
      ownerLabel: string;
      subLabel: string;
      accent: string;
      side: -1 | 1; // -1 = West wall (facing West), +1 = East wall (facing East)
      z: number;
      hasLaptop: boolean;
      hasBento: boolean;
      hasPillow: boolean;
    }

    const deskSpecs: LoungeDeskSpec[] = [
      // West wall row (facing West wall; seated backs face East toward aisle)
      {
        id: 'W1_Ying',
        ownerLabel: '小英學姊',
        subLabel: '博班固定席',
        accent: '#ec4899',
        side: -1,
        z: -2.45,
        hasLaptop: true,
        hasBento: false,
        hasPillow: true,
      },
      {
        id: 'W2_Kirby',
        ownerLabel: '卡比',
        subLabel: '助理固定席',
        accent: '#f59e0b',
        side: -1,
        z: -0.85,
        hasLaptop: true,
        hasBento: true,
        hasPillow: true,
      },
      {
        id: 'W3_Open1',
        ownerLabel: '公用座位 #1',
        subLabel: '讀書・午休',
        accent: '#0ea5e9',
        side: -1,
        z: 0.75,
        hasLaptop: false,
        hasBento: true,
        hasPillow: true,
      },
      // East wall row (facing East wall; seated backs face West toward aisle -> back-to-back!)
      {
        id: 'E1_Jialing',
        ownerLabel: '佳玲學姊',
        subLabel: '碩班固定席',
        accent: '#475569',
        side: 1,
        z: -2.45,
        hasLaptop: true,
        hasBento: false,
        hasPillow: false,
      },
      {
        id: 'E2_Qijun',
        ownerLabel: '騎雞學長',
        subLabel: '碩班固定席',
        accent: '#16a34a',
        side: 1,
        z: -0.85,
        hasLaptop: true,
        hasBento: true,
        hasPillow: true,
      },
      {
        id: 'E3_Open2',
        ownerLabel: '公用座位 #2',
        subLabel: '作業・休息',
        accent: '#8b5cf6',
        side: 1,
        z: 0.75,
        hasLaptop: true,
        hasBento: false,
        hasPillow: true,
      },
    ];

    for (let idx = 0; idx < deskSpecs.length; idx++) {
      const spec = deskSpecs[idx];
      const deskX = spec.side * 3.62;
      const hutchX = spec.side * 3.84;
      const inwardDir = -spec.side; // Points toward center aisle

      // 1. Solid Study Desk (flush against West or East wall)
      const deskTop = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.06, 1.44), deskWoodMat);
      deskTop.name = `COL_LoungeDeskTop_${spec.id}`;
      deskTop.position.set(deskX, 0.74, spec.z);
      deskTop.castShadow = true;
      deskTop.receiveShadow = true;
      colGroup.add(deskTop);

      // Under-desk side leg + drawer pedestal
      const drawerPed = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.71, 0.42), cabinetBodyMat);
      drawerPed.name = `COL_LoungeDeskDrawer_${spec.id}`;
      drawerPed.position.set(deskX, 0.355, spec.z + spec.side * 0.48);
      drawerPed.castShadow = true;
      colGroup.add(drawerPed);

      const farLeg = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.71, 0.06), darkTrimMat);
      farLeg.name = `COL_LoungeDeskLeg_${spec.id}`;
      farLeg.position.set(deskX, 0.355, spec.z - spec.side * 0.66);
      colGroup.add(farLeg);

      // 2. Overhead Desk Hutch Cabinet mounted ON TOP of the desk ("桌子上放有櫃子")
      const hutchSideA = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.12, 0.05), cabinetBodyMat);
      hutchSideA.name = `COL_LoungeHutchSideA_${spec.id}`;
      hutchSideA.position.set(hutchX, 1.33, spec.z - 0.68);
      const hutchSideB = new THREE.Mesh(new THREE.BoxGeometry(0.36, 1.12, 0.05), cabinetBodyMat);
      hutchSideB.name = `COL_LoungeHutchSideB_${spec.id}`;
      hutchSideB.position.set(hutchX, 1.33, spec.z + 0.68);

      const hutchUpperBox = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.52, 1.42), cabinetBodyMat);
      hutchUpperBox.name = `COL_LoungeHutchCab_${spec.id}`;
      hutchUpperBox.position.set(hutchX, 1.65, spec.z);
      hutchUpperBox.castShadow = true;
      colGroup.add(hutchSideA, hutchSideB, hutchUpperBox);

      // Middle open bookshelf plank + 2 cabinet doors on upper hutch
      const shelfPlank = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.04, 1.34), deskWoodMat);
      shelfPlank.position.set(hutchX, 1.14, spec.z);
      decoGroup.add(shelfPlank);

      for (const dz of [-0.34, 0.34]) {
        const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.46, 0.64), cabinetDoorMat);
        doorPanel.position.set(hutchX + inwardDir * 0.185, 1.65, spec.z + dz);
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.025), metalMat);
        handle.position.set(hutchX + inwardDir * 0.21, 1.6, spec.z + dz * 0.28);
        decoGroup.add(doorPanel, handle);
      }

      // Colorful textbooks & lab binders lined up on the open hutch shelf
      for (let b = 0; b < 5; b++) {
        const bookH = 0.2 + ((idx + b) % 3) * 0.03;
        const book = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, bookH, 0.065),
          new THREE.MeshStandardMaterial({
            color: bookColors[(idx * 2 + b) % bookColors.length],
            roughness: 0.65,
          })
        );
        book.position.set(hutchX + inwardDir * 0.02, 1.16 + bookH / 2, spec.z - 0.45 + b * 0.11);
        decoGroup.add(book);
      }

      // Desk Owner Nameplate mounted neatly on the upper cabinet facing the room
      const plaqueTex = makeSignTexture(spec.ownerLabel, spec.subLabel, spec.accent);
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(0.74, 0.22),
        new THREE.MeshBasicMaterial({ map: plaqueTex })
      );
      plaque.position.set(hutchX + inwardDir * 0.205, 1.72, spec.z);
      plaque.rotation.y = spec.side < 0 ? Math.PI / 2 : -Math.PI / 2;
      decoGroup.add(plaque);

      // 3. Desk Surface Props (laptop, lunch bento, mug, nap cushion)
      if (spec.hasLaptop) {
        const lp = new THREE.Group();
        lp.position.set(deskX + inwardDir * 0.06, 0.78, spec.z - 0.06);
        lp.rotation.y = spec.side < 0 ? Math.PI / 2 : -Math.PI / 2;
        const lpBase = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.016, 0.22), metalMat);
        const lpLid = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.21, 0.015), darkTrimMat);
        lpLid.position.set(0, 0.105, -0.11);
        lpLid.rotation.x = -0.22;
        const lpScr = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.17), screenMat);
        lpScr.position.set(0, 0.105, -0.098);
        lpScr.rotation.x = -0.22;
        lp.add(lpBase, lpLid, lpScr);
        decoGroup.add(lp);
      } else {
        // Open textbook / lab report notebook
        const bookOpen = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.02, 0.34),
          new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.85 })
        );
        bookOpen.position.set(deskX + inwardDir * 0.08, 0.78, spec.z - 0.04);
        decoGroup.add(bookOpen);
      }

      if (spec.hasBento) {
        // Cozy lunch bento box + chopsticks on the corner of the desk
        const bento = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.075, 0.24),
          new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.45 })
        );
        bento.position.set(deskX + inwardDir * 0.1, 0.808, spec.z + 0.36);
        const bentoBand = new THREE.Mesh(
          new THREE.BoxGeometry(0.186, 0.022, 0.246),
          new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.5 })
        );
        bentoBand.position.set(deskX + inwardDir * 0.1, 0.82, spec.z + 0.36);
        decoGroup.add(bento, bentoBand);
      }

      if (spec.hasPillow) {
        // Soft round nap pillow tucked on the desk for afternoon power naps!
        const pillow = new THREE.Mesh(
          new THREE.SphereGeometry(0.13, 12, 10),
          new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.85 })
        );
        pillow.scale.set(1.0, 0.48, 1.15);
        pillow.position.set(deskX + inwardDir * 0.12, 0.82, spec.z - 0.46);
        decoGroup.add(pillow);
      }

      // Coffee / tea mug
      const mug = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.036, 0.085, 10),
        new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.4 })
      );
      mug.position.set(deskX + inwardDir * 0.02, 0.812, spec.z + 0.2);
      decoGroup.add(mug);

      // 4. Ergonomic Swivel Chair facing the wall desk (decorative so seated NPC aligns smoothly!)
      const chairMat = new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.72 });
      const chair = new THREE.Group();
      chair.position.set(spec.side * 2.65, 0, spec.z);
      chair.rotation.y = spec.side < 0 ? -Math.PI / 2 : Math.PI / 2;

      const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.5), chairMat);
      cSeat.position.y = 0.43;
      const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.66, 0.08), chairMat);
      cBack.position.set(0, 0.76, -0.22);
      const cStem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.35, 10), metalMat);
      cStem.position.y = 0.21;
      const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.045, 12), chairBaseMat);
      cBase.position.y = 0.035;
      chair.add(cSeat, cBack, cStem, cBase);
      decoGroup.add(chair);
    }

    // -------------------------------------------------------------------------
    // North Wall Cozy Tea, Microwave & Water Dispenser Pantry Counter
    // -------------------------------------------------------------------------
    const pantryBase = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.82, 0.62), cabinetBodyMat);
    pantryBase.name = 'COL_LoungePantryBase';
    pantryBase.position.set(-0.35, 0.41, -3.68);
    pantryBase.castShadow = true;
    pantryBase.receiveShadow = true;
    colGroup.add(pantryBase);

    const pantryTop = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.06, 0.68), deskWoodMat);
    pantryTop.position.set(-0.35, 0.85, -3.68);
    decoGroup.add(pantryTop);

    // Microwave Oven (for heating grad-student lunch bentos!)
    const microBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.34, 0.4),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 })
    );
    microBody.position.set(-0.95, 1.05, -3.68);
    const microWindow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.22),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2 })
    );
    microWindow.position.set(-1.02, 1.05, -3.475);
    decoGroup.add(microBody, microWindow);

    // Electric Kettle & Snack Jar
    const kettle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.11, 0.22, 12),
      new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.35 })
    );
    kettle.position.set(-0.22, 0.99, -3.66);
    const snackJar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 0.2, 12),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.35 })
    );
    snackJar.position.set(0.28, 0.98, -3.66);
    decoGroup.add(kettle, snackJar);

    // Tall Water Dispenser (飲水機) beside the pantry counter
    const waterBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 1.32, 0.46),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.4 })
    );
    waterBody.name = 'COL_LoungeWaterDispenser';
    waterBody.position.set(1.22, 0.66, -3.68);
    waterBody.castShadow = true;
    colGroup.add(waterBody);

    const waterTank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 0.42, 14),
      new THREE.MeshStandardMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.72, roughness: 0.15 })
    );
    waterTank.position.set(1.22, 1.53, -3.68);
    decoGroup.add(waterTank);

    // Corkboard + Pantry Label on North Wall above counter
    const corkboard = new THREE.Mesh(
      new THREE.BoxGeometry(1.55, 0.78, 0.06),
      new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.82 })
    );
    corkboard.position.set(-0.35, 1.98, -3.96);
    decoGroup.add(corkboard);
  }
}
