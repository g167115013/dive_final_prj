import * as THREE from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import { CHARACTER_PRESETS } from '../data/characterRoster';
import {
  AUTONOMOUS_NPC_SCHEDULES,
  ROOM_NAV_GRAPHS,
  ROOM_SCENES,
  type AutonomousNpcSchedule,
  type DoorPortalConfig,
  type NpcActivitySpot,
  type RoomNavNode,
  type ZoneId,
} from '../data/worldConfig';
import type { LabClock } from '../systems/LabClock';
import { LabCharacter } from './LabCharacter';
import { LabPropFactory } from './LabPropFactory';
import type { ActorObstacle } from './PlayerController';

const NPC_BODY_RADIUS = 0.4;
const MIN_ACTOR_SEPARATION = 0.84;
const AVOID_LOOKAHEAD_DIST = 1.6;
const REROUTE_WAIT_THRESHOLD_SEC = 1.75;

const probeBox = new THREE.Box3();
const probeSeg = new THREE.Line3();
const probeTriPt = new THREE.Vector3();
const probeSegPt = new THREE.Vector3();

/**
 * Checks whether a candidate 2D floor position (x, z) is free of static room walls & furniture
 * using the active room's three-mesh-bvh collider.
 */
function isFloorSpotClearOfStatic(
  bvh: MeshBVH | null,
  x: number,
  z: number,
  radius = 0.35
): boolean {
  if (!bvh) return true;
  // Probe torso band (y = 0.38 -> 1.45) so floor plane at y = 0 is ignored while walls/desks/benches block!
  probeSeg.start.set(x, 0.38, z);
  probeSeg.end.set(x, 1.45, z);
  probeBox.makeEmpty();
  probeBox.expandByPoint(probeSeg.start);
  probeBox.expandByPoint(probeSeg.end);
  probeBox.min.x -= radius;
  probeBox.min.z -= radius;
  probeBox.max.x += radius;
  probeBox.max.z += radius;

  let hit = false;
  bvh.shapecast({
    intersectsBounds: (box) => !hit && box.intersectsBox(probeBox),
    intersectsTriangle: (tri) => {
      if (hit) return true;
      const dist = tri.closestPointToSegment(probeSeg, probeTriPt, probeSegPt);
      if (dist < radius) {
        hit = true;
        return true;
      }
      return false;
    },
  });
  return !hit;
}

/**
 * Room-level adjacency for multi-room BFS pathfinding:
 * corridor <-> main_lab <-> { prof_office, p2_lab, freezer_room }
 */
function findRoomRoute(fromRoom: ZoneId, toRoom: ZoneId): ZoneId[] {
  if (fromRoom === toRoom) return [fromRoom];
  const queue: ZoneId[][] = [[fromRoom]];
  const visited = new Set<ZoneId>([fromRoom]);

  while (queue.length > 0) {
    const path = queue.shift()!;
    const current = path[path.length - 1];
    const roomCfg = ROOM_SCENES[current];
    for (const door of roomCfg.doors) {
      const next = door.targetRoom;
      if (next === toRoom) return [...path, next];
      if (!visited.has(next)) {
        visited.add(next);
        queue.push([...path, next]);
      }
    }
  }
  return [fromRoom];
}

function findNodePathInRoom(
  roomId: ZoneId,
  startNodeId: string,
  goalNodeId: string,
  avoidNodeId?: string
): RoomNavNode[] | null {
  const graph = ROOM_NAV_GRAPHS[roomId];
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const startNode = nodeMap.get(startNodeId);
  const goalNode = nodeMap.get(goalNodeId);
  if (!startNode || !goalNode) return null;
  if (startNodeId === goalNodeId) return [goalNode];
  if (avoidNodeId && goalNodeId === avoidNodeId) return null;

  const adj = new Map<string, string[]>();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const [a, b] of graph.edges) {
    adj.get(a)?.push(b);
    adj.get(b)?.push(a);
  }

  const queue: string[][] = [[startNodeId]];
  const visited = new Set<string>([startNodeId]);
  if (avoidNodeId && avoidNodeId !== startNodeId) {
    visited.add(avoidNodeId);
  }

  while (queue.length > 0) {
    const path = queue.shift()!;
    const curr = path[path.length - 1];
    for (const neighbor of adj.get(curr) ?? []) {
      if (neighbor === goalNodeId) {
        return [...path, neighbor]
          .slice(1) // Drop startNode so NPC doesn't backtrack to start center unnecessarily
          .map((id) => nodeMap.get(id)!)
          .filter(Boolean);
      }
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push([...path, neighbor]);
      }
    }
  }
  return null;
}

function findDoorNodeLeadingTo(fromRoom: ZoneId, nextRoom: ZoneId): {
  door: DoorPortalConfig;
  node: RoomNavNode;
} | null {
  const roomCfg = ROOM_SCENES[fromRoom];
  const door = roomCfg.doors.find((d) => d.targetRoom === nextRoom);
  if (!door) return null;
  const graph = ROOM_NAV_GRAPHS[fromRoom];
  const node = graph.nodes.find((n) => n.doorId === door.id);
  if (!node) return null;
  return { door, node };
}

