import * as THREE from 'three';
import type { MeshBVH } from 'three-mesh-bvh';
import type { InputState } from '../core/InputManager';
import type { LabCharacter } from './LabCharacter';

const WALK_SPEED = 3.1;
const RUN_SPEED = 5.2;
const JUMP_VELOCITY = 5.4;
const GRAVITY = -16.5;

/** Standard character capsule dimensions per SPEC.md §5.1 */
const CAPSULE_RADIUS = 0.35;
const CAPSULE_HEIGHT = 1.65;
const ACTOR_COLLISION_RADIUS = 0.4;

export interface ActorObstacle {
  x: number;
  z: number;
  radius: number;
}

/**
 * Third-person Player Controller with three-mesh-bvh capsule collision & smooth wall sliding.
 * Supports seamless room-scene swaps via setRoomCollider().
 * Strictly reads InputState from InputManager (AGENTS.md §3.2) and drives locked LabCharacter via public API.
 */
export class PlayerController {
  public readonly character: LabCharacter;
  public readonly position = new THREE.Vector3();

  private bvh: MeshBVH;
  private readonly velocity = new THREE.Vector3();
  private facingYaw = Math.PI;
  private isGrounded = false;
  private currentHorizontalSpeed = 0;

  private readonly tempBox = new THREE.Box3();
  private readonly tempSegment = new THREE.Line3();
  private readonly tempVec = new THREE.Vector3();
  private readonly tempVec2 = new THREE.Vector3();
  private readonly triPoint = new THREE.Vector3();
  private readonly capsulePoint = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();

  constructor(
    character: LabCharacter,
    bvh: MeshBVH,
    spawn: { x: number; y: number; z: number; yaw: number }
  ) {
    this.character = character;
    this.bvh = bvh;
    this.teleport(spawn.x, spawn.y, spawn.z, spawn.yaw);
  }

  public setRoomContext(bvh: MeshBVH, spawn: { x: number; z: number; yaw: number }): void {
    this.bvh = bvh;
    this.teleport(spawn.x, 0, spawn.z, spawn.yaw);
  }

  public teleport(x: number, y: number, z: number, yaw: number): void {
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.facingYaw = yaw;
    this.currentHorizontalSpeed = 0;
    this.isGrounded = true;
    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.facingYaw;
  }

  public getFacingYaw(): number {
    return this.facingYaw;
  }

  public getHorizontalSpeed(): number {
    return this.currentHorizontalSpeed;
  }

  public getIsGrounded(): boolean {
    return this.isGrounded;
  }

  public update(
    dt: number,
    input: InputState,
    cameraYaw: number,
    actorObstacles: ReadonlyArray<ActorObstacle> = []
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const prevX = this.position.x;
    const prevZ = this.position.z;

    const inputMag = Math.hypot(input.moveX, input.moveY);
    const maxSpeed = input.sprint ? RUN_SPEED : WALK_SPEED;

    if (inputMag > 0.04) {
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      this.moveDir.set(
        forwardX * input.moveY + rightX * input.moveX,
        0,
        forwardZ * input.moveY + rightZ * input.moveX
      );
      if (this.moveDir.lengthSq() > 0.0001) {
        this.moveDir.normalize();
      }

      const targetSpeed = maxSpeed * Math.min(1, inputMag);
      const accel = 1 - Math.exp(-14 * safeDt);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, this.moveDir.x * targetSpeed, accel);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, this.moveDir.z * targetSpeed, accel);

