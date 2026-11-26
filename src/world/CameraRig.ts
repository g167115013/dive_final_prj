import * as THREE from 'three';
import type { InputState } from '../core/InputManager';

const MIN_PITCH = 0.24;
const MAX_PITCH = 1.08;
const MIN_DISTANCE = 6.2;
const MAX_DISTANCE = 15.5;
const DEFAULT_DISTANCE = 10.6;
const DEFAULT_PITCH = 0.54;

/**
 * Nintendo-Diorama Third-Person Orbit Follow Camera with BVH Anti-Wall-Clipping Zoom.
 * - Elevated 3/4 miniature framing (distance ~10.6m at 34° FOV) so characters look compact & adorable
 *   and entire diorama rooms read clearly without visual clutter.
 * - Uses only solid opaque room walls for raycast occlusion (never clips on invisible South cutaway boundaries).
 */
export class CameraRig {
  private readonly camera: THREE.PerspectiveCamera;
  private colliderMesh: THREE.Mesh;

  private yaw = 0; // 0 = camera sits South (+Z) looking North (-Z) into the cutaway diorama!
  private pitch = DEFAULT_PITCH;
  private desiredDistance = DEFAULT_DISTANCE;
  private currentDistance = DEFAULT_DISTANCE;

  private readonly focusPoint = new THREE.Vector3();
  private readonly desiredCamPos = new THREE.Vector3();
  private readonly rayOrigin = new THREE.Vector3();
  private readonly rayDir = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();

  constructor(
    camera: THREE.PerspectiveCamera,
    colliderMesh: THREE.Mesh,
    initialTarget: THREE.Vector3,
    initialYaw = 0
  ) {
    this.camera = camera;
    this.colliderMesh = colliderMesh;
    this.yaw = initialYaw;
    this.raycaster.firstHitOnly = true;
    this.snapToRoom(colliderMesh, initialTarget, initialYaw);
  }

  public getYaw(): number {
    return this.yaw;
  }

  public snapToRoom(
    colliderMesh: THREE.Mesh,
    targetPos: THREE.Vector3,
    dioramaYaw = 0
  ): void {
    this.colliderMesh = colliderMesh;
    this.yaw = dioramaYaw;
    this.pitch = DEFAULT_PITCH;
    this.currentDistance = this.desiredDistance;
    this.focusPoint.set(targetPos.x, targetPos.y + 1.1, targetPos.z);
    this.applyImmediate();
  }

  public resetDioramaView(): void {
    this.yaw = 0;
    this.pitch = DEFAULT_PITCH;
    this.desiredDistance = DEFAULT_DISTANCE;
  }

  public update(dt: number, input: InputState, targetPos: THREE.Vector3): void {
    const safeDt = Math.min(dt, 0.05);

    const sensitivity = 0.0052;
    this.yaw -= input.lookDeltaX * sensitivity;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + input.lookDeltaY * sensitivity,
      MIN_PITCH,
      MAX_PITCH
    );
    this.desiredDistance = THREE.MathUtils.clamp(
      this.desiredDistance + input.zoomDelta * 1.1,
      MIN_DISTANCE,
      MAX_DISTANCE
    );

    const followRate = 1 - Math.exp(-10 * safeDt);
    this.focusPoint.x = THREE.MathUtils.lerp(this.focusPoint.x, targetPos.x, followRate);
    this.focusPoint.y = THREE.MathUtils.lerp(this.focusPoint.y, targetPos.y + 1.1, followRate);
    this.focusPoint.z = THREE.MathUtils.lerp(this.focusPoint.z, targetPos.z, followRate);

    const horiz = Math.cos(this.pitch) * this.desiredDistance;
    const vert = Math.sin(this.pitch) * this.desiredDistance;
    const offsetX = Math.sin(this.yaw) * horiz;
    const offsetZ = Math.cos(this.yaw) * horiz;

    this.desiredCamPos.set(
      this.focusPoint.x + offsetX,
      this.focusPoint.y + vert,
      this.focusPoint.z + offsetZ
    );

    // BVH raycast only against solid opaque walls (never invisible cutaway boundaries!)
    this.rayOrigin.copy(this.focusPoint);
    this.rayDir.subVectors(this.desiredCamPos, this.rayOrigin);
    const fullDist = this.rayDir.length();

    let safeDistance = this.desiredDistance;
    if (fullDist > 0.01) {
      this.rayDir.divideScalar(fullDist);
      this.raycaster.set(this.rayOrigin, this.rayDir);
      this.raycaster.near = 0.2;
      this.raycaster.far = fullDist;

      const hits = this.raycaster.intersectObject(this.colliderMesh, false);
      if (hits.length > 0) {
        safeDistance = Math.max(2.4, hits[0].distance - 0.4);
      }
    }

    const pullRate = safeDistance < this.currentDistance ? 20 : 8;
    this.currentDistance = THREE.MathUtils.lerp(
      this.currentDistance,
      safeDistance,
      1 - Math.exp(-pullRate * safeDt)
    );

    const clampedHoriz = Math.cos(this.pitch) * this.currentDistance;
    const clampedVert = Math.sin(this.pitch) * this.currentDistance;
    this.camera.position.set(
      this.focusPoint.x + Math.sin(this.yaw) * clampedHoriz,
      Math.max(1.2, this.focusPoint.y + clampedVert),
      this.focusPoint.z + Math.cos(this.yaw) * clampedHoriz
    );
    this.camera.lookAt(this.focusPoint);
  }

  private applyImmediate(): void {
    const horiz = Math.cos(this.pitch) * this.currentDistance;
    const vert = Math.sin(this.pitch) * this.currentDistance;
    this.camera.position.set(
      this.focusPoint.x + Math.sin(this.yaw) * horiz,
      Math.max(1.2, this.focusPoint.y + vert),
      this.focusPoint.z + Math.cos(this.yaw) * horiz
    );
    this.camera.lookAt(this.focusPoint);
  }
}