function findNearestNodeId(roomId: ZoneId, x: number, z: number): string {
  const graph = ROOM_NAV_GRAPHS[roomId];
  let bestId = graph.nodes[0].id;
  let bestDist = Infinity;
  for (const n of graph.nodes) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestDist) {
      bestDist = d;
      bestId = n.id;
    }
  }
  return bestId;
}

function makeNpcLabelTexture(name: string, status: string, isAngry = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 104;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = 22;
    ctx.beginPath();
    ctx.moveTo(r + 6, 8);
    ctx.lineTo(414 - r, 8);
    ctx.quadraticCurveTo(414, 8, 414, 8 + r);
    ctx.lineTo(414, 96 - r);
    ctx.quadraticCurveTo(414, 96, 414 - r, 96);
    ctx.lineTo(r + 6, 96);
    ctx.quadraticCurveTo(6, 96, 6, 96 - r);
    ctx.lineTo(6, 8 + r);
    ctx.quadraticCurveTo(6, 8, r + 6, 8);
    ctx.closePath();

    ctx.fillStyle = isAngry ? 'rgba(69, 10, 10, 0.90)' : 'rgba(15, 23, 42, 0.82)';
    ctx.fill();
    ctx.lineWidth = isAngry ? 5 : 4;
    ctx.strokeStyle = isAngry ? '#ef4444' : 'rgba(125, 211, 252, 0.72)';
    ctx.stroke();

    const textCenterX = isAngry ? 236 : 210;

    if (isAngry) {
      // Draw mini 3-arc comic anger vein icon on the left side of the nameplate!
      ctx.save();
      ctx.translate(18, 16);
      ctx.scale(0.28, 0.28);
      const drawArc = (cx: number, cy: number, ri: number, ro: number, a0: number, a1: number): void => {
        ctx.beginPath();
        ctx.arc(cx, cy, ro, a0, a1, false);
        ctx.arc(cx, cy, ri, a1, a0, true);
        ctx.closePath();
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#111827';
        ctx.stroke();
      };
      drawArc(48, 52, 54, 96, 0.05, Math.PI * 0.48);
      drawArc(214, 72, 46, 88, Math.PI * 0.56, Math.PI * 1.12);
      drawArc(120, 232, 62, 102, Math.PI * 1.22, Math.PI * 1.82);
      ctx.restore();
    }

    ctx.fillStyle = isAngry ? '#fef08a' : '#ffffff';
    ctx.font = 'bold 28px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(isAngry ? `${name}（發怒中）` : name, textCenterX, 45);

    ctx.fillStyle = isAngry ? '#fca5a5' : '#7dd3fc';
    ctx.font = 'bold 20px "Microsoft JhengHei", sans-serif';
    ctx.fillText(status, textCenterX, 80);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ActorBlocker {
  id: string;
  x: number;
  z: number;
  radius: number;
}

/**
 * Single autonomous roaming NPC entity using locked LabCharacter & LabPropFactory APIs.
 * Features 3-tier human-like collision avoidance against BOTH the player and other NPCs:
 * 1. Smooth lateral sidestepping (verified clear against room BVH so it never clips walls/benches)
 * 2. Polite yielding / waiting when aisles are too narrow to pass
 * 3. Automatic BFS rerouting around blocked aisles or picking an alternate activity spot when stuck!
 */
export class DynamicEntity {
  public readonly schedule: AutonomousNpcSchedule;
  public readonly character: LabCharacter;
  public readonly position = new THREE.Vector3();

  public currentRoom: ZoneId;
  public isPresent = true;
  private currentNodeId: string;
  private facingYaw = 0;
  private targetFacingYaw = 0;
  private currentY = 0;
  private targetY = 0;

  // Multi-room path & avoidance state
  private pendingRooms: ZoneId[] = [];
  private waypointQueue: RoomNavNode[] = [];
  private targetActivity: NpcActivitySpot | null = null;
  private dwellTimer = 3.5;
  private blockedTimer = 0;

  private pausedForConversation = false;
  private conversationFaceYaw = 0;

  // Floating nameplate sprite (updated only when status string changes, never per frame)
  private readonly labelSprite: THREE.Sprite;
  private readonly isAngryNpc: boolean;
  private lastStatusText = '';

  constructor(schedule: AutonomousNpcSchedule) {
    this.schedule = schedule;
    const preset =
      CHARACTER_PRESETS.find((p) => p.id === schedule.presetId) ?? CHARACTER_PRESETS[0];
    this.isAngryNpc = preset.config.expression === 'angry';

    this.character = new LabCharacter(preset.config);
    this.character.root.name = `NPC_${preset.config.id}`;

    // Equip default prop via locked public API (except Prof. Jin who leaves hands free at desk/patrol)
    if (preset.config.defaultProp !== 'none' && schedule.presetId !== 'preset_professor') {
      const propDesc = LabPropFactory.getDescriptor(preset.config.defaultProp);
      const propMesh = LabPropFactory.createProp(preset.config.defaultProp);
      if (propDesc.carryMode === 'two_hand') {
        this.character.setCarryingHeavy(true, propMesh);
      } else {
        this.character.equipRightHand(propMesh, propDesc.handPose);
      }
    }

    // Floating name + activity pill above head
    const initTex = makeNpcLabelTexture(schedule.displayName, '準備中', this.isAngryNpc);
    this.labelSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: initTex, transparent: true })
    );
    this.labelSprite.scale.set(this.isAngryNpc ? 1.85 : 1.55, this.isAngryNpc ? 0.45 : 0.39, 1);
    this.labelSprite.position.set(0, 2.08, 0);
    this.character.root.add(this.labelSprite);

    // Place at initial room & node
    this.currentRoom = schedule.initialRoom;
    this.currentNodeId = schedule.initialNodeId;
    const initNode =
      ROOM_NAV_GRAPHS[this.currentRoom].nodes.find((n) => n.id === this.currentNodeId) ??
      ROOM_NAV_GRAPHS[this.currentRoom].nodes[0];

    this.position.set(initNode.x, initNode.seated ? -0.06 : 0, initNode.z);
    this.currentY = this.position.y;
    this.targetY = this.position.y;
    this.facingYaw = initNode.lookYaw ?? 0;
    this.targetFacingYaw = this.facingYaw;

    this.syncRoomAttire(this.currentRoom);
    const initialAct = schedule.activities.find(
      (a) => a.room === this.currentRoom && a.nodeId === this.currentNodeId
    );
    this.setStatusText(initialAct?.activityLabel ?? '待機中');
    this.dwellTimer = 3.0 + Math.random() * 4.5;

    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.facingYaw;
  }

  public setConversationPaused(paused: boolean, faceTargetPos?: THREE.Vector3): void {
    this.pausedForConversation = paused;
    if (paused && faceTargetPos) {
      const dx = faceTargetPos.x - this.position.x;
      const dz = faceTargetPos.z - this.position.z;
      this.conversationFaceYaw = Math.atan2(dx, dz);
    }
  }

  public isConversationPaused(): boolean {
    return this.pausedForConversation;
  }

  public setPresence(shouldBePresent: boolean): void {
    // Never yank an NPC out of existence in the middle of an active player conversation!
    if (!shouldBePresent && this.pausedForConversation) return;

    if (shouldBePresent && !this.isPresent) {
      this.isPresent = true;
      // Re-enter cleanly at their natural starting room & node
      this.currentRoom = this.schedule.initialRoom;
      this.currentNodeId = this.schedule.initialNodeId;
      const initNode =
        ROOM_NAV_GRAPHS[this.currentRoom].nodes.find((n) => n.id === this.currentNodeId) ??
        ROOM_NAV_GRAPHS[this.currentRoom].nodes[0];
      this.position.set(initNode.x, initNode.seated ? -0.06 : 0, initNode.z);
      this.currentY = this.position.y;
      this.targetY = this.position.y;
      this.facingYaw = initNode.lookYaw ?? 0;
      this.targetFacingYaw = this.facingYaw;
      this.pendingRooms = [];
      this.waypointQueue = [];
      this.blockedTimer = 0;
      this.dwellTimer = 2.0 + Math.random() * 3.5;
      this.syncRoomAttire(this.currentRoom);
      this.character.root.position.copy(this.position);
      this.character.root.rotation.y = this.facingYaw;
    } else if (!shouldBePresent && this.isPresent) {
      this.isPresent = false;
      this.pendingRooms = [];
      this.waypointQueue = [];
      this.blockedTimer = 0;
    }
  }

  public update(
    dt: number,
    isInActiveRoom: boolean,
    sameRoomBlockers: ReadonlyArray<ActorBlocker>,
    activeRoomBvh: MeshBVH | null,
    playerRoom: ZoneId,
    playerPos: THREE.Vector3,
    allowProfOffice: boolean,
    loungeBreakLabel: string | null = null
  ): void {
    if (!this.isPresent) return;

    const hasOfficeKey =
      this.schedule.presetId === 'preset_professor' ||
      this.schedule.presetId === 'preset_senior_xiaoping';

    // If neither Prof. Jin nor Xiaoping is in, non-keyholders must not enter Prof's Office!
    if (
      !allowProfOffice &&
      !hasOfficeKey &&
      (this.pendingRooms.includes('prof_office') || this.targetActivity?.room === 'prof_office')
    ) {
      this.pendingRooms = [];
      this.waypointQueue = [];
      this.pickNextActivity(false);
    }

    // During a student/assistant's lounge lunch/nap window, head straight to their lounge seat!
    if (loungeBreakLabel && this.schedule.loungeSeatNodeId && !this.pausedForConversation) {
      const seatId = this.schedule.loungeSeatNodeId;
      const alreadySeatedInLounge =
        this.currentRoom === 'grad_lounge' &&
        this.currentNodeId === seatId &&
        this.waypointQueue.length === 0;

      if (alreadySeatedInLounge) {
        this.setStatusText(loungeBreakLabel);
        this.dwellTimer = Math.max(this.dwellTimer, 2.5);
      } else if (
        this.targetActivity?.room !== 'grad_lounge' ||
        this.targetActivity?.nodeId !== seatId
      ) {
        this.targetActivity = {
          room: 'grad_lounge',
          nodeId: seatId,
          activityLabel: loungeBreakLabel,
          weight: 1,
          minDwellSec: 8,
          maxDwellSec: 12,
        };
        const route = findRoomRoute(this.currentRoom, 'grad_lounge');
        this.pendingRooms = route.slice(1);
        this.setStatusText(
          this.currentRoom === 'grad_lounge' ? loungeBreakLabel : '前往研究生休息室休息'
        );
        this.planNextRoomLeg();
      } else {
        this.targetActivity.activityLabel = loungeBreakLabel;
      }
    }

    const safeDt = Math.min(dt, 0.05);
    let moveSpeed = 0;

    if (this.pausedForConversation) {
      this.targetFacingYaw = this.conversationFaceYaw;
      this.blockedTimer = 0;
    } else if (this.waypointQueue.length > 0) {
      const nextNode = this.waypointQueue[0];
      const dx = nextNode.x - this.position.x;
      const dz = nextNode.z - this.position.z;
      const dist = Math.hypot(dx, dz);

      // Stand up cleanly before walking away from a seated desk position
      this.targetY = 0;

      if (dist <= 0.18) {
        // Snap cleanly to node only if no actor is occupying it
        const nodeOccupied = this.isPositionOverlappingBlocker(nextNode.x, nextNode.z, sameRoomBlockers, 0.72);
        if (!nodeOccupied) {
          this.position.x = nextNode.x;
          this.position.z = nextNode.z;
          this.currentNodeId = nextNode.id;
          this.waypointQueue.shift();
          this.blockedTimer = 0;

          if (this.waypointQueue.length === 0) {
            this.onReachedLocalDestination(nextNode, playerRoom, playerPos, allowProfOffice);
          }
        } else {
          this.handleBlockedYieldOrReroute(safeDt, nextNode, sameRoomBlockers);
        }
      } else {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const stepDist = Math.min(dist, this.schedule.walkSpeed * safeDt);
        const bvhToCheck = isInActiveRoom ? activeRoomBvh : null;

        // Check if any player or other NPC is blocking our forward path
        const blocker = this.findNearestForwardBlocker(dirX, dirZ, sameRoomBlockers);

        if (!blocker) {
          // Clear path -> walk straight toward waypoint (still verify final micro-step doesn't clip!)
          const candX = this.position.x + dirX * stepDist;
          const candZ = this.position.z + dirZ * stepDist;
          if (!this.isPositionOverlappingBlocker(candX, candZ, sameRoomBlockers, MIN_ACTOR_SEPARATION)) {
            this.position.x = candX;
            this.position.z = candZ;
            this.targetFacingYaw = Math.atan2(dirX, dirZ);
            moveSpeed = this.schedule.walkSpeed;
            this.blockedTimer = Math.max(0, this.blockedTimer - safeDt * 1.5);
          } else {
            this.handleBlockedYieldOrReroute(safeDt, nextNode, sameRoomBlockers);
          }
        } else {
          // TIER 1: Try smooth lateral sidestep around the blocker!
          const sidestep = this.tryComputeSidestep(
            dirX,
            dirZ,
            stepDist * 0.85,
            blocker,
            sameRoomBlockers,
            bvhToCheck
          );

          if (sidestep) {
            this.position.x = sidestep.x;
            this.position.z = sidestep.z;
            this.targetFacingYaw = Math.atan2(sidestep.moveX, sidestep.moveZ);
            moveSpeed = this.schedule.walkSpeed * 0.85;
            // Slightly decay blockedTimer while making lateral progress, but keep a small counter
            // in case the NPC oscillates against a moving player
            this.blockedTimer += safeDt * 0.25;
            if (this.blockedTimer >= REROUTE_WAIT_THRESHOLD_SEC * 1.6) {
              this.attemptReroute(nextNode, sameRoomBlockers);
            }
          } else {
            // TIER 2 & 3: Too narrow to sidestep -> politely stop & wait, then reroute if still blocked!
            const toBlockerX = blocker.x - this.position.x;
            const toBlockerZ = blocker.z - this.position.z;
            this.targetFacingYaw = Math.atan2(toBlockerX, toBlockerZ);
            this.handleBlockedYieldOrReroute(safeDt, nextNode, sameRoomBlockers);
          }
        }
      }
    } else {
      // Dwelling at activity spot
      this.blockedTimer = 0;
      this.dwellTimer -= safeDt;
      if (this.dwellTimer <= 0) {
        this.pickNextActivity(allowProfOffice);
      }
    }

    // Smooth vertical seat/stand transition & smooth facing rotation
    this.currentY = THREE.MathUtils.lerp(this.currentY, this.targetY, 1 - Math.exp(-10 * safeDt));
    this.position.y = this.currentY;

    let deltaYaw = this.targetFacingYaw - this.facingYaw;
    while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
    while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
    this.facingYaw += deltaYaw * (1 - Math.exp(-10 * safeDt));

    if (isInActiveRoom) {
      this.character.root.position.copy(this.position);
      this.character.root.rotation.y = this.facingYaw;
      this.character.update(safeDt, moveSpeed);
    }
  }

  public dispose(): void {
    const mat = this.labelSprite.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
    this.character.dispose();
  }

  // ---------------------------------------------------------------------------
  // 3-Tier Avoidance Helpers (Sidestep -> Yield -> Reroute)
  // ---------------------------------------------------------------------------

  private findNearestForwardBlocker(
    dirX: number,
    dirZ: number,
    blockers: ReadonlyArray<ActorBlocker>
  ): ActorBlocker | null {
    let best: ActorBlocker | null = null;
    let bestDist = Infinity;

    for (let i = 0; i < blockers.length; i++) {
      const b = blockers[i];
      const bx = b.x - this.position.x;
      const bz = b.z - this.position.z;
      const d = Math.hypot(bx, bz);
      if (d > AVOID_LOOKAHEAD_DIST || d < 0.001) continue;

      const forwardDot = (bx * dirX + bz * dirZ) / d;
      const lateralDist = Math.abs(bx * -dirZ + bz * dirX);

      // Threatening if directly ahead within collision corridor OR very close in front
      if ((forwardDot > 0.2 && lateralDist < MIN_ACTOR_SEPARATION + 0.12) || (d < 1.0 && forwardDot > -0.1)) {
        if (d < bestDist) {
          bestDist = d;
          best = b;
        }
      }
    }
    return best;
  }

  private isPositionOverlappingBlocker(
    x: number,
    z: number,
    blockers: ReadonlyArray<ActorBlocker>,
    minDist: number
  ): boolean {
    const minSq = minDist * minDist;
    for (let i = 0; i < blockers.length; i++) {
      const dx = x - blockers[i].x;
      const dz = z - blockers[i].z;
      if (dx * dx + dz * dz < minSq) return true;
    }
    return false;
  }

  private tryComputeSidestep(
    dirX: number,
    dirZ: number,
    stepDist: number,
    blocker: ActorBlocker,
    allBlockers: ReadonlyArray<ActorBlocker>,
    bvh: MeshBVH | null
  ): { x: number; z: number; moveX: number; moveZ: number } | null {
    // Left perpendicular = (-dirZ, dirX), Right perpendicular = (dirZ, -dirX)
    const bx = blocker.x - this.position.x;
    const bz = blocker.z - this.position.z;
    const blockerOnRight = bx * dirZ + bz * -dirX;

    // Prefer passing on the side OPPOSITE the blocker (right-hand rule when dead center)
    const primarySign = blockerOnRight >= 0 ? -1 : 1; // -1 = left, +1 = right
    const sideOrder = [primarySign, -primarySign];

    // Test angled sidesteps (55 deg forward-side, then 85 deg pure sidestep)
    const angleMixes: Array<[number, number]> = [
      [0.52, 0.85],
      [0.12, 0.99],
    ];

    for (const sign of sideOrder) {
      const perpX = sign * dirZ;
      const perpZ = sign * -dirX;

      for (const [fwdW, sideW] of angleMixes) {
        const mx = dirX * fwdW + perpX * sideW;
        const mz = dirZ * fwdW + perpZ * sideW;
        const mLen = Math.hypot(mx, mz) || 1;
        const nx = mx / mLen;
        const nz = mz / mLen;

        // Look ahead 0.55m for static clearance so we don't sidestep straight into a lab bench!
        const probeX = this.position.x + nx * Math.max(stepDist, 0.52);
        const probeZ = this.position.z + nz * Math.max(stepDist, 0.52);
        if (!isFloorSpotClearOfStatic(bvh, probeX, probeZ, 0.36)) {
          continue;
        }

        const candX = this.position.x + nx * stepDist;
        const candZ = this.position.z + nz * stepDist;
        if (!isFloorSpotClearOfStatic(bvh, candX, candZ, 0.35)) {
          continue;
        }
        if (this.isPositionOverlappingBlocker(candX, candZ, allBlockers, MIN_ACTOR_SEPARATION)) {
          continue;
        }

        return { x: candX, z: candZ, moveX: nx, moveZ: nz };
      }
    }

    return null;
  }

  private handleBlockedYieldOrReroute(
    safeDt: number,
    blockedNode: RoomNavNode,
    sameRoomBlockers: ReadonlyArray<ActorBlocker>
  ): void {
    this.blockedTimer += safeDt;
    if (this.blockedTimer >= REROUTE_WAIT_THRESHOLD_SEC) {
      this.attemptReroute(blockedNode, sameRoomBlockers);
    }
  }

  /**
   * TIER 3: When polite yielding times out, first try BFS rerouting around the blocked node
   * via another aisle; if no alternate route exists, smoothly switch to another reachable activity!
   */
  private attemptReroute(
    blockedNode: RoomNavNode,
    sameRoomBlockers: ReadonlyArray<ActorBlocker>
  ): void {
    this.blockedTimer = 0;
    this.currentNodeId = findNearestNodeId(this.currentRoom, this.position.x, this.position.z);

    // 1. Try finding an alternate path in the current room avoiding `blockedNode.id`
    const finalNodeInRoom = this.waypointQueue[this.waypointQueue.length - 1];
    if (finalNodeInRoom && finalNodeInRoom.id !== blockedNode.id) {
      const altPath = findNodePathInRoom(
        this.currentRoom,
        this.currentNodeId,
        finalNodeInRoom.id,
        blockedNode.id
      );
      if (altPath && altPath.length > 0) {
        this.waypointQueue = altPath;
        this.setStatusText('改道繞行中');
        return;
      }
    }

    // 2. Otherwise pick a fresh reachable activity (preferring one in current room away from the blocker!)
    const localPool = this.schedule.activities.filter(
      (a) =>
        a.room === this.currentRoom &&
        a.nodeId !== blockedNode.id &&
        a.nodeId !== this.currentNodeId
    );

    const candidates = localPool.length > 0
      ? localPool
      : this.schedule.activities.filter((a) => !(a.room === this.currentRoom && a.nodeId === blockedNode.id));

    for (const alt of candidates.sort(() => Math.random() - 0.5)) {
      if (alt.room === this.currentRoom) {
        const node = ROOM_NAV_GRAPHS[this.currentRoom].nodes.find((n) => n.id === alt.nodeId);
        if (node && this.isPositionOverlappingBlocker(node.x, node.z, sameRoomBlockers, 0.85)) {
          continue;
        }
        const path = findNodePathInRoom(
          this.currentRoom,
          this.currentNodeId,
          alt.nodeId,
          blockedNode.id
        );
        if (path && path.length > 0) {
          this.targetActivity = alt;
          this.pendingRooms = [];
          this.waypointQueue = path;
          this.setStatusText(`改道 · ${alt.activityLabel}`);
          return;
        }
      }
    }

    // 3. Fallback: pause briefly right where we are instead of clipping!
    this.waypointQueue = [];
    this.pendingRooms = [];
    this.dwellTimer = 2.0 + Math.random() * 1.5;
    this.setStatusText('禮讓通行中');
  }

  // ---------------------------------------------------------------------------
  // Multi-Room Path Progression
  // ---------------------------------------------------------------------------

  private onReachedLocalDestination(
    node: RoomNavNode,
    playerRoom: ZoneId,
    playerPos: THREE.Vector3,
    allowProfOffice: boolean
  ): void {
    // If we still have rooms to cross, step through the doorway into the next room!
    if (this.pendingRooms.length > 0) {
      const nextRoom = this.pendingRooms[0];
      const hasOfficeKey =
        this.schedule.presetId === 'preset_professor' ||
        this.schedule.presetId === 'preset_senior_xiaoping';
      // Never enter Prof. Jin's office if neither Prof. Jin nor Xiaoping is present!
      if (nextRoom === 'prof_office' && !allowProfOffice && !hasOfficeKey) {
        this.pendingRooms = [];
        this.waypointQueue = [];
        this.pickNextActivity(false);
        return;
      }
      const doorEntry = findDoorNodeLeadingTo(this.currentRoom, nextRoom);

      // Don't pop into the destination doorway right on top of the player!
      if (doorEntry && nextRoom === playerRoom) {
        const distToPlayer = Math.hypot(
          doorEntry.door.targetSpawn.x - playerPos.x,
          doorEntry.door.targetSpawn.z - playerPos.z
        );
        if (distToPlayer < MIN_ACTOR_SEPARATION + 0.15) {
          this.dwellTimer = 1.2;
          this.setStatusText('等待門口通行');
          return;
        }
      }

      this.pendingRooms.shift();
      this.currentRoom = nextRoom;
      this.syncRoomAttire(nextRoom);

      if (doorEntry) {
        this.position.set(doorEntry.door.targetSpawn.x, 0, doorEntry.door.targetSpawn.z);
        this.facingYaw = doorEntry.door.targetSpawn.yaw;
        this.targetFacingYaw = this.facingYaw;
      } else {
        const fallback = ROOM_NAV_GRAPHS[nextRoom].nodes[0];
        this.position.set(fallback.x, 0, fallback.z);
      }
      this.currentY = 0;
      this.targetY = 0;
      this.currentNodeId = findNearestNodeId(nextRoom, this.position.x, this.position.z);

      this.planNextRoomLeg();
      return;
    }

    // Arrived at our target activity spot!
    this.targetFacingYaw = node.lookYaw ?? this.facingYaw;
    this.targetY = node.seated ? -0.06 : 0;
    if (this.targetActivity) {
      this.setStatusText(this.targetActivity.activityLabel);
      const minD = this.targetActivity.minDwellSec;
      const maxD = this.targetActivity.maxDwellSec;
      this.dwellTimer = minD + Math.random() * Math.max(0.5, maxD - minD);
    } else {
      this.dwellTimer = 5.0;
    }
  }

  private pickNextActivity(allowProfOffice: boolean): void {
    const hasOfficeKey =
      this.schedule.presetId === 'preset_professor' ||
      this.schedule.presetId === 'preset_senior_xiaoping';
    const pool = this.schedule.activities.filter(
      (a) =>
        !(a.room === this.currentRoom && a.nodeId === this.currentNodeId) &&
        (allowProfOffice || a.room !== 'prof_office' || hasOfficeKey)
    );
    if (pool.length === 0) {
      this.dwellTimer = 5.0;
      return;
    }

    const totalWeight = pool.reduce((sum, a) => sum + a.weight, 0);
    let r = Math.random() * totalWeight;
    let chosen = pool[0];
    for (const item of pool) {
      r -= item.weight;
      if (r <= 0) {
        chosen = item;
        break;
      }
    }

    this.targetActivity = chosen;
    const roomRoute = findRoomRoute(this.currentRoom, chosen.room);
    this.pendingRooms = roomRoute.slice(1);

    if (chosen.room !== this.currentRoom) {
      const targetRoomName = ROOM_SCENES[chosen.room].name.split(' ')[0];
      this.setStatusText(`前往${targetRoomName}`);
    } else {
      this.setStatusText(`移動中 · ${chosen.activityLabel}`);
    }

    this.planNextRoomLeg();
  }

  private planNextRoomLeg(): void {
    this.currentNodeId = findNearestNodeId(this.currentRoom, this.position.x, this.position.z);

    if (this.pendingRooms.length > 0) {
      const nextRoom = this.pendingRooms[0];
      const doorInfo = findDoorNodeLeadingTo(this.currentRoom, nextRoom);
      if (doorInfo) {
        const path = findNodePathInRoom(this.currentRoom, this.currentNodeId, doorInfo.node.id);
        this.waypointQueue = path ?? [doorInfo.node];
        return;
      }
    }

    if (this.targetActivity && this.targetActivity.room === this.currentRoom) {
      const path = findNodePathInRoom(
        this.currentRoom,
        this.currentNodeId,
        this.targetActivity.nodeId
      );
      if (path) {
        this.waypointQueue = path;
      } else {
        this.waypointQueue = [];
        this.dwellTimer = 3.0;
      }
    }
  }

  private syncRoomAttire(room: ZoneId): void {
    // Nobody wears lab coats or gloves while eating, resting, or napping in the Grad Student Lounge!
    if (room === 'grad_lounge') {
      this.character.setLabCoat(false);
      this.character.setGloves(false);
      return;
    }

    if (this.schedule.strictLabPpe) {
      // Strictly follows biosafety SOP: dons BOTH lab coat & gloves inside lab rooms,
      // and removes both when stepping into Prof. Jin's office, lounge, or the outer corridor!
      const inLabSpace = room === 'main_lab' || room === 'p2_lab' || room === 'freezer_room';
      this.character.setLabCoat(inLabSpace);
      this.character.setGloves(inLabSpace);
      return;
    }

    const inP2 = room === 'p2_lab';
    // Strictly follow user's lab coat rule: Prof. Jin, Ying Senior, Kirby Assistant & Player do not auto-wear coats;
    // all other lab NPCs wear white lab coats in lab rooms.
    this.character.setLabCoat(this.schedule.wearLabCoat);
    this.character.setGloves(inP2 && this.schedule.wearGlovesInP2);
  }

  private setStatusText(status: string): void {
    const formatted = this.isAngryNpc && !status.includes('發怒') ? `正在發怒 · ${status}` : status;
    if (formatted === this.lastStatusText) return;
    this.lastStatusText = formatted;
    const mat = this.labelSprite.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.map = makeNpcLabelTexture(this.schedule.displayName, formatted, this.isAngryNpc);
    mat.needsUpdate = true;
  }
}