      const targetYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
      let deltaYaw = targetYaw - this.facingYaw;
      while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
      while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;
      this.facingYaw += deltaYaw * (1 - Math.exp(-13 * safeDt));
    } else {
      const friction = 1 - Math.exp(-16 * safeDt);
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, friction);
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, friction);
    }

    if (input.jumpPressed && this.isGrounded) {
      this.velocity.y = JUMP_VELOCITY;
      this.isGrounded = false;
    }
    this.velocity.y += GRAVITY * safeDt;
    if (this.velocity.y < -18) this.velocity.y = -18;

    const subSteps = 3;
    const subDt = safeDt / subSteps;
    let landedThisFrame = false;

    for (let s = 0; s < subSteps; s++) {
      this.position.addScaledVector(this.velocity, subDt);
      if (this.resolveCapsuleCollision()) {
        landedThisFrame = true;
      }
      if (actorObstacles.length > 0 && this.resolveActorCollisions(actorObstacles)) {
        // Re-clamp against static walls/benches so an NPC never pushes player into furniture
        if (this.resolveCapsuleCollision()) {
          landedThisFrame = true;
        }
      }
    }

    if (this.position.y < 0) {
      this.position.y = 0;
      if (this.velocity.y < 0) this.velocity.y = 0;
      landedThisFrame = true;
    }

    this.isGrounded = landedThisFrame;
    const actualDispSpeed =
      safeDt > 0.0001 ? Math.hypot(this.position.x - prevX, this.position.z - prevZ) / safeDt : 0;
    this.currentHorizontalSpeed = Math.min(
      Math.hypot(this.velocity.x, this.velocity.z),
      actualDispSpeed
    );

    this.character.root.position.copy(this.position);
    this.character.root.rotation.y = this.facingYaw;
    this.character.update(safeDt, this.currentHorizontalSpeed);
  }

  /**
   * Solid horizontal cylinder-vs-cylinder separation against visible NPCs so the player
   * slides naturally around NPCs and can NEVER pass through them.
   */
  private resolveActorCollisions(obstacles: ReadonlyArray<ActorObstacle>): boolean {
    let collided = false;
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      const dx = this.position.x - obs.x;
      const dz = this.position.z - obs.z;
      const minDist = ACTOR_COLLISION_RADIUS + obs.radius;
      const distSq = dx * dx + dz * dz;

      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        let nx: number;
        let nz: number;
        if (dist > 1e-4) {
          nx = dx / dist;
          nz = dz / dist;
        } else {
          // Fallback pushout direction if centers coincide
          nx = Math.sin(this.facingYaw + Math.PI);
          nz = Math.cos(this.facingYaw + Math.PI);
        }

        const overlap = minDist - dist;
        this.position.x += nx * overlap;
        this.position.z += nz * overlap;

        // Strip inward velocity component while preserving tangential wall-slide
        const inward = this.velocity.x * nx + this.velocity.z * nz;
        if (inward < 0) {
          this.velocity.x -= inward * nx;
          this.velocity.z -= inward * nz;
        }
        collided = true;
      }
    }
    return collided;
  }

  private resolveCapsuleCollision(): boolean {
    const segStartY = this.position.y + CAPSULE_RADIUS;
    const segEndY = this.position.y + CAPSULE_HEIGHT - CAPSULE_RADIUS;
    this.tempSegment.start.set(this.position.x, segStartY, this.position.z);
    this.tempSegment.end.set(this.position.x, segEndY, this.position.z);

    this.tempBox.makeEmpty();
    this.tempBox.expandByPoint(this.tempSegment.start);
    this.tempBox.expandByPoint(this.tempSegment.end);
    this.tempBox.min.addScalar(-CAPSULE_RADIUS);
    this.tempBox.max.addScalar(CAPSULE_RADIUS);

    const startPosY = this.position.y;
    let grounded = false;

    this.bvh.shapecast({
      intersectsBounds: (box) => box.intersectsBox(this.tempBox),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(
          this.tempSegment,
          this.triPoint,
          this.capsulePoint
        );
        if (dist < CAPSULE_RADIUS) {
          const depth = CAPSULE_RADIUS - dist;
          this.tempVec.subVectors(this.capsulePoint, this.triPoint);
          if (this.tempVec.lengthSq() < 1e-10) {
            tri.getNormal(this.tempVec);
          } else {
            this.tempVec.normalize();
          }

          this.tempVec2.copy(this.tempVec).multiplyScalar(depth);
          this.tempSegment.start.add(this.tempVec2);
          this.tempSegment.end.add(this.tempVec2);

          if (this.tempVec.y > 0.55) {
            grounded = true;
            if (this.velocity.y < 0) this.velocity.y = 0;
          }
        }
      },
    });

    this.position.x = this.tempSegment.start.x;
    this.position.y = this.tempSegment.start.y - CAPSULE_RADIUS;
    this.position.z = this.tempSegment.start.z;

    if (this.position.y > startPosY + 0.001 && this.velocity.y <= 0) {
      grounded = true;
    }
    return grounded;
  }
}
