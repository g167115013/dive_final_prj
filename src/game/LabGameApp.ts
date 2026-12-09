import * as THREE from 'three';
import { AudioManager } from '../core/AudioManager';
import { Engine } from '../core/Engine';
import { EventBus, type GameEvents } from '../core/EventBus';
import { InputManager } from '../core/InputManager';
import { SaveManager } from '../core/SaveManager';
import type { CharacterConfig } from '../data/characterRoster';
import { getCheekyPpeQuestion } from '../data/npcDialogues';
import {
  QUEST_LEVELS,
  getNpcCasualDialogue,
  type QuestLevelConfig,
} from '../data/quests';
import {
  LAB_SOP_STATIONS,
  ROOM_SCENES,
  WORLD_CONSTANTS,
  type DoorPortalConfig,
  type LabSopStationConfig,
  type ZoneId,
} from '../data/worldConfig';
import { LabClock } from '../systems/LabClock';
import { QuestSystem } from '../systems/QuestSystem';
import { CharacterCustomizerModal } from '../ui/CharacterCustomizerModal';
import { StoryModal } from '../ui/StoryModal';
import { CameraRig } from '../world/CameraRig';
import { DynamicEntity, NpcDirector } from '../world/DynamicEntity';
import { LabCharacter } from '../world/LabCharacter';
import { PlayerController } from '../world/PlayerController';
import { WorldLoader, type LoadedRoom } from '../world/WorldLoader';