/**
 * Manages all autonomous roaming NPCs persistently across standalone room switches.
 * Enforces solid actor-to-actor separation & 3-tier avoidance (sidestep -> yield -> reroute)
 * so neither NPCs nor the player ever pass through each other!
 */
export class NpcDirector {
  private readonly entities: DynamicEntity[] = [];
  private readonly scene: THREE.Scene;
  private activeRoom: ZoneId;

  constructor(scene: THREE.Scene, initialRoom: ZoneId) {
    this.scene = scene;
    this.activeRoom = initialRoom;

    for (const schedule of AUTONOMOUS_NPC_SCHEDULES) {
      const entity = new DynamicEntity(schedule);
      this.entities.push(entity);
    }
    this.syncVisibility();
  }

  public setActiveRoom(roomId: ZoneId): void {
    this.activeRoom = roomId;
    this.syncVisibility();
  }

  /** Returns all currently present NPCs inside the active room (for proximity E interaction). */
  public getVisibleNpcs(): DynamicEntity[] {
    return this.entities.filter((e) => e.isPresent && e.currentRoom === this.activeRoom);
  }

  /** Returns solid cylinder obstacles for all visible present NPCs (consumed by PlayerController). */
  public getVisibleNpcObstacles(): ActorObstacle[] {
    const list: ActorObstacle[] = [];
    for (const e of this.entities) {
      if (e.isPresent && e.currentRoom === this.activeRoom) {
        list.push({ x: e.position.x, z: e.position.z, radius: NPC_BODY_RADIUS });
      }
    }
    return list;
  }

  /** Returns the current room of a present NPC by presetId (returns null if away/off-work/in-class). */
  public getNpcCurrentRoom(presetId: string): ZoneId | null {
    const found = this.entities.find((e) => e.schedule.presetId === presetId);
    return found && found.isPresent ? found.currentRoom : null;
  }

  /** Total number of NPCs currently present in the building across all rooms. */
  public getPresentNpcCount(): number {
    let count = 0;
    for (const e of this.entities) {
      if (e.isPresent) count += 1;
    }
    return count;
  }

  /** Synchronizes initial NPC attendance with LabClock immediately on startup or time skip. */
  public syncPresenceWithClock(
    labClock: LabClock,
    guaranteedBossPresetId: string | null = null
  ): void {
    for (const e of this.entities) {
      const shouldBePresent =
        e.schedule.presetId === guaranteedBossPresetId ||
        labClock.isNpcPresent(e.schedule.presetId);
      e.setPresence(shouldBePresent);
    }
    this.syncVisibility();
  }

  /** Pauses or resumes a specific NPC during dialogue so they don't wander away mid-sentence. */
  public setNpcConversationPaused(
    presetId: string | null,
    faceTargetPos?: THREE.Vector3
  ): void {
    for (const e of this.entities) {
      const match = presetId !== null && e.schedule.presetId === presetId;
      e.setConversationPaused(match, match ? faceTargetPos : undefined);
    }
  }