function makePlayerNameplateTexture(nickname: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 68;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = 18;
    ctx.beginPath();
    ctx.moveTo(r + 6, 8);
    ctx.lineTo(314 - r, 8);
    ctx.quadraticCurveTo(314, 8, 314, 8 + r);
    ctx.lineTo(314, 60 - r);
    ctx.quadraticCurveTo(314, 60, 314 - r, 60);
    ctx.lineTo(r + 6, 60);
    ctx.quadraticCurveTo(6, 60, 6, 60 - r);
    ctx.lineTo(6, 8 + r);
    ctx.quadraticCurveTo(6, 8, r + 6, 8);
    ctx.closePath();

    ctx.fillStyle = 'rgba(6, 78, 59, 0.88)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#34d399';
    ctx.stroke();

    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 28px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(nickname, 160, 44);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Red warning triangle with a bright gold exclamation mark (!) floating above the player's head
 * whenever they are in the lab before finishing Wash -> Lab Coat -> Gloves (and before being scolded).
 */
function makePpeWarningTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 160, 160);

    // Outer white halo for crisp contrast against bright lab walls
    ctx.beginPath();
    ctx.moveTo(80, 14);
    ctx.lineTo(146, 136);
    ctx.lineTo(14, 136);
    ctx.closePath();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 18;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Bold crimson red triangle fill + dark red border
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#991b1b';
    ctx.stroke();

    // Bright gold exclamation mark (!)
    ctx.fillStyle = '#fde047';
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 3;

    // Upper bar of '!'
    ctx.beginPath();
    ctx.roundRect(72, 48, 16, 46, 7);
    ctx.fill();
    ctx.stroke();

    // Bottom dot of '!'
    ctx.beginPath();
    ctx.arc(80, 113, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTrashDutyMarkerTexture(text: string, bgColor: string, borderColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 84;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const r = 20;
    ctx.beginPath();
    ctx.moveTo(r + 6, 8);
    ctx.lineTo(250 - r, 8);
    ctx.quadraticCurveTo(250, 8, 250, 8 + r);
    ctx.lineTo(250, 76 - r);
    ctx.quadraticCurveTo(250, 76, 250 - r, 76);
    ctx.lineTo(r + 6, 76);
    ctx.quadraticCurveTo(6, 76, 6, 76 - r);
    ctx.lineTo(6, 8 + r);
    ctx.quadraticCurveTo(6, 8, r + 6, 8);
    ctx.closePath();

    ctx.fillStyle = bgColor;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = borderColor;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 43);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function headingToCompass(deg: number): string {
  const dirs = ['N 北', 'NE 東北', 'E 東', 'SE 東南', 'S 南', 'SW 西南', 'W 西', 'NW 西北'];
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  return dirs[idx];
}

function sanityToneClass(sanity: number): string {
  if (sanity <= 25) return 'danger';
  if (sanity <= 50) return 'warn';
  return 'healthy';
}

/**
 * 《微累人生》(Life in Microbiology Lab) 3D Interactive Game Application:
 * - Standalone per-room Nintendo miniature dioramas with door gating (Stage 1 / Stage 2 exams)
 * - Autonomous multi-room roaming NPCs; main quests strictly require encountering the right NPC in the right room
 * - Global PI Approval (0 -> 100) & Sanity / 肝指數 (100 -> 0), Bad Ending + "喝罐蠻牛重新挑戰" (Sanity=50),
 *   Stage 1 -> 2 "週末睡了兩天" full heal, and 《獨立操作許可證》 victory ending
 * - Strictly updates DOM HUD via EventBus (zero DOM access inside requestAnimationFrame).
 */
export class LabGameApp {
  private readonly eventBus = new EventBus<GameEvents>();
  private readonly engine: Engine;
  private readonly audioManager = new AudioManager();
  private readonly inputManager: InputManager;
  private readonly playerController: PlayerController;
  private readonly cameraRig: CameraRig;
  private readonly playerCharacter: LabCharacter;
  private readonly npcDirector: NpcDirector;
  private readonly questSystem = new QuestSystem();
  private readonly labClock: LabClock;
  private readonly customizerModal: CharacterCustomizerModal;
  private readonly storyModal: StoryModal;
  private readonly playerNameSprite: THREE.Sprite;
  private readonly ppeWarningSprite: THREE.Sprite;
  private readonly trashDutyMarkerGroup = new THREE.Group();
  private readonly trashDutyMarkers: Array<{
    station: LabSopStationConfig;
    sprite: THREE.Sprite;
    baseY: number;
  }> = [];

  private currentRoom: LoadedRoom;
  private isTransitioning = false;
  private portalCooldown = 0.6;
  private telemetryElapsed = 0;
  private lastHintLabel = '';
  private lastInteractKey = '';
  private lastClockKey = '';
  private lastSavedClockMinute = -1;
  private lastBubbleX = -9999;
  private lastBubbleY = -9999;
  private readonly tmpHeadVec = new THREE.Vector3();
  private readonly tmpViewportSize = new THREE.Vector2();
  private nearbyNpc: DynamicEntity | null = null;
  private nearbyStation: LabSopStationConfig | null = null;
  private labEntryGraceTimer = 20.0;
  private hasBeenScoldedThisLabVisit = false;
  private wangInterrogateCooldown = 3.0;
  private wangWasClose = false;
  private readonly npcScoldTracker = new Map<string, { inRange: boolean; cooldown: number }>();
  private readonly loungeRemindedNpcs = new Set<string>();
  private loungeRemindCooldown = 0;
  private transitionTimerId: number | null = null;
  private toastTimerId: number | null = null;
  private dutyOverdueTimerId: number | null = null;
  private dutyOverdueActive = false;

  // Cached DOM references (updated exclusively via EventBus listeners)
  private zoneNameEl!: HTMLElement;
  private zoneSubEl!: HTMLElement;
  private zoneDotEl!: HTMLElement;
  private clockBadgeEl!: HTMLElement;
  private playerBadgeEl!: HTMLElement;
  private ppeWashBadgeEl!: HTMLElement;
  private ppeCoatBadgeEl!: HTMLElement;
  private ppeGloveBadgeEl!: HTMLElement;
  private approvalValEl!: HTMLElement;
  private approvalBarEl!: HTMLElement;
  private sanityValEl!: HTMLElement;
  private sanityBarEl!: HTMLElement;
  private topQuestBannerEl!: HTMLElement;
  private mondayDutyBannerEl!: HTMLElement;
  private compassEl!: HTMLElement;
  private metricsEl!: HTMLElement;
  private touchLayerEl!: HTMLElement;
  private fadeOverlayEl!: HTMLElement;
  private fadeLabelEl!: HTMLElement;
  private portalHintEl!: HTMLElement;
  private interactBtnEl!: HTMLButtonElement;
  private toastEl!: HTMLElement;

  constructor(
    canvas: HTMLCanvasElement,
    overlayContainer: HTMLElement,
    onSwitchToSandbox: () => void
  ) {
    this.engine = new Engine(canvas, this.eventBus);

    // 1. Load initial room based on saved progress (stay in corridor until Stage 1 Quiz passed)
    const progress = this.questSystem.getState();
    const startRoom: ZoneId = progress.stage1QuizPassed ? 'main_lab' : WORLD_CONSTANTS.initialRoom;
    const startSpawn = progress.stage1QuizPassed
      ? { x: 0, z: 3.45, yaw: Math.PI }
      : WORLD_CONSTANTS.initialSpawn;

    this.currentRoom = WorldLoader.buildRoomScene(startRoom);
    this.engine.scene.add(this.currentRoom.root);
    this.engine.setBackdropColor(this.currentRoom.config.backdropColor);

    // 2. Spawn persistent autonomous multi-room NPCs & initialize lab clock from saved progress
    this.labClock = new LabClock(progress.clockDay, progress.clockMinute);
    this.npcDirector = new NpcDirector(this.engine.scene, startRoom);
    this.npcDirector.syncPresenceWithClock(
      this.labClock,
      this.questSystem.getGuaranteedQuestBossPresetId()
    );

    const savedProfile = SaveManager.loadPlayerProfile();
    const initialProfile: CharacterConfig = {
      ...(savedProfile ?? SaveManager.createDefaultProfile()),
      hasLabCoat: progress.hasLabCoat,
      hasGloves: progress.hasGloves,
    };

    this.playerCharacter = new LabCharacter(initialProfile);
    this.playerCharacter.root.name = 'PLAYER_ROOT';
    this.engine.scene.add(this.playerCharacter.root);

    // Floating nickname nameplate above player head
    this.playerNameSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makePlayerNameplateTexture(initialProfile.name),
        transparent: true,
      })
    );
    this.playerNameSprite.scale.set(1.3, 0.28, 1);
    this.playerNameSprite.position.set(0, 2.02, 0);
    this.playerCharacter.root.add(this.playerNameSprite);

    // Blinking red-triangle gold-exclamation warning icon above player head when lab PPE is incomplete
    this.ppeWarningSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: makePpeWarningTexture(),
        transparent: true,
        depthTest: false,
      })
    );
    this.ppeWarningSprite.scale.set(0.52, 0.52, 1);
    this.ppeWarningSprite.position.set(0, 2.48, 0);
    this.ppeWarningSprite.renderOrder = 10;
    this.ppeWarningSprite.visible = false;
    this.playerCharacter.root.add(this.ppeWarningSprite);

    // Floating 3D markers above bench mini trash bins & big trash bins during Monday Trash Duty
    this.trashDutyMarkerGroup.name = 'DECO_MondayTrashDutyMarkers';
    for (const st of LAB_SOP_STATIONS) {
      if (st.kind !== 'mini_trash' && st.kind !== 'big_trash') continue;
      const isMini = st.kind === 'mini_trash';
      const tex = makeTrashDutyMarkerTexture(
        isMini ? '🗑️ 收小垃圾' : '♻️ 倒進大桶',
        isMini ? 'rgba(146, 64, 14, 0.92)' : 'rgba(6, 95, 70, 0.92)',
        isMini ? '#fbbf24' : '#34d399'
      );
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: tex, transparent: true })
      );
      sp.scale.set(1.22, 0.4, 1);
      const baseY = isMini ? 1.56 : 1.38;
      sp.position.set(st.x, baseY, st.z);
      sp.visible = false;
      this.trashDutyMarkerGroup.add(sp);
      this.trashDutyMarkers.push({ station: st, sprite: sp, baseY });
    }
    this.engine.scene.add(this.trashDutyMarkerGroup);

    // 3. Build HUD, modals & fade curtain BEFORE InputManager
    this.customizerModal = new CharacterCustomizerModal(document.body);
    this.storyModal = new StoryModal(document.body);
    this.buildGameHud(overlayContainer, onSwitchToSandbox);
    this.bindEventBusToHud();

    // 4. Unified input abstraction layer (desktop + mobile joystick + E interact)
    this.inputManager = new InputManager(canvas, this.touchLayerEl);

    // 5. Controller & Miniature Diorama CameraRig
    this.playerController = new PlayerController(
      this.playerCharacter,
      this.currentRoom.playerBvh,
      { x: startSpawn.x, y: 0, z: startSpawn.z, yaw: startSpawn.yaw }
    );
    this.cameraRig = new CameraRig(
      this.engine.camera,
      this.currentRoom.cameraColliderMesh,
      this.playerController.position,
      0
    );

    this.emitActiveRoomHeader();
    this.emitPlayerProfile(initialProfile);
    this.emitGameProgress();
    this.emitClockUpdate(true);
    this.audioManager.setFloorType(
      this.currentRoom.config.floorPattern === 'wood' ? 'wood' : 'tile'
    );

    // Onboarding flow:
    // - No saved profile -> mandatory 3D character creator first, then immediately prompt Stage 1 Quiz!
    // - Existing profile but Stage 1 Quiz not passed yet -> immediately prompt Stage 1 Quiz!
    if (!savedProfile) {
      this.openPlayerCustomizer(true);
    } else if (!progress.stage1QuizPassed) {
      this.promptStage1OnboardingExam();
    }

    // 6. Fixed per-frame simulation loop (3D + EventBus only — zero DOM access!)
    this.engine.onUpdate((dt, elapsed) => {
      const input = this.inputManager.pollState();
      const wasGrounded = this.playerController.getIsGrounded();
      const npcObstacles = this.npcDirector.getVisibleNpcObstacles();
      this.playerController.update(dt, input, this.cameraRig.getYaw(), npcObstacles);
      if (input.jumpPressed && wasGrounded) {
        this.audioManager.playJump();
      }
      this.audioManager.updateFootsteps(
        dt,
        this.playerController.getHorizontalSpeed(),
        this.playerController.getIsGrounded()
      );
      const modalOpen = this.isAnyModalOpen();
      this.labClock.update(dt, this.isTransitioning || modalOpen);
      this.cameraRig.update(dt, input, this.playerController.position);
      this.npcDirector.update(
        dt,
        this.playerController.position,
        this.currentRoom.playerBvh,
        this.labClock,
        this.questSystem.getGuaranteedQuestBossPresetId()
      );
      this.emitClockUpdate(false);

      const actorPositions = [
        this.playerController.position,
        ...this.npcDirector.getVisibleNpcPositions(),
      ];
      this.currentRoom.update(dt, elapsed, actorPositions);

      if (this.portalCooldown > 0) {
        this.portalCooldown = Math.max(0, this.portalCooldown - dt);
      }

      this.updatePpeWarningIcon(elapsed);
      this.updateTrashDutyMarkers(elapsed);
      if (!this.isTransitioning && !modalOpen) {
        if (this.labEntryGraceTimer > 0) {
          this.labEntryGraceTimer = Math.max(0, this.labEntryGraceTimer - dt);
        }
        this.checkDoorPortals();
        this.checkNearbyInteractables();
        this.checkNpcPpeScolding(dt);
        this.checkLoungePpeReminder(dt);
        this.checkTeacherWangCorridorPatrol(dt);
        if (input.interactPressed) {
          this.triggerCurrentInteraction();
        }
      }

      this.telemetryElapsed += dt;
      if (this.telemetryElapsed >= 0.12) {
        this.telemetryElapsed = 0;
        const pos = this.playerController.position;
        const headingDeg = ((-this.cameraRig.getYaw() * 180) / Math.PI) % 360;
        this.eventBus.emit('player:telemetry', {
          x: pos.x,
          y: pos.y,
          z: pos.z,
          headingDeg,
          speed: this.playerController.getHorizontalSpeed(),
          isGrounded: this.playerController.getIsGrounded(),
          hasLabCoat: this.playerCharacter.getConfig().hasLabCoat,
        });
      }
    });

    this.engine.start();
  }

  public dispose(): void {
    if (this.transitionTimerId !== null) {
      window.clearTimeout(this.transitionTimerId);
    }
    if (this.toastTimerId !== null) {
      window.clearTimeout(this.toastTimerId);
    }
    if (this.dutyOverdueTimerId !== null) {
      window.clearTimeout(this.dutyOverdueTimerId);
    }
    this.customizerModal.close();
    this.storyModal.close();
    const spriteMat = this.playerNameSprite.material as THREE.SpriteMaterial;
    spriteMat.map?.dispose();
    spriteMat.dispose();
    const warnMat = this.ppeWarningSprite.material as THREE.SpriteMaterial;
    warnMat.map?.dispose();
    warnMat.dispose();
    for (const m of this.trashDutyMarkers) {
      const mat = m.sprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.engine.scene.remove(this.trashDutyMarkerGroup);
    this.engine.dispose();
    this.audioManager.dispose();
    this.inputManager.dispose();
    this.npcDirector.dispose();
    this.playerCharacter.dispose();
    this.currentRoom.dispose();
    this.eventBus.clear();
  }

  private isAnyModalOpen(): boolean {
    return this.customizerModal.isOpen() || this.storyModal.isOpen();
  }

  // ---------------------------------------------------------------------------
  // Door Portals & Stage 1 / Stage 2 Qualification Gating
  // ---------------------------------------------------------------------------

  private checkDoorPortals(): void {
    const pos = this.playerController.position;
    let nearbyLabel = '';
    let isLockedHint = false;

    const officeClosedMsg = this.labClock.getOfficeClosedMessage();

    for (const door of this.currentRoom.doors) {
      const dist = Math.hypot(pos.x - door.triggerX, pos.z - door.triggerZ);
      const access = this.questSystem.evaluateDoorAccess(door, officeClosedMsg);

      if (dist < door.triggerRadius + 0.95) {
        if (access.allowed) {
          nearbyLabel = `🚪 繼續向前走入：${door.label}`;
          isLockedHint = false;
        } else if (access.reason === 'stage1_quiz_required') {
          nearbyLabel = `📝 走近參加：Stage 1 資格小考（解鎖主實驗室）`;
          isLockedHint = true;
        } else if (access.reason === 'stage2_quiz_required') {
          nearbyLabel = `🔒 尚未通過 P2 實驗室考核（走近參加考核解鎖）`;
          isLockedHint = true;
        } else if (access.reason === 'enrollment_restricted' || access.reason === 'prof_office_locked') {
          nearbyLabel = access.message;
          isLockedHint = true;
        } else {
          nearbyLabel = `🔒 尚未通過 P2 實驗室考核，不能進入（請先完成 Stage 1）`;
          isLockedHint = true;
        }
      }

      if (this.portalCooldown <= 0 && dist <= door.triggerRadius) {
        // Require intentional entry (actually moving AND facing toward the door) so standing still
        // after spawning or brushing past a doorway NEVER causes a ping-pong bounce!
        const yaw = this.playerController.getFacingYaw();
        const facingDot =
          door.side === 'north'
            ? -Math.cos(yaw)
            : door.side === 'south'
              ? Math.cos(yaw)
              : door.side === 'east'
                ? Math.sin(yaw)
                : -Math.sin(yaw);
        const isMovingIntoDoor =
          this.playerController.getHorizontalSpeed() > 0.15 && facingDot >= 0.42;
        if (!isMovingIntoDoor) {
          continue;
        }

        if (access.allowed) {
          // For Main Lab -> Corridor exit: require player to be squarely at the South doorway
          // AND facing outward (+Z, cos(yaw) >= 0.72) so walking past the exit NEVER misfires!
          if (door.id === 'door_lab_to_corridor') {
            const atDoorwayThreshold =
              Math.abs(pos.x - door.x) <= 0.72 && pos.z >= door.z - 0.56;
            const facingOutwardSouth = Math.cos(yaw) >= 0.72;
            if (!atDoorwayThreshold || !facingOutwardSouth) {
              continue;
            }
            this.portalCooldown = 1.1;
            this.nudgePlayerAwayFromDoor(door);
            this.clearProximityHints();
            this.inputManager.setInputLocked(true);
            this.storyModal.openExitConfirmPrompt({
              onConfirm: () => {
                this.transitionToRoom(door);
              },
              onCancel: () => {
                this.inputManager.setInputLocked(false);
              },
            });
            return;
          }
          this.transitionToRoom(door);
          return;
        }

        // Gated door behavior!
        this.audioManager.playLocked();
        this.portalCooldown = 1.25;
        this.nudgePlayerAwayFromDoor(door);

        if (access.reason === 'enrollment_restricted' || access.reason === 'prof_office_locked') {
          this.emitToast(access.message, 'warn');
        } else if (access.reason === 'stage1_incomplete') {
          this.inputManager.setInputLocked(true);
          const curr = this.questSystem.getCurrentLevel();
          this.storyModal.openP2BlockedNotice({
            canTakeExamNow: false,
            currentStepLabel: curr ? `${curr.code}（${curr.objectiveText}）` : 'Stage 1',
            onClose: () => {
              this.inputManager.setInputLocked(false);
            },
          });
        } else if (access.reason === 'stage2_quiz_required') {
          this.inputManager.setInputLocked(true);
          this.storyModal.openP2BlockedNotice({
            canTakeExamNow: true,
            currentStepLabel: access.level.code,
            onStartExam: () => {
              this.launchQuestChallenge(access.level, door);
            },
            onClose: () => {
              this.inputManager.setInputLocked(false);
            },
          });
        } else {
          this.launchQuestChallenge(access.level, door);
        }
        return;
      }
    }

    if (nearbyLabel !== this.lastHintLabel) {
      this.lastHintLabel = nearbyLabel;
      this.eventBus.emit('portal:hint', {
        visible: nearbyLabel.length > 0,
        label: nearbyLabel,
        locked: isLockedHint,
      });
    }
  }

  /** Gently nudges the player ~0.85m inward from a locked doorway so closing an exam won't re-trigger immediately. */
  private nudgePlayerAwayFromDoor(door: DoorPortalConfig): void {
    const pos = this.playerController.position;
    let nx = pos.x;
    let nz = pos.z;
    if (door.side === 'north') nz = Math.max(pos.z, door.triggerZ + 0.95);
    else if (door.side === 'south') nz = Math.min(pos.z, door.triggerZ - 0.95);
    else if (door.side === 'west') nx = Math.max(pos.x, door.triggerX + 0.95);
    else if (door.side === 'east') nx = Math.min(pos.x, door.triggerX - 0.95);
    this.playerController.position.set(nx, pos.y, nz);
    this.playerCharacter.root.position.set(nx, pos.y, nz);
  }

  private transitionToRoom(door: DoorPortalConfig): void {
    const enteringLabFromCorridor = door.id === 'door_corridor_to_lab';
    const exitingLabToCorridor = door.id === 'door_lab_to_corridor';

    this.performRoomSwitch(door.targetRoom, door.targetSpawn, () => {
      if (enteringLabFromCorridor) {
        if (this.questSystem.isPpeRulesActive()) {
          this.questSystem.onEnteredMainLabFromCorridor();
          this.labEntryGraceTimer = 20.0;
          this.hasBeenScoldedThisLabVisit = false;
          this.emitGameProgress();
          if (this.questSystem.isMissingLabPpe()) {
            this.emitToast(
              '🧼 進實驗室 SOP（20 秒內完成）：① 洗手 → ② 穿實驗衣（西南側衣架）→ ③ 戴手套（手套站）！',
              'info'
            );
          }
        } else {
          this.emitGameProgress();
          this.emitToast(
            '📌 你尚未取得實驗室成員資格，目前只能直走前往前方【金教授辦公室】面談！',
            'info'
          );
        }
      } else if (exitingLabToCorridor) {
        // If just accepted by Prof. Jin, exiting to corridor activates full lab membership for the NEXT entry!
        if (this.questSystem.activateMembershipOnCorridorExit()) {
          this.audioManager.playLevelUp();
          this.emitGameProgress();
          this.emitToast(
            '🎉 實驗室成員報到完成！下一次走進主實驗室起，正式啟用【洗手 → 穿實驗衣 → 戴手套】與違規扣分規則！',
            'success'
          );
          return;
        }

        const result = this.questSystem.evaluateCorridorExitPenalty();
        this.emitGameProgress();
        if (result.violated) {
          this.audioManager.playWrong();
          const reasons = result.missingItems.join('、');
          this.emitToast(
            `⚠️ 離開實驗室違規：因為「${reasons}」，肝指數 -${result.sanityPenalty}！`,
            'danger'
          );
          if (result.isBadEnding) {
            this.triggerBadEndingFlow('離開實驗室未依序卸除防護裝備並洗手');
          }
        } else if (this.questSystem.isPpeRulesActive()) {
          this.emitToast('✅ 離開實驗室 SOP 完美達成（脫手套 → 脫實驗衣 → 洗手）！', 'success');
        }
      }
    });
  }

  private performRoomSwitch(
    targetRoomId: ZoneId,
    spawn: { x: number; z: number; yaw: number },
    afterArrive?: () => void
  ): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.inputManager.setInputLocked(true);

    this.clearProximityHints();

    const targetMeta = ROOM_SCENES[targetRoomId];
    this.audioManager.playDoorTransition();
    this.eventBus.emit('room:transition', {
      phase: 'start',
      targetRoomName: targetMeta.name,
    });

    this.transitionTimerId = window.setTimeout(() => {
      this.engine.scene.remove(this.currentRoom.root);
      this.currentRoom.dispose();

      this.currentRoom = WorldLoader.buildRoomScene(targetRoomId);
      this.engine.scene.add(this.currentRoom.root);
      this.engine.setBackdropColor(this.currentRoom.config.backdropColor);
      this.npcDirector.setActiveRoom(targetRoomId);
      this.audioManager.setFloorType(
        this.currentRoom.config.floorPattern === 'wood' ? 'wood' : 'tile'
      );

      this.playerController.setRoomContext(this.currentRoom.playerBvh, spawn);
      this.cameraRig.snapToRoom(
        this.currentRoom.cameraColliderMesh,
        this.playerController.position,
        0
      );

      this.emitActiveRoomHeader();
      this.portalCooldown = 0.75;
      this.npcScoldTracker.clear();
      this.loungeRemindedNpcs.clear();
      this.loungeRemindCooldown = 0.8;
      this.wangWasClose = false;
      this.wangInterrogateCooldown = 2.0;

      this.eventBus.emit('room:transition', {
        phase: 'end',
        targetRoomName: targetMeta.name,
      });

      this.transitionTimerId = window.setTimeout(() => {
        this.isTransitioning = false;
        if (!this.isAnyModalOpen()) {
          this.inputManager.setInputLocked(false);
        }
        afterArrive?.();
      }, 200);
    }, 220);
  }

  // ---------------------------------------------------------------------------
  // Proximity Detection (NPCs + Lab Entry/Exit SOP Stations) & PPE Scolding
  // ---------------------------------------------------------------------------

  private checkNearbyInteractables(): void {
    const playerPos = this.playerController.position;
    const roomId = this.currentRoom.config.id;
    const npcs = this.npcDirector.getVisibleNpcs();

    let closestNpc: DynamicEntity | null = null;
    let closestNpcDist = 2.85;
    let questNpc: DynamicEntity | null = null;

    for (const npc of npcs) {
      const d = Math.hypot(npc.position.x - playerPos.x, npc.position.z - playerPos.z);
      if (d < closestNpcDist) {
        closestNpcDist = d;
        closestNpc = npc;
      }
      if (d < 2.85 && this.questSystem.getMatchingQuestForNpc(npc.schedule.presetId, roomId)) {
        questNpc = npc;
      }
    }

    // Only activate Sink / Coat Rack / Glove Station interactions once player is an active lab member!
    // Monday Trash Duty mini_trash / big_trash stations activate whenever Monday Duty is active!
    let closestStation: LabSopStationConfig | null = null;
    let closestStationDist = Infinity;
    const ppeActive = this.questSystem.isPpeRulesActive();
    for (const st of LAB_SOP_STATIONS) {
      if (st.room !== roomId) continue;
      if (st.kind === 'mini_trash') {
        if (!ppeActive || !this.questSystem.canCollectMiniTrash(st.benchId)) continue;
      } else if (st.kind === 'big_trash') {
        if (!ppeActive || !this.questSystem.canDumpBigTrash()) continue;
      } else {
        if (!ppeActive) continue;
      }
      const d = Math.hypot(st.x - playerPos.x, st.z - playerPos.z);
      if (d <= st.interactRadius && d < closestStationDist) {
        closestStationDist = d;
        closestStation = st;
      }
    }

    // Priority: Active Quest NPC > Closest between SOP station and casual NPC
    let chosenNpc: DynamicEntity | null = null;
    let chosenStation: LabSopStationConfig | null = null;
    if (questNpc) {
      chosenNpc = questNpc;
    } else if (closestStation && (!closestNpc || closestStationDist <= closestNpcDist)) {
      chosenStation = closestStation;
    } else if (closestNpc) {
      chosenNpc = closestNpc;
    }

    this.nearbyNpc = chosenNpc;
    this.nearbyStation = chosenStation;

    let hintKey = '';
    let label = '';
    let isQuestTarget = false;
    let screenX = -9999;
    let screenY = -9999;

    if (chosenNpc) {
      const quest = this.questSystem.getMatchingQuestForNpc(
        chosenNpc.schedule.presetId,
        roomId
      );
      if (quest) {
        label = `考核 · ${quest.code.split(' ')[0]}`;
        isQuestTarget = true;
      } else {
        label = '交談';
        isQuestTarget = false;
      }
      this.tmpHeadVec.set(chosenNpc.position.x, chosenNpc.position.y + 2.52, chosenNpc.position.z);
      this.tmpHeadVec.project(this.engine.camera);
      this.engine.renderer.getSize(this.tmpViewportSize);
      if (this.tmpHeadVec.z < 1) {
        screenX = Math.round((this.tmpHeadVec.x * 0.5 + 0.5) * this.tmpViewportSize.x);
        screenY = Math.round((-this.tmpHeadVec.y * 0.5 + 0.5) * this.tmpViewportSize.y);
        hintKey = `npc:${chosenNpc.schedule.presetId}:${isQuestTarget ? 'Q' : 'C'}`;
      }
    } else if (chosenStation) {
      label = this.questSystem.getStationActionLabel(chosenStation.kind);
      isQuestTarget = true;
      this.tmpHeadVec.set(chosenStation.x, chosenStation.y + 0.55, chosenStation.z);
      this.tmpHeadVec.project(this.engine.camera);
      this.engine.renderer.getSize(this.tmpViewportSize);
      if (this.tmpHeadVec.z < 1) {
        screenX = Math.round((this.tmpHeadVec.x * 0.5 + 0.5) * this.tmpViewportSize.x);
        screenY = Math.round((-this.tmpHeadVec.y * 0.5 + 0.5) * this.tmpViewportSize.y);
        hintKey = `st:${chosenStation.id}:${label}`;
      }
    }

    const posChanged =
      hintKey.length > 0 &&
      (Math.abs(screenX - this.lastBubbleX) >= 1 || Math.abs(screenY - this.lastBubbleY) >= 1);

    if (hintKey !== this.lastInteractKey || posChanged) {
      this.lastInteractKey = hintKey;
      this.lastBubbleX = screenX;
      this.lastBubbleY = screenY;
      this.eventBus.emit('interact:hint', {
        visible: hintKey.length > 0,
        label,
        isQuestTarget,
        screenX,
        screenY,
      });
    }
  }

  private triggerCurrentInteraction(): void {
    if (this.nearbyNpc) {
      this.interactWithNpc(this.nearbyNpc);
    } else if (this.nearbyStation) {
      this.interactWithStation(this.nearbyStation);
    }
  }

  private interactWithStation(station: LabSopStationConfig): void {
    const wasDutyActive = this.questSystem.isTrashDutyActive();
    const result =
      station.kind === 'sink'
        ? this.questSystem.performWashHands()
        : station.kind === 'coat_rack'
          ? this.questSystem.performToggleLabCoat()
          : station.kind === 'glove_box'
            ? this.questSystem.performToggleGloves()
            : station.kind === 'mini_trash'
              ? this.questSystem.performCollectMiniTrash(station.benchId ?? '', station.label)
              : this.questSystem.performDumpBigTrash(station.label);

    const justCompletedDuty = wasDutyActive && !this.questSystem.isTrashDutyActive() && result.ok;

    if (justCompletedDuty) {
      this.audioManager.playLevelUp();
    } else if (result.sound === 'wash') {
      this.audioManager.playWaterWash();
    } else if (result.sound === 'equip') {
      this.audioManager.playEquip();
    } else {
      this.audioManager.playLocked();
    }

    const state = this.questSystem.getState();
    if (result.labCoatChanged) {
      this.playerCharacter.setLabCoat(state.hasLabCoat);
    }
    if (result.glovesChanged) {
      this.playerCharacter.setGloves(state.hasGloves);
    }

    // Force floating bubble text refresh (e.g. 穿上實驗衣 -> 脫下實驗衣)
    this.lastInteractKey = '';
    this.emitGameProgress();
    this.emitPlayerProfile(this.playerCharacter.getConfig());
    this.emitToast(result.message, result.ok ? 'success' : 'warn');
  }

  /**
   * When wandering inside Main Lab or P2 Lab without lab coat OR gloves,
   * Prof. Jin, Ying Senior, Qiji Senior & Kirby scold the player once per encounter (-2 Sanity).
   */
  private checkNpcPpeScolding(dt: number): void {
    for (const tracker of this.npcScoldTracker.values()) {
      if (tracker.cooldown > 0) {
        tracker.cooldown = Math.max(0, tracker.cooldown - dt);
      }
    }

    const roomId = this.currentRoom.config.id;
    const isLabArea = roomId === 'main_lab' || roomId === 'p2_lab';
    if (
      !isLabArea ||
      this.labEntryGraceTimer > 0 ||
      !this.questSystem.isMissingLabPpe() ||
      this.isPlayerInPpePrepArea(roomId)
    ) {
      return;
    }

    const playerPos = this.playerController.position;
    const visibleNpcs = this.npcDirector.getVisibleNpcs();

    for (const npc of visibleNpcs) {
      const id = npc.schedule.presetId;
      if (!this.questSystem.canNpcScold(id)) continue;

      let tracker = this.npcScoldTracker.get(id);
      if (!tracker) {
        tracker = { inRange: false, cooldown: 0 };
        this.npcScoldTracker.set(id, tracker);
      }

      const dist = Math.hypot(npc.position.x - playerPos.x, npc.position.z - playerPos.z);

      if (dist > 3.85) {
        // Separated enough -> next meeting counts as a fresh encounter!
        tracker.inRange = false;
      } else if (dist <= 2.65 && !tracker.inRange && tracker.cooldown <= 0) {
        tracker.inRange = true;
        tracker.cooldown = 7.5;

        const outcome = this.questSystem.scoldPlayerForMissingPpe(id);
        if (!outcome) continue;

        this.hasBeenScoldedThisLabVisit = true;
        this.audioManager.playWrong();
        this.emitGameProgress();
        this.emitToast(outcome.message, 'danger');

        if (outcome.isBadEnding) {
          this.triggerBadEndingFlow('實驗室防護違規（未穿實驗衣／戴手套）');
          return;
        }
      }
    }
  }

  /**
   * Inside Graduate Student Lounge, seniors & Kirby gently remind the player (NO penalty!)
   * if they walk in still wearing a lab coat or gloves.
   */
  private checkLoungePpeReminder(dt: number): void {
    if (this.loungeRemindCooldown > 0) {
      this.loungeRemindCooldown = Math.max(0, this.loungeRemindCooldown - dt);
    }

    if (this.currentRoom.config.id !== 'grad_lounge' || this.loungeRemindCooldown > 0) {
      return;
    }

    const playerPos = this.playerController.position;
    const visibleNpcs = this.npcDirector.getVisibleNpcs();

    for (const npc of visibleNpcs) {
      const id = npc.schedule.presetId;
      if (this.loungeRemindedNpcs.has(id)) continue;

      const dist = Math.hypot(npc.position.x - playerPos.x, npc.position.z - playerPos.z);
      if (dist <= 4.6) {
        const reminder = this.questSystem.getLoungePpeReminder(id);
        if (!reminder) continue;

        this.loungeRemindedNpcs.add(id);
        this.loungeRemindCooldown = 4.2;
        this.emitToast(reminder, 'info');
        return;
      }
    }
  }

  /**
   * Exempts the player from NPC PPE checks while actively standing in handwashing sink zones,
   * the lab coat rack / glove station donning & doffing area, or right inside the South lab entry.
   */
  private isPlayerInPpePrepArea(roomId: ZoneId): boolean {
    if (roomId !== 'main_lab') return false;
    const pos = this.playerController.position;

    // 1. Near any sink, lab coat rack, or glove box station (not trash bins!)
    for (const st of LAB_SOP_STATIONS) {
      if (st.room !== roomId) continue;
      if (st.kind !== 'sink' && st.kind !== 'coat_rack' && st.kind !== 'glove_box') continue;
      const safeRadius = st.interactRadius + 0.55;
      if (Math.hypot(st.x - pos.x, st.z - pos.z) <= safeRadius) {
        return true;
      }
    }

    // 2. South-West coat rack & glove donning/doffing strip (x: -6.4 ~ -1.6, z >= 3.2)
    if (pos.x >= -6.4 && pos.x <= -1.6 && pos.z >= 3.2) {
      return true;
    }

    return false;
  }

  /**
   * Teacher Wang paces back and forth in the outer corridor and frequently confronts students
   * with "你考過環安衛了沒??" whenever she gets close!
   */
  private checkTeacherWangCorridorPatrol(dt: number): void {
    if (this.wangInterrogateCooldown > 0) {
      this.wangInterrogateCooldown = Math.max(0, this.wangInterrogateCooldown - dt);
    }

    if (this.currentRoom.config.id !== 'corridor') {
      this.wangWasClose = false;
      return;
    }

    const wang = this.npcDirector
      .getVisibleNpcs()
      .find((n) => n.schedule.presetId === 'preset_teacher_wang');
    if (!wang) return;

    const playerPos = this.playerController.position;
    const dist = Math.hypot(wang.position.x - playerPos.x, wang.position.z - playerPos.z);

    if (dist > 4.2) {
      this.wangWasClose = false;
    } else if (dist <= 3.1 && !this.wangWasClose && this.wangInterrogateCooldown <= 0) {
      this.wangWasClose = true;
      this.wangInterrogateCooldown = 9.0;

      const playerName = this.playerCharacter.getConfig().name;
      const passed = this.questSystem.getState().stage1QuizPassed;
      const line = passed
        ? `👩‍🏫 王老師質問：「欸 ${playerName}！你考過環安衛了沒？？今年有沒有複訓？！」`
        : `👩‍🏫 王老師攔住你質問：「欸 ${playerName}！你考過環安衛了沒？？沒考過別想進實驗室喔！」`;
      this.emitToast(line, 'warn');
    }
  }

  /**
   * Flashes a red triangle with gold exclamation mark (!) above the player's head
   * inside lab spaces when Wash -> Lab Coat -> Gloves is not yet finished,
   * disappearing immediately once completed OR after being scolded by an NPC.
   */
  private updatePpeWarningIcon(elapsed: number): void {
    const roomId = this.currentRoom.config.id;
    const inLabArea = roomId === 'main_lab' || roomId === 'p2_lab';
    const shouldShow =
      inLabArea &&
      !this.hasBeenScoldedThisLabVisit &&
      this.questSystem.isMissingLabPpe();

    this.ppeWarningSprite.visible = shouldShow;
    if (shouldShow) {
      const mat = this.ppeWarningSprite.material as THREE.SpriteMaterial;
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8.5);
      mat.opacity = 0.18 + pulse * 0.82;
      this.ppeWarningSprite.position.y = 2.48 + Math.sin(elapsed * 5.0) * 0.05;
    }
  }

  /**
   * Animates floating 3D guide tags above uncollected tabletop mini bins & big bench-end bins
   * inside Main Lab whenever the weekly Monday trash duty is active.
   */
  private updateTrashDutyMarkers(elapsed: number): void {
    const inMainLab = this.currentRoom.config.id === 'main_lab';
    const dutyActive = inMainLab && this.questSystem.isPpeRulesActive() && this.questSystem.isTrashDutyActive();
    this.trashDutyMarkerGroup.visible = dutyActive;
    if (!dutyActive) return;

    const bob = Math.sin(elapsed * 4.2) * 0.06;
    for (const m of this.trashDutyMarkers) {
      const show =
        m.station.kind === 'mini_trash'
          ? this.questSystem.canCollectMiniTrash(m.station.benchId)
          : this.questSystem.canDumpBigTrash();
      m.sprite.visible = show;
      if (show) {
        m.sprite.position.y = m.baseY + bob;
      }
    }
  }

  private clearProximityHints(): void {
    if (this.lastHintLabel !== '') {
      this.lastHintLabel = '';
      this.eventBus.emit('portal:hint', { visible: false, label: '' });
    }
    if (this.lastInteractKey !== '') {
      this.lastInteractKey = '';
      this.lastBubbleX = -9999;
      this.lastBubbleY = -9999;
      this.eventBus.emit('interact:hint', {
        visible: false,
        label: '',
        isQuestTarget: false,
        screenX: -9999,
        screenY: -9999,
      });
    }
    this.nearbyNpc = null;
    this.nearbyStation = null;
  }

  private interactWithNpc(npc: DynamicEntity): void {
    this.clearProximityHints();
    this.inputManager.setInputLocked(true);

    // Turn both NPC and player smoothly toward each other so the camera frames them face-to-face!
    this.npcDirector.setNpcConversationPaused(
      npc.schedule.presetId,
      this.playerController.position
    );
    const toNpcX = npc.position.x - this.playerController.position.x;
    const toNpcZ = npc.position.z - this.playerController.position.z;
    if (Math.hypot(toNpcX, toNpcZ) > 0.05) {
      this.playerCharacter.root.rotation.y = Math.atan2(toNpcX, toNpcZ);
    }

    const quest = this.questSystem.getMatchingQuestForNpc(
      npc.schedule.presetId,
      this.currentRoom.config.id
    );

    if (quest) {
      this.launchQuestChallenge(quest);
      return;
    }

    // Special interactive confrontation with Teacher Wang: "你考過環安衛了沒??"
    // Player can reply: 已經通過 / 還沒考 / 關你屁事 (furious -5 Sanity!)
    if (npc.schedule.presetId === 'preset_teacher_wang') {
      const playerName = this.playerCharacter.getConfig().name;
      const passedEhs = this.questSystem.getState().stage1QuizPassed;

      this.storyModal.openCasualDialogue({
        speaker: '王老師',
        roleTag: '走廊環安衛巡邏老師',
        lines: [`「欸！${playerName}！站住！你考過環安衛了沒？？」`],
        replyChoices: [
          {
            label: '✅「已經通過」',
            style: 'polite',
            onChoose: () => ({
              replyLines: passedEhs
                ? [
                    '「哼！已經通過了算你識相！」',
                    '「別以為考過一次就能鬆懈，進實驗室一樣要乖乖遵守環安衛與 SOP，今年複訓也別忘了！」',
                  ]
                : [
                    '「少在那邊唬我！！環安衛通過名單裡根本還沒看到你的名字！」',
                    '「還不快走到前面【主實驗室大門】把基礎安全測驗考過，別想混進去！」',
                  ],
            }),
          },
          {
            label: '😅「還沒考」',
            style: 'polite',
            onChoose: () => ({
              replyLines: passedEhs
                ? [
                    '「欸？系統裡明明已經有你通過基礎安全測驗的紀錄啦——」',
                    '「算了，有危機意識是好事！記得每年複訓都要準時考，快去忙實驗吧！」',
                  ]
                : [
                    '「還沒考還敢在走廊晃來晃去？！」',
                    '「趕快去前面【主實驗室大門】把環安衛安全測驗考過，沒考過絕對不准進實驗室！」',
                  ],
            }),
          },
          {
            label: '💢「關你屁事」',
            style: 'cheeky',
            onChoose: () => {
              this.audioManager.playWrong();
              const res = this.questSystem.applySanityPenalty(5);
              this.emitGameProgress();
              return {
                replyLines: [
                  '「你說什麼？！！『關我屁事』？！！你一個菜鳥竟敢這樣跟老師頂嘴？！！」',
                  '「我是這層樓的環安衛稽核老師！信不信我立刻去跟金教授告狀、把你的實驗室門禁鎖起來？！氣死我了！！（肝指數 -5）」',
                ],
                penaltyBannerText: '🤬 王老師爆怒！！肝指數 -5',
                sanityPenalty: 5,
                isBadEnding: res.isBadEnding,
              };
            },
          },
        ],
        onBadEnding: () => {
          this.npcDirector.setNpcConversationPaused(null);
          this.triggerBadEndingFlow('嗆王老師「關你屁事」導致王老師爆怒');
        },
        onClose: () => {
          this.npcDirector.setNpcConversationPaused(null);
          this.inputManager.setInputLocked(false);
        },
      });
      return;
    }

    // Casual dialogue (including reminder if bumping into the target NPC outside the required room!)
    const activeLevel = this.questSystem.getCurrentLevel();
    let targetRoomLabel: string | undefined;
    if (activeLevel && activeLevel.triggerKind === 'npc') {
      const npcRoom = this.npcDirector.getNpcCurrentRoom(activeLevel.speakerPresetId);
      if (npcRoom) {
        targetRoomLabel = ROOM_SCENES[npcRoom].name.split(' ')[0];
      }
    }

    const dialogue = getNpcCasualDialogue(
      npc.schedule.presetId,
      this.currentRoom.config.id,
      this.questSystem.getState().step,
      this.playerCharacter.getConfig().name,
      targetRoomLabel
    );

    const roomId = this.currentRoom.config.id;
    const isInLab = roomId === 'main_lab' || roomId === 'p2_lab';
    const npcCfg = npc.character.getConfig();
    const cheekySpec = isInLab
      ? getCheekyPpeQuestion(npc.schedule.presetId, npcCfg.hasLabCoat, npcCfg.hasGloves)
      : null;

    this.storyModal.openCasualDialogue({
      speaker: dialogue.speaker,
      roleTag: dialogue.roleTag,
      lines: dialogue.lines,
      cheekyChoice: cheekySpec
        ? {
            label: cheekySpec.questionLabel,
            onChoose: () => {
              this.audioManager.playWrong();
              const res = this.questSystem.applySanityPenalty(cheekySpec.sanityPenalty);
              this.emitGameProgress();
              return {
                replyLines: cheekySpec.angryReplyLines,
                sanityPenalty: cheekySpec.sanityPenalty,
                isBadEnding: res.isBadEnding,
              };
            },
            onBadEnding: () => {
              this.npcDirector.setNpcConversationPaused(null);
              this.triggerBadEndingFlow(`沒大沒小質問${npc.schedule.displayName}`);
            },
          }
        : undefined,
      onClose: () => {
        this.npcDirector.setNpcConversationPaused(null);
        this.inputManager.setInputLocked(false);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 《微累人生》 Quiz, Recovery, Bad Ending & Victory Flows
  // ---------------------------------------------------------------------------

  private promptStage1OnboardingExam(): void {
    this.inputManager.setInputLocked(true);
    const playerName = this.playerCharacter.getConfig().name;

    this.storyModal.openOnboardingExamPrompt(
      playerName,
      () => {
        const labDoor = this.currentRoom.doors.find((d) => d.id === 'door_corridor_to_lab');
        this.launchQuestChallenge(QUEST_LEVELS.stage1_quiz, labDoor);
      },
      () => {
        this.inputManager.setInputLocked(false);
        this.emitToast('💡 走向前方【主實驗室大門】即可參加 Stage 1 資格小考！', 'info');
      }
    );
  }

  private launchQuestChallenge(level: QuestLevelConfig, unlockDoor?: DoorPortalConfig): void {
    this.clearProximityHints();
    this.inputManager.setInputLocked(true);

    this.storyModal.openQuestChallenge({
      level,
      getStats: () => {
        const s = this.questSystem.getState();
        return { approval: s.approval, sanity: s.sanity };
      },
      onAnswerRight: () => {
        this.audioManager.playCorrect();
      },
      onAnswerWrong: (penalty) => {
        this.audioManager.playWrong();
        const res = this.questSystem.applySanityPenalty(penalty);
        this.emitGameProgress();
        return res;
      },
      onBadEndingTriggered: () => {
        this.npcDirector.setNpcConversationPaused(null);
        this.triggerBadEndingFlow(level.code);
      },
      onAbort: () => {
        this.npcDirector.setNpcConversationPaused(null);
        this.inputManager.setInputLocked(false);
      },
      onComplete: () => {
        this.npcDirector.setNpcConversationPaused(null);
        const outcome = this.questSystem.completeCurrentLevel();
        this.audioManager.playLevelUp();

        if (!outcome) {
          this.inputManager.setInputLocked(false);
          return;
        }

        // Apply earned lab PPE directly via locked LabCharacter public APIs!
        if (outcome.unlockedLabCoat) {
          this.playerCharacter.setLabCoat(true);
          this.emitToast('🥼 已獲得並穿上【白色實驗衣】！', 'success');
        }
        if (outcome.unlockedGloves) {
          this.playerCharacter.setGloves(true);
          this.emitToast('🧤 已解鎖 P2 門禁並配戴【丁腈防護手套】！', 'success');
        }

        this.npcDirector.syncPresenceWithClock(
          this.labClock,
          this.questSystem.getGuaranteedQuestBossPresetId()
        );
        this.emitGameProgress();
        this.emitPlayerProfile(this.playerCharacter.getConfig());
        this.syncWeeklyTrashDutyWithClock(true);

        if (outcome.triggeredWeekendRecovery) {
          this.storyModal.openWeekendRecovery(() => {
            this.labClock.skipToMondayMorning();
            this.npcDirector.syncPresenceWithClock(
              this.labClock,
              this.questSystem.getGuaranteedQuestBossPresetId()
            );
            this.questSystem.saveClockTime(
              this.labClock.getDayCounter(),
              this.labClock.getMinuteOfDay()
            );
            this.emitClockUpdate(true);
            this.inputManager.setInputLocked(false);
            this.emitToast('💚 週末睡飽來到週一 10:30，肝指數補滿 100！前往左側【P2 大門】考 Stage 2 資格考吧！', 'success');
          });
          return;
        }

        if (outcome.triggeredVictory) {
          this.openVictoryScreen();
          return;
        }

        // If this was a door entrance exam, smoothly walk player straight into the unlocked room!
        if (unlockDoor) {
          this.transitionToRoom(unlockDoor);
        } else {
          this.inputManager.setInputLocked(false);
        }
      },
    });
  }

  private triggerBadEndingFlow(failedLevelCode: string): void {
    this.audioManager.playGameOver();
    this.inputManager.setInputLocked(true);
    const variant = this.questSystem.pickBadEnding();

    this.storyModal.openBadEnding(variant, failedLevelCode, () => {
      const checkpoint = this.questSystem.continueFromCheckpoint();
      this.emitGameProgress();

      const afterRespawn = (): void => {
        this.emitToast(
          '⚡ 喝罐蠻牛重新挑戰！肝指數恢復至 50（虛弱狀態），已退回本關起點。',
          'warn'
        );
      };

      if (checkpoint.room !== this.currentRoom.config.id) {
        this.performRoomSwitch(
          checkpoint.room,
          { x: checkpoint.x, z: checkpoint.z, yaw: checkpoint.yaw },
          afterRespawn
        );
      } else {
        this.playerController.setRoomContext(this.currentRoom.playerBvh, {
          x: checkpoint.x,
          z: checkpoint.z,
          yaw: checkpoint.yaw,
        });
        this.cameraRig.snapToRoom(
          this.currentRoom.cameraColliderMesh,
          this.playerController.position,
          0
        );
        this.inputManager.setInputLocked(false);
        afterRespawn();
      }
    });
  }

  private openVictoryScreen(): void {
    this.inputManager.setInputLocked(true);
    const state = this.questSystem.getState();
    this.storyModal.openVictoryEnding(
      this.playerCharacter.getConfig().name,
      state.continueCount,
      () => {
        this.inputManager.setInputLocked(false);
      },
      () => {
        this.resetGameProgressFlow();
      }
    );
  }

  private resetGameProgressFlow(): void {
    this.questSystem.resetAllProgress();
    this.hasBeenScoldedThisLabVisit = false;
    this.labEntryGraceTimer = 20.0;
    this.playerCharacter.setLabCoat(false);
    this.playerCharacter.setGloves(false);
    this.emitGameProgress();
    this.emitPlayerProfile(this.playerCharacter.getConfig());

    const afterReset = (): void => {
      this.emitToast('🔄 已重置關卡進度（保留你的角色造型與暱稱）！', 'info');
      this.promptStage1OnboardingExam();
    };

    if (this.currentRoom.config.id !== WORLD_CONSTANTS.initialRoom) {
      this.performRoomSwitch(
        WORLD_CONSTANTS.initialRoom,
        WORLD_CONSTANTS.initialSpawn,
        afterReset
      );
    } else {
      this.playerController.setRoomContext(this.currentRoom.playerBvh, WORLD_CONSTANTS.initialSpawn);
      this.cameraRig.snapToRoom(
        this.currentRoom.cameraColliderMesh,
        this.playerController.position,
        0
      );
      afterReset();
    }
  }

  // ---------------------------------------------------------------------------
  // EventBus Emitters & Customizer
  // ---------------------------------------------------------------------------

  private emitActiveRoomHeader(): void {
    const cfg = this.currentRoom.config;
    this.eventBus.emit('zone:changed', {
      zoneId: cfg.id,
      zoneName: cfg.name,
      zoneSubtitle: cfg.subtitle,
      accentColor: cfg.accentColor,
    });
  }

  private emitPlayerProfile(cfg: CharacterConfig): void {
    this.eventBus.emit('player:profile', {
      name: cfg.name,
      hasLabCoat: cfg.hasLabCoat,
    });
  }

  private emitGameProgress(): void {
    this.eventBus.emit('game:progress', this.questSystem.getHudSummary());
  }

  private emitClockUpdate(forceSave: boolean): void {
    const fmt = this.labClock.getFormattedTime();
    const presentCount = this.npcDirector.getPresentNpcCount();
    const profPresent = this.labClock.isNpcPresent('preset_professor');
    const key = `${fmt.fullLabel}|${presentCount}|${profPresent}`;

    if (key !== this.lastClockKey || forceSave) {
      this.lastClockKey = key;
      this.eventBus.emit('clock:updated', {
        fullLabel: fmt.fullLabel,
        presentCount,
        profPresent,
      });
    }

    const currMin = Math.floor(this.labClock.getMinuteOfDay());
    if (forceSave || Math.abs(currMin - this.lastSavedClockMinute) >= 5) {
      this.lastSavedClockMinute = currMin;
      this.questSystem.saveClockTime(this.labClock.getDayCounter(), currMin);
    }

    this.syncWeeklyTrashDutyWithClock(false);
  }

  /**
   * Checks whether Monday weekly trash duty should activate or whether an earlier Monday's
   * uncompleted trash duty has expired past midnight (-5 Sanity penalty + notice).
   */
  private syncWeeklyTrashDutyWithClock(suppressFreshToast: boolean): void {
    const res = this.questSystem.syncWeeklyTrashDuty(this.labClock.getDayCounter());
    if (!res.activatedNewDuty && !res.overduePenaltyTriggered) return;

    this.emitGameProgress();

    if (res.overduePenaltyTriggered) {
      this.audioManager.playWrong();
      this.eventBus.emit('duty:overdue', {
        message:
          res.message?.replace(/^⚠️\s*/, '🚨 ') ??
          '🚨 你是本週值日生，未在週一結束前清理垃圾，扣肝指數 5！',
      });
      if (res.isBadEnding) {
        this.triggerBadEndingFlow('週一值日生未清理實驗桌垃圾');
      }
      return;
    }

    if (res.activatedNewDuty && res.message && !suppressFreshToast) {
      this.emitToast(res.message, 'warn');
    }
  }

  private advanceLabTime(mode: 'plus1h' | 'nextMorning'): void {
    if (this.isTransitioning || this.isAnyModalOpen()) return;

    if (mode === 'plus1h') {
      this.labClock.advanceMinutes(60);
    } else {
      this.labClock.skipToNextMorning();
    }
    this.npcDirector.syncPresenceWithClock(
      this.labClock,
      this.questSystem.getGuaranteedQuestBossPresetId()
    );
    const prevSanity = this.questSystem.getState().sanity;
    const prevDutyActive = this.questSystem.isTrashDutyActive();
    this.emitClockUpdate(true);
    const dutyToastJustFired =
      this.questSystem.getState().sanity < prevSanity ||
      (!prevDutyActive && this.questSystem.isTrashDutyActive());

    const fmt = this.labClock.getFormattedTime();
    const present = this.npcDirector.getPresentNpcCount();
    const officeOpen = this.labClock.isOfficeOpen();

    // If player was inside Prof's office when BOTH Prof. Jin and Xiaoping left, step player out to Main Lab
    if (this.currentRoom.config.id === 'prof_office' && !officeOpen) {
      this.performRoomSwitch('main_lab', { x: 0, z: -3.55, yaw: 0 }, () => {
        if (!dutyToastJustFired) {
          this.emitToast(
            `⏰ 時間來到 ${fmt.fullLabel}，金教授與小瓶學長皆已不在，已自動離開辦公室。`,
            'info'
          );
        }
      });
      return;
    }

    if (!dutyToastJustFired) {
      this.emitToast(
        `⏰ 時間快轉至 ${fmt.fullLabel}（目前實驗室區域在場 ${present} 位成員）`,
        'info'
      );
    }
  }

  private emitToast(message: string, tone: 'info' | 'success' | 'warn' | 'danger'): void {
    this.eventBus.emit('toast:show', { message, tone });
  }

  private refreshPlayerNameplate(nickname: string): void {
    const mat = this.playerNameSprite.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.map = makePlayerNameplateTexture(nickname);
    mat.needsUpdate = true;
  }

  private openPlayerCustomizer(isFirstTime: boolean): void {
    this.inputManager.setInputLocked(true);
    const current = this.playerCharacter.getConfig();

    this.customizerModal.open({
      initialConfig: current,
      isFirstTime,
      onConfirm: (updatedConfig) => {
        // Always keep earned PPE state synced with QuestSystem progress
        const prog = this.questSystem.getState();
        const syncedConfig: CharacterConfig = {
          ...updatedConfig,
          hasLabCoat: prog.hasLabCoat,
          hasGloves: prog.hasGloves,
        };
        this.playerCharacter.applyConfig(syncedConfig);
        this.refreshPlayerNameplate(syncedConfig.name);
        SaveManager.savePlayerProfile(syncedConfig);
        this.emitPlayerProfile(syncedConfig);

        // User requirement: right after first-time character creation, prompt Stage 1 exam!
        if (isFirstTime && !prog.stage1QuizPassed) {
          this.promptStage1OnboardingExam();
        } else {
          this.inputManager.setInputLocked(false);
          this.emitToast('✨ 造型已更新並儲存！', 'success');
        }
      },
      onCancel: () => {
        this.inputManager.setInputLocked(false);
      },
    });
  }

  // ---------------------------------------------------------------------------
  // DOM HUD Shell & EventBus Bindings
  // ---------------------------------------------------------------------------

  private buildGameHud(overlay: HTMLElement, onSwitchToSandbox: () => void): void {
    overlay.innerHTML = `
      <div class="room-fade-curtain" data-role="fade-curtain">
        <div class="room-fade-pill" data-role="fade-label">切換空間中...</div>
      </div>

      <div class="game-toast-banner" data-role="toast-banner"></div>

      <div class="stage-top-bar">
        <div class="game-zone-card">
          <div class="zone-header-row">
            <span class="zone-dot" data-role="zone-dot"></span>
            <span class="phase-pill">《微累人生》</span>
            <span class="clock-pill" data-role="clock-badge">☀️ 週一 10:15</span>
            <span class="zone-name" data-role="zone-name">實驗室外走廊</span>
            <span class="player-name-pill" data-role="player-badge">👤 碩一新生</span>
            <span class="hud-ppe-pills">
              <span class="ppe-badge" data-role="ppe-wash">未洗手</span>
              <span class="ppe-badge" data-role="ppe-coat">便服</span>
              <span class="ppe-badge" data-role="ppe-glove">無手套</span>
            </span>
          </div>
          <div class="zone-sub" data-role="zone-sub">載入場景中...</div>

          <div class="game-status-bars">
            <div class="hud-bar-group">
              <div class="hud-bar-label">
                <span>⭐ PI 滿意度</span>
                <strong data-role="approval-val">0 / 100</strong>
              </div>
              <div class="hud-bar-track">
                <div class="hud-bar-fill approval" data-role="approval-bar" style="width:0%"></div>
              </div>
            </div>
            <div class="hud-bar-group">
              <div class="hud-bar-label">
                <span>🫀 肝指數</span>
                <strong data-role="sanity-val">100 / 100</strong>
              </div>
              <div class="hud-bar-track">
                <div class="hud-bar-fill sanity healthy" data-role="sanity-bar" style="width:100%"></div>
              </div>
            </div>
          </div>
        </div>

        <div class="stage-camera-actions">
          <button class="cam-btn" data-action="time-plus-1h" type="button">⏩ +1小時</button>
          <button class="cam-btn" data-action="time-next-day" type="button">⏭️ 隔日10:00</button>
          <button class="cam-btn active" data-action="customize-player" type="button">🎨 更換造型</button>
          <button class="cam-btn active" data-action="toggle-audio" type="button">🔊 音樂／音效</button>
          <button class="cam-btn danger" data-action="clear-save" type="button">🗑️ 清除存檔／重新開始</button>
          <button class="cam-btn" data-action="reset-cam" type="button">重置視角</button>
          <button class="cam-btn" data-action="toggle-joy" type="button">虛擬搖桿</button>
          <button class="cam-btn" data-action="to-sandbox" type="button">角色沙盒</button>
        </div>
      </div>

      <div class="top-quest-compass" data-role="top-quest-banner">
        🎯 下一關：載入中...
      </div>

      <div class="monday-duty-banner" data-role="monday-duty-banner"></div>

      <div class="portal-hint-banner" data-role="portal-hint"></div>
      <button type="button" class="npc-talk-bubble" data-role="interact-btn">
        <span class="bubble-key">E</span>
        <span class="bubble-label" data-role="interact-label">交談</span>
      </button>

      <div class="touch-controls-layer" data-role="touch-layer"></div>

      <div class="stage-bottom-bar">
        <div class="stage-hint">WASD / 方向鍵：移動 ｜ Shift：奔跑 ｜ E（或點擊提示）：與 NPC 互動／考核 ｜ 滑鼠拖曳：轉視角 ｜ 走進門框切換房間</div>
        <div class="game-telemetry-group">
          <div class="stage-metrics" data-role="compass">N 北 · (0.0, 1.2)</div>
          <div class="stage-metrics" data-role="metrics">FPS -- · Tris -- · Calls --</div>
        </div>
      </div>
    `;

    this.zoneNameEl = overlay.querySelector('[data-role="zone-name"]') as HTMLElement;
    this.zoneSubEl = overlay.querySelector('[data-role="zone-sub"]') as HTMLElement;
    this.zoneDotEl = overlay.querySelector('[data-role="zone-dot"]') as HTMLElement;
    this.clockBadgeEl = overlay.querySelector('[data-role="clock-badge"]') as HTMLElement;
    this.playerBadgeEl = overlay.querySelector('[data-role="player-badge"]') as HTMLElement;
    this.ppeWashBadgeEl = overlay.querySelector('[data-role="ppe-wash"]') as HTMLElement;
    this.ppeCoatBadgeEl = overlay.querySelector('[data-role="ppe-coat"]') as HTMLElement;
    this.ppeGloveBadgeEl = overlay.querySelector('[data-role="ppe-glove"]') as HTMLElement;
    this.approvalValEl = overlay.querySelector('[data-role="approval-val"]') as HTMLElement;
    this.approvalBarEl = overlay.querySelector('[data-role="approval-bar"]') as HTMLElement;
    this.sanityValEl = overlay.querySelector('[data-role="sanity-val"]') as HTMLElement;
    this.sanityBarEl = overlay.querySelector('[data-role="sanity-bar"]') as HTMLElement;
    this.topQuestBannerEl = overlay.querySelector('[data-role="top-quest-banner"]') as HTMLElement;
    this.mondayDutyBannerEl = overlay.querySelector('[data-role="monday-duty-banner"]') as HTMLElement;
    this.compassEl = overlay.querySelector('[data-role="compass"]') as HTMLElement;
    this.metricsEl = overlay.querySelector('[data-role="metrics"]') as HTMLElement;
    this.touchLayerEl = overlay.querySelector('[data-role="touch-layer"]') as HTMLElement;
    this.fadeOverlayEl = overlay.querySelector('[data-role="fade-curtain"]') as HTMLElement;
    this.fadeLabelEl = overlay.querySelector('[data-role="fade-label"]') as HTMLElement;
    this.portalHintEl = overlay.querySelector('[data-role="portal-hint"]') as HTMLElement;
    this.interactBtnEl = overlay.querySelector('[data-role="interact-btn"]') as HTMLButtonElement;
    this.toastEl = overlay.querySelector('[data-role="toast-banner"]') as HTMLElement;

    this.interactBtnEl.addEventListener('click', () => {
      if (!this.isTransitioning && !this.isAnyModalOpen()) {
        this.triggerCurrentInteraction();
      }
    });

    overlay.querySelector('[data-action="time-plus-1h"]')?.addEventListener('click', () => {
      this.advanceLabTime('plus1h');
    });

    overlay.querySelector('[data-action="time-next-day"]')?.addEventListener('click', () => {
      this.advanceLabTime('nextMorning');
    });

    overlay.querySelector('[data-action="customize-player"]')?.addEventListener('click', () => {
      if (!this.isTransitioning && !this.storyModal.isOpen()) {
        this.openPlayerCustomizer(false);
      }
    });

    const audioBtn = overlay.querySelector('[data-action="toggle-audio"]') as HTMLButtonElement | null;
    audioBtn?.addEventListener('click', () => {
      const muted = this.audioManager.toggleMute();
      audioBtn.textContent = muted ? '🔇 已靜音' : '🔊 音樂／音效';
      audioBtn.classList.toggle('active', !muted);
    });

    overlay.querySelector('[data-action="clear-save"]')?.addEventListener('click', () => {
      if (
        window.confirm(
          '確定要清除所有遊戲存檔（包含角色造型、暱稱與關卡進度）並重新開始嗎？網頁將會自動重新載入。'
        )
      ) {
        SaveManager.clearAllData();
        window.location.reload();
      }
    });

    overlay.querySelector('[data-action="reset-cam"]')?.addEventListener('click', () => {
      this.cameraRig.resetDioramaView();
    });

    const joyBtn = overlay.querySelector('[data-action="toggle-joy"]') as HTMLButtonElement | null;
    joyBtn?.addEventListener('click', () => {
      const forced = this.touchLayerEl.classList.toggle('force-visible');
      joyBtn.classList.toggle('active', forced);
    });

    overlay.querySelector('[data-action="to-sandbox"]')?.addEventListener('click', () => {
      onSwitchToSandbox();
    });
  }

  private bindEventBusToHud(): void {
    this.eventBus.on('zone:changed', (z) => {
      this.zoneNameEl.textContent = z.zoneName;
      this.zoneSubEl.textContent = z.zoneSubtitle;
      this.zoneDotEl.style.background = z.accentColor;
      this.zoneDotEl.style.boxShadow = `0 0 10px ${z.accentColor}`;
    });

    this.eventBus.on('room:transition', ({ phase, targetRoomName }) => {
      this.fadeLabelEl.textContent = `進入：${targetRoomName}`;
      this.fadeOverlayEl.classList.toggle('active', phase === 'start');
    });

    this.eventBus.on('portal:hint', ({ visible, label }) => {
      this.portalHintEl.textContent = visible ? label : '';
      this.portalHintEl.classList.toggle('visible', visible);
    });

    this.eventBus.on('interact:hint', ({ visible, label, isQuestTarget, screenX, screenY }) => {
      const labelEl = this.interactBtnEl.querySelector('[data-role="interact-label"]');
      if (labelEl) {
        labelEl.textContent = label || '交談';
      }
      if (visible) {
        this.interactBtnEl.style.left = `${screenX}px`;
        this.interactBtnEl.style.top = `${screenY}px`;
      }
      this.interactBtnEl.classList.toggle('visible', visible);
      this.interactBtnEl.classList.toggle('quest-target', isQuestTarget);
    });

    this.eventBus.on('game:progress', (p) => {
      this.approvalValEl.textContent = `${p.approval} / 100`;
      this.approvalBarEl.style.width = `${p.approval}%`;

      const tone = sanityToneClass(p.sanity);
      this.sanityValEl.textContent = `${p.sanity} / 100`;
      this.sanityValEl.className = tone;
      this.sanityBarEl.style.width = `${p.sanity}%`;
      this.sanityBarEl.className = `hud-bar-fill sanity ${tone}`;

      if (p.enrollmentPhase === 'prospect') {
        this.ppeWashBadgeEl.textContent = '訪客（待面談）';
        this.ppeWashBadgeEl.classList.remove('equipped');
        this.ppeCoatBadgeEl.style.display = 'none';
        this.ppeGloveBadgeEl.style.display = 'none';
      } else if (p.enrollmentPhase === 'newly_accepted') {
        this.ppeWashBadgeEl.textContent = '🎓 已錄取 · 請回走廊';
        this.ppeWashBadgeEl.classList.add('equipped');
        this.ppeCoatBadgeEl.style.display = 'none';
        this.ppeGloveBadgeEl.style.display = 'none';
      } else {
        this.ppeWashBadgeEl.textContent = p.handsWashed ? '🧼 已洗手' : '未洗手';
        this.ppeWashBadgeEl.classList.toggle('equipped', p.handsWashed);
        this.ppeCoatBadgeEl.style.display = '';
        this.ppeGloveBadgeEl.style.display = '';
        this.ppeCoatBadgeEl.textContent = p.hasLabCoat ? '🥼 白袍' : '👕 便服';
        this.ppeCoatBadgeEl.classList.toggle('equipped', p.hasLabCoat);
        this.ppeGloveBadgeEl.textContent = p.hasGloves ? '🧤 丁腈手套' : '無手套';
        this.ppeGloveBadgeEl.classList.toggle('equipped', p.hasGloves);
      }

      if (p.isCompleted) {
        this.topQuestBannerEl.innerHTML = `<span class="tq-tag done">🏆 全關卡破關</span><span class="tq-item">已獲得《獨立操作許可證》，可自由探索實驗室</span>`;
      } else {
        this.topQuestBannerEl.innerHTML = `
          <span class="tq-tag">🎯 下一關：${p.stepCode}</span>
          <span class="tq-sep">｜</span>
          <span class="tq-item">📍 地點：<strong>${p.nextLocation}</strong></span>
          <span class="tq-sep">｜</span>
          <span class="tq-item">👤 任務：<strong>${p.nextTarget}</strong></span>
        `;
      }

      if (!this.dutyOverdueActive) {
        this.mondayDutyBannerEl.classList.remove('overdue-alert');
        this.mondayDutyBannerEl.classList.toggle('visible', p.trashDutyActive);
        const readyToDumpAll = p.trashCollectedCount >= p.trashTotalCount && p.trashCarryingCount > 0;
        this.mondayDutyBannerEl.classList.toggle('ready-dump', readyToDumpAll);
        if (p.trashDutyActive) {
          if (readyToDumpAll) {
            this.mondayDutyBannerEl.textContent =
              '🚨 【今日週一值日生】四桌小垃圾桶已全數收齊！請走到 Bench A 或 Bench D 末端大垃圾桶按 E 倒掉';
          } else {
            const carryNote = p.trashCarryingCount > 0 ? ` · 手上拿著 ${p.trashCarryingCount} 袋` : '';
            this.mondayDutyBannerEl.textContent = `🚨 【今日週一值日生】請收拾四張實驗桌小圓桶垃圾（${p.trashCollectedCount}/${p.trashTotalCount}${carryNote}）➔ 倒進 Bench A／D 末端大垃圾桶`;
          }
        }
      }
    });

    this.eventBus.on('duty:overdue', ({ message }) => {
      if (this.dutyOverdueTimerId !== null) {
        window.clearTimeout(this.dutyOverdueTimerId);
      }
      this.dutyOverdueActive = true;
      this.mondayDutyBannerEl.textContent = message;
      this.mondayDutyBannerEl.classList.remove('ready-dump');
      this.mondayDutyBannerEl.classList.add('visible', 'overdue-alert');

      this.dutyOverdueTimerId = window.setTimeout(() => {
        this.dutyOverdueActive = false;
        this.dutyOverdueTimerId = null;
        this.mondayDutyBannerEl.classList.remove('overdue-alert');
        this.emitGameProgress();
      }, 6000);
    });

    this.eventBus.on('clock:updated', ({ fullLabel }) => {
      this.clockBadgeEl.textContent = fullLabel;
    });

    this.eventBus.on('toast:show', ({ message, tone }) => {
      if (this.toastTimerId !== null) {
        window.clearTimeout(this.toastTimerId);
      }
      this.toastEl.textContent = message;
      this.toastEl.className = `game-toast-banner visible ${tone}`;
      this.toastTimerId = window.setTimeout(() => {
        this.toastEl.classList.remove('visible');
        this.toastTimerId = null;
      }, tone === 'danger' ? 5200 : 3800);
    });

    this.eventBus.on('player:profile', ({ name }) => {
      this.playerBadgeEl.textContent = `👤 ${name}`;
    });

    this.eventBus.on('player:telemetry', (t) => {
      const dir = headingToCompass(t.headingDeg);
      this.compassEl.textContent = `${dir} · (${t.x.toFixed(1)}, ${t.z.toFixed(1)}) · ${t.speed.toFixed(1)} m/s`;
    });

    this.eventBus.on('metrics:updated', ({ fps, triangles, drawCalls }) => {
      this.metricsEl.textContent = `FPS ${fps} · Tris ${triangles.toLocaleString()} · Calls ${drawCalls}`;
    });
  }
}