  /** Returns positions of all visible present NPCs inside the active room (so doors open for them too!). */
  public getVisibleNpcPositions(): THREE.Vector3[] {
    const list: THREE.Vector3[] = [];
    for (const e of this.entities) {
      if (e.isPresent && e.currentRoom === this.activeRoom) {
        list.push(e.position);
      }
    }
    return list;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    activeRoomBvh: MeshBVH,
    labClock: LabClock,
    guaranteedBossPresetId: string | null = null
  ): void {
    const officeOpen = labClock.isOfficeOpen();

    for (const e of this.entities) {
      const isGuaranteedBoss = e.schedule.presetId === guaranteedBossPresetId;
      const shouldBePresent = isGuaranteedBoss || labClock.isNpcPresent(e.schedule.presetId);
      e.setPresence(shouldBePresent);

      const wasVisible = e.character.root.parent === this.scene;
      if (!e.isPresent) {
        if (wasVisible) {
          this.scene.remove(e.character.root);
        }
        continue;
      }

      const inActive = e.currentRoom === this.activeRoom;

      // Gather all same-room blockers (player if in same room + all other present NPCs in same room)
      const blockers: ActorBlocker[] = [];
      if (inActive) {
        blockers.push({
          id: 'player',
          x: playerPos.x,
          z: playerPos.z,
          radius: NPC_BODY_RADIUS,
        });
      }
      for (const other of this.entities) {
        if (other !== e && other.isPresent && other.currentRoom === e.currentRoom) {
          blockers.push({
            id: other.schedule.presetId,
            x: other.position.x,
            z: other.position.z,
            radius: NPC_BODY_RADIUS,
          });
        }
      }

      const loungeBreakLabel = isGuaranteedBoss
        ? null
        : labClock.getNpcLoungeBreakLabel(e.schedule.presetId);
      e.update(
        dt,
        inActive,
        blockers,
        activeRoomBvh,
        this.activeRoom,
        playerPos,
        officeOpen,
        loungeBreakLabel
      );

      const nowInActive = e.isPresent && e.currentRoom === this.activeRoom;
      if (nowInActive && !wasVisible) {
        this.scene.add(e.character.root);
      } else if (!nowInActive && wasVisible) {
        this.scene.remove(e.character.root);
      }
    }

    // Final pairwise anti-clipping guarantee between visible NPCs
    this.resolveVisibleNpcOverlaps(activeRoomBvh);
  }

  public dispose(): void {
    for (const e of this.entities) {
      if (e.character.root.parent === this.scene) {
        this.scene.remove(e.character.root);
      }
      e.dispose();
    }
    this.entities.length = 0;
  }

  private resolveVisibleNpcOverlaps(activeRoomBvh: MeshBVH): void {
    const visible = this.getVisibleNpcs();
    for (let i = 0; i < visible.length; i++) {
      for (let j = i + 1; j < visible.length; j++) {
        const a = visible[i];
        const b = visible[j];
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const distSq = dx * dx + dz * dz;
        if (distSq < MIN_ACTOR_SEPARATION * MIN_ACTOR_SEPARATION) {
          const dist = Math.sqrt(distSq);
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          const push = (MIN_ACTOR_SEPARATION - dist) * 0.5;

          const ax = a.position.x - nx * push;
          const az = a.position.z - nz * push;
          if (!a.isConversationPaused() && isFloorSpotClearOfStatic(activeRoomBvh, ax, az, 0.34)) {
            a.position.x = ax;
            a.position.z = az;
            a.character.root.position.x = ax;
            a.character.root.position.z = az;
          }

          const bx = b.position.x + nx * push;
          const bz = b.position.z + nz * push;
          if (!b.isConversationPaused() && isFloorSpotClearOfStatic(activeRoomBvh, bx, bz, 0.34)) {
            b.position.x = bx;
            b.position.z = bz;
            b.character.root.position.x = bx;
            b.character.root.position.z = bz;
          }
        }
      }
    }
  }

  private syncVisibility(): void {
    for (const e of this.entities) {
      const shouldShow = e.isPresent && e.currentRoom === this.activeRoom;
      const isAttached = e.character.root.parent === this.scene;
      if (shouldShow && !isAttached) {
        this.scene.add(e.character.root);
      } else if (!shouldShow && isAttached) {
        this.scene.remove(e.character.root);
      }
    }
  }
}
