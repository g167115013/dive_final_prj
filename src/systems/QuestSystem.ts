import {
  SaveManager,
  createInitialGameProgress,
  type GameProgressState,
} from '../core/SaveManager';
import {
  BAD_ENDINGS,
  QUEST_LEVELS,
  QUEST_ORDER,
  type BadEndingVariant,
  type QuestLevelConfig,
  type QuestStepId,
} from '../data/quests';
import type { DoorPortalConfig, ZoneId } from '../data/worldConfig';

export type DoorAccessResult =
  | { allowed: true }
  | { allowed: false; reason: 'stage1_quiz_required'; level: QuestLevelConfig }
  | { allowed: false; reason: 'stage1_incomplete'; message: string }
  | { allowed: false; reason: 'stage2_quiz_required'; level: QuestLevelConfig }
  | { allowed: false; reason: 'enrollment_restricted'; message: string }
  | { allowed: false; reason: 'prof_office_locked'; message: string };

export interface ExitViolationOutcome {
  violated: boolean;
  missingItems: string[];
  sanityPenalty: number;
  sanity: number;
  isBadEnding: boolean;
}

export interface SopActionResult {
  ok: boolean;
  message: string;
  sound: 'wash' | 'equip' | 'locked';
  labCoatChanged?: boolean;
  glovesChanged?: boolean;
}

export interface ScoldOutcome {
  speaker: string;
  message: string;
  sanity: number;
  isBadEnding: boolean;
}

export interface TrashDutySyncOutcome {
  activatedNewDuty: boolean;
  overduePenaltyTriggered: boolean;
  message?: string;
  sanityPenalty?: number;
  isBadEnding?: boolean;
}

const TOTAL_BENCH_MINI_BINS = 4;

const SCOLDING_NPC_IDS = new Set([
  'preset_professor',
  'preset_senior',
  'preset_senior_xiaoping',
  'preset_senior_jialing',
  'preset_senior_qijun',
  'preset_assistant',
]);

export interface LevelCompletionOutcome {
  completedLevel: QuestLevelConfig;
  nextStep: QuestStepId;
  unlockedLabCoat: boolean;
  unlockedGloves: boolean;
  triggeredWeekendRecovery: boolean;
  triggeredVictory: boolean;
}

/**
 * Pure Data-Driven Quest & Stat Machine for 《微累人生》 (Life in Microbiology Lab).
 * Manages:
 * - Global PI Approval (0 -> 100) & Sanity / 肝指數 (100 -> 0)
 * - Strict Door Gating (Stage 1 Quiz -> Main Lab, Stage 1 Clear + Stage 2 Quiz -> P2 Lab)
 * - Strict Room + NPC Quest Trigger Matching
 * - Bad Ending & "喝罐蠻牛重新挑戰" Continue recovery (Sanity = 50, checkpoint restart)
 * - Stage 1 -> 2 "週末睡了兩天" full Sanity recovery (Sanity = 100)
 */
export class QuestSystem {
  private state: GameProgressState;

  constructor() {
    this.state = SaveManager.loadGameProgress();
  }

  public getState(): Readonly<GameProgressState> {
    return this.state;
  }

  public getCurrentLevel(): QuestLevelConfig | null {
    if (this.state.step === 'completed') return null;
    return QUEST_LEVELS[this.state.step];
  }

  /**
   * Returns the presetId of the next NPC quest boss that must be guaranteed present
   * in the lab so the rookie is never blocked from advancing — excluding teachers (金教授 / 王老師).
   */
  public getGuaranteedQuestBossPresetId(): string | null {
    const level = this.getCurrentLevel();
    if (!level || level.triggerKind !== 'npc') return null;
    if (
      level.speakerPresetId === 'preset_professor' ||
      level.speakerPresetId === 'preset_teacher_wang'
    ) {
      return null;
    }
    return level.speakerPresetId;
  }

  public getHudSummary(): {
    stepCode: string;
    objective: string;
    nextLocation: string;
    nextTarget: string;
    approval: number;
    sanity: number;
    enrollmentPhase: 'prospect' | 'newly_accepted' | 'active_member';
    handsWashed: boolean;
    hasLabCoat: boolean;
    hasGloves: boolean;
    isCompleted: boolean;
    trashDutyActive: boolean;
    trashCollectedCount: number;
    trashTotalCount: number;
    trashCarryingCount: number;
  } {
    const level = this.getCurrentLevel();
    const isNewlyAccepted = this.state.enrollmentPhase === 'newly_accepted';

    let nextLocation = '全實驗室自由探索';
    let nextTarget = '已取得《獨立操作許可證》';

    if (isNewlyAccepted) {
      nextLocation = '室外走廊（從主實驗室南門走出）';
      nextTarget = '完成錄取報到，再重新進實驗室';
    } else if (level) {
      nextLocation = level.requiredRoomLabel;
      if (level.id === 'stage1_quiz') {
        nextTarget = '走進【主實驗室大門】參加資格小考';
      } else if (level.id === 'stage2_quiz') {
        nextTarget = '走向【P2 實驗室大門】參加資格小考';
      } else {
        nextTarget = `找【${level.speakerName}】按 E 觸發考核`;
      }
    }

    return {
      stepCode: isNewlyAccepted
        ? '錄取報到中'
        : level
          ? level.code
          : '全部通關',
      objective: isNewlyAccepted
        ? '請先走出室外走廊完成報到，再重新進主實驗室開始正式訓練'
        : level
          ? level.objectiveText
          : '🎉 恭喜通關《微累人生》！可自由探索實驗室並與大家閒聊',
      nextLocation,
      nextTarget,
      approval: this.state.approval,
      sanity: this.state.sanity,
      enrollmentPhase: this.state.enrollmentPhase,
      handsWashed: this.state.handsWashed,
      hasLabCoat: this.state.hasLabCoat,
      hasGloves: this.state.hasGloves,
      isCompleted: this.state.step === 'completed',
      trashDutyActive: this.isTrashDutyActive(),
      trashCollectedCount: this.state.trashCollectedBenches.length,
      trashTotalCount: TOTAL_BENCH_MINI_BINS,
      trashCarryingCount: this.state.trashCarryingCount,
    };
  }

  /** True only after player has been accepted by Prof. Jin AND exited to the corridor once! */
  public isPpeRulesActive(): boolean {
    return this.state.enrollmentPhase === 'active_member';
  }

  /**
   * Evaluates whether the player may walk through a door portal:
   * - Corridor -> Main Lab requires passing Stage 1 Qualification Quiz
   * - While 'prospect' (before Prof. Jin accepts player in Lv.0): inside Main Lab, player can ONLY enter Prof. Jin's Office!
   * - While 'newly_accepted' (just accepted by Prof. Jin): after leaving Prof's Office, player can ONLY exit Main Lab to Corridor!
   * - While 'active_member': all P1 rooms open; P2 Lab still requires Stage 1 Clear + Stage 2 Quiz!
   */
  public evaluateDoorAccess(
    door: DoorPortalConfig,
    profAbsenceMessage: string | null = null
  ): DoorAccessResult {
    if (door.id === 'door_corridor_to_lab' && !this.state.stage1QuizPassed) {
      return {
        allowed: false,
        reason: 'stage1_quiz_required',
        level: QUEST_LEVELS.stage1_quiz,
      };
    }

    // Whenever Prof. Jin is NOT present (before 10:00, after 16:00, weekend, or away teaching class),
    // NOBODY may enter Prof. Jin's Office!
    if (door.id === 'door_lab_to_office' && profAbsenceMessage) {
      return {
        allowed: false,
        reason: 'prof_office_locked',
        message: profAbsenceMessage,
      };
    }

    // Graduate Student Lounge is always freely accessible to the player (no strict gate!)
    if (door.targetRoom === 'grad_lounge' || door.id === 'door_lounge_to_lab') {
      return { allowed: true };
    }

    // Prospect phase (before Prof. Jin accepts player): inside Main Lab, player can enter Prof. Jin's Office, Grad Lounge, or step back out to Corridor!
    if (this.state.enrollmentPhase === 'prospect') {
      if (door.id === 'door_lab_to_p2' || door.id === 'door_lab_to_freezer') {
        return {
          allowed: false,
          reason: 'enrollment_restricted',
          message: '🔒 你尚未獲得金教授收留成為實驗室成員，目前只能前往【金教授辦公室】、【研究生休息室】或退回【室外走廊】！',
        };
      }
      return { allowed: true };
    }

    // Newly accepted phase: after leaving Prof's Office, player MUST exit Main Lab to Corridor first!
    if (this.state.enrollmentPhase === 'newly_accepted') {
      if (door.id === 'door_office_to_lab' || door.id === 'door_lab_to_corridor') {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: 'enrollment_restricted',
        message:
          '🔒 金教授已同意收你為學生！請先從下方南門走出【室外走廊】，下一次進入實驗室才正式開始實驗活動！',
      };
    }

    if (door.id === 'door_lab_to_p2' && !this.state.stage2QuizPassed) {
      const idx = QUEST_ORDER.indexOf(this.state.step);
      const stage2Idx = QUEST_ORDER.indexOf('stage2_quiz');
      if (idx < stage2Idx) {
        const curr = this.getCurrentLevel();
        return {
          allowed: false,
          reason: 'stage1_incomplete',
          message: `🔒 P2 生物安全實驗室尚未解鎖！請先完成 Stage 1 基礎訓練（目前進度：${curr?.code ?? ''}）。`,
        };
      }
      return {
        allowed: false,
        reason: 'stage2_quiz_required',
        level: QUEST_LEVELS.stage2_quiz,
      };
    }

    return { allowed: true };
  }

  /**
   * Checks whether interacting with `npcPresetId` inside `currentRoom` triggers the active main quest!
   * Strictly follows user rule: must encounter the designated NPC INSIDE the designated room.
   */
  public getMatchingQuestForNpc(npcPresetId: string, currentRoom: ZoneId): QuestLevelConfig | null {
    // While newly accepted, player must exit to corridor first before starting Lv.1+!
    if (this.state.enrollmentPhase === 'newly_accepted') return null;

    const level = this.getCurrentLevel();
    if (!level || level.triggerKind !== 'npc') return null;
    if (level.speakerPresetId === npcPresetId && level.requiredRoom === currentRoom) {
      return level;
    }
    return null;
  }

  /**
   * Deducts Sanity (肝指數) on a wrong SOP answer and persists immediately.
   * Returns true if Sanity dropped to 0 (triggering Bad Ending).
   */
  public applySanityPenalty(penalty: number): { sanity: number; isBadEnding: boolean } {
    this.state.sanity = Math.max(0, this.state.sanity - Math.max(0, penalty));
    this.persist();
    return {
      sanity: this.state.sanity,
      isBadEnding: this.state.sanity <= 0,
    };
  }

  public pickBadEnding(): BadEndingVariant {
    const idx = this.state.continueCount % BAD_ENDINGS.length;
    return BAD_ENDINGS[idx];
  }

  /**
   * "喝罐蠻牛重新挑戰" Continue mechanic:
   * - Restores Sanity to 50 (weakened state, lower error tolerance!)
   * - Restores Approval to checkpoint snapshot at the start of current level
   * - Returns checkpoint room & spawn coordinates so player restarts at the current level's start
   */
  public continueFromCheckpoint(): {
    room: ZoneId;
    x: number;
    z: number;
    yaw: number;
  } {
    this.state.sanity = 50;
    this.state.approval = this.state.checkpointApproval;
    this.state.continueCount += 1;
    this.persist();

    const curr = this.getCurrentLevel();
    if (curr) {
      return { ...curr.retrySpawn };
    }
    return { room: 'corridor', x: 0, z: 1.15, yaw: Math.PI };
  }

  /**
   * Marks the current quest level complete, awards PI Approval, unlocks equipment/doors,
   * and triggers Stage 1 -> Stage 2 "週末睡了兩天" full Sanity heal when Lv.2 completes!
   */
  public completeCurrentLevel(): LevelCompletionOutcome | null {
    const completedLevel = this.getCurrentLevel();
    if (!completedLevel) return null;

    let unlockedLabCoat = false;
    let unlockedGloves = false;
    let triggeredWeekendRecovery = false;

    this.state.approval = Math.min(100, this.state.checkpointApproval + completedLevel.approvalReward);
    this.state.checkpointApproval = this.state.approval;

    if (completedLevel.id === 'stage1_quiz') {
      this.state.stage1QuizPassed = true;
    } else if (completedLevel.id === 'lv0_pi_trial') {
      // Prof. Jin accepts player -> must exit to Corridor once; next lab entry activates PPE SOP!
      this.state.enrollmentPhase = 'newly_accepted';
      this.state.handsWashed = false;
      this.state.hasLabCoat = false;
      this.state.hasGloves = false;
      this.state.needsExitWash = false;
      unlockedLabCoat = false;
    } else if (completedLevel.id === 'lv2_instruments') {
      // Stage 1 complete -> hidden "週末睡了兩天" event restores Sanity to 100!
      this.state.sanity = 100;
      this.state.weekendRestSeen = true;
      triggeredWeekendRecovery = true;
    } else if (completedLevel.id === 'stage2_quiz') {
      this.state.stage2QuizPassed = true;
      this.state.handsWashed = true;
      this.state.hasLabCoat = true;
      this.state.hasGloves = true;
      this.state.needsExitWash = true;
      unlockedGloves = true;
    }

    const currIdx = QUEST_ORDER.indexOf(completedLevel.id);
    const nextStep: QuestStepId = QUEST_ORDER[currIdx + 1] ?? 'completed';
    this.state.step = nextStep;

    if (nextStep === 'completed') {
      this.state.approval = 100;
      this.state.checkpointApproval = 100;
    }

    this.persist();

    return {
      completedLevel,
      nextStep,
      unlockedLabCoat,
      unlockedGloves,
      triggeredWeekendRecovery,
      triggeredVictory: nextStep === 'completed',
    };
  }

  // ---------------------------------------------------------------------------
  // Lab Entry / Exit Biosafety SOP & Roaming NPC Scolding (-2 Sanity per encounter)
  // ---------------------------------------------------------------------------

  public onEnteredMainLabFromCorridor(): void {
    if (!this.isPpeRulesActive()) return;
    // Fresh entry from outside corridor: reset handwash state so player performs entry SOP
    if (!this.state.hasLabCoat && !this.state.hasGloves) {
      this.state.handsWashed = false;
      this.state.needsExitWash = false;
      this.persist();
    }
  }

  /**
   * Called when stepping out of Main Lab into Corridor:
   * If player was just accepted by Prof. Jin ('newly_accepted'), transitions them to 'active_member'
   * without any exit penalty so that the NEXT entry into Main Lab begins PPE checks!
   */
  public activateMembershipOnCorridorExit(): boolean {
    if (this.state.enrollmentPhase === 'newly_accepted') {
      this.state.enrollmentPhase = 'active_member';
      this.state.handsWashed = false;
      this.state.hasLabCoat = false;
      this.state.hasGloves = false;
      this.state.needsExitWash = false;
      this.persist();
      return true;
    }
    return false;
  }

  public getStationActionLabel(
    kind: 'sink' | 'coat_rack' | 'glove_box' | 'mini_trash' | 'big_trash'
  ): string {
    if (kind === 'sink') {
      if (this.state.hasGloves) return '清洗手套／洗手';
      if (!this.state.hasLabCoat && this.state.needsExitWash) return '離開前洗手';
      return this.state.handsWashed ? '再次洗手' : '洗手';
    }
    if (kind === 'coat_rack') {
      return this.state.hasLabCoat ? '脫下實驗衣' : '穿上實驗衣';
    }
    if (kind === 'mini_trash') {
      return '收拾桌上小垃圾桶';
    }
    if (kind === 'big_trash') {
      return `倒入大垃圾桶（${this.state.trashCarryingCount}袋）`;
    }
    return this.state.hasGloves ? '脫下手套' : '戴上手套';
  }

  // ---------------------------------------------------------------------------
  // Recurring Weekly Monday Duty: Empty All 4 Bench Mini Trash Bins -> Big Bins
  // ---------------------------------------------------------------------------

  public isTrashDutyActive(): boolean {
    return (
      this.state.enrollmentPhase !== 'prospect' &&
      this.state.trashDutyDay !== null &&
      this.state.trashCompletedDay !== this.state.trashDutyDay
    );
  }

  public canCollectMiniTrash(benchId?: string): boolean {
    if (!this.isTrashDutyActive() || !benchId) return false;
    return !this.state.trashCollectedBenches.includes(benchId);
  }

  public canDumpBigTrash(): boolean {
    return this.isTrashDutyActive() && this.state.trashCarryingCount > 0;
  }

  /**
   * Synchronizes the recurring Monday trash duty with the current in-game calendar day:
   * - Only runs once Prof. Jin has accepted the rookie (enrollmentPhase !== 'prospect').
   * - If the player played on a Monday (trashDutyDay was assigned) and the day rolled past
   *   Monday without finishing, deducts 5 Sanity and dismisses the overdue duty.
   * - On every Monday (dayCounter % 7 === 1), activates that week's duty until cleared or overdue.
   */
  public syncWeeklyTrashDuty(dayCounter: number): TrashDutySyncOutcome {
    if (this.state.enrollmentPhase === 'prospect') {
      return { activatedNewDuty: false, overduePenaltyTriggered: false };
    }

    const currDay = Math.max(0, Math.floor(dayCounter));
    const isMonday = ((currDay % 7) + 7) % 7 === 1;

    // 1. Check whether an earlier Monday's duty expired uncompleted!
    if (
      this.state.trashDutyDay !== null &&
      this.state.trashDutyDay < currDay &&
      this.state.trashCompletedDay !== this.state.trashDutyDay &&
      this.state.trashPenalizedDay !== this.state.trashDutyDay
    ) {
      const overdueDay = this.state.trashDutyDay;
      const { isBadEnding } = this.applySanityPenalty(5);
      this.state.trashPenalizedDay = overdueDay;
      this.state.trashDutyDay = null;
      this.state.trashCollectedBenches = [];
      this.state.trashCarryingCount = 0;

      let activatedNewDuty = false;
      if (isMonday && !isBadEnding && this.state.trashCompletedDay !== currDay) {
        this.state.trashDutyDay = currDay;
        activatedNewDuty = true;
      }
      this.persist();
      return {
        activatedNewDuty,
        overduePenaltyTriggered: true,
        sanityPenalty: 5,
        isBadEnding,
        message: '⚠️ 你是本週值日生，未在週一結束前清理垃圾，扣肝指數 5！',
      };
    }

    // 2. Activate fresh Monday duty when entering/playing on a Monday
    if (
      isMonday &&
      this.state.trashDutyDay !== currDay &&
      this.state.trashCompletedDay !== currDay &&
      this.state.trashPenalizedDay !== currDay
    ) {
      this.state.trashDutyDay = currDay;
      this.state.trashCollectedBenches = [];
      this.state.trashCarryingCount = 0;
      this.persist();
      return {
        activatedNewDuty: true,
        overduePenaltyTriggered: false,
        message:
          '🧹 今天是週一！你是今日值日生，請在週一結束前把四張實驗桌上的小垃圾桶倒進 Bench A／D 末端大垃圾桶！',
      };
    }

    return { activatedNewDuty: false, overduePenaltyTriggered: false };
  }

  public performCollectMiniTrash(benchId: string, stationLabel: string): SopActionResult {
    if (!this.canCollectMiniTrash(benchId)) {
      return {
        ok: false,
        sound: 'locked',
        message: '這個小垃圾桶已經清乾淨囉！',
      };
    }

    this.state.trashCollectedBenches = [...this.state.trashCollectedBenches, benchId];
    this.state.trashCarryingCount = Math.min(TOTAL_BENCH_MINI_BINS, this.state.trashCarryingCount + 1);
    this.persist();

    const collected = this.state.trashCollectedBenches.length;
    if (collected >= TOTAL_BENCH_MINI_BINS) {
      return {
        ok: true,
        sound: 'equip',
        message: `🗑️ 已收齊四張實驗桌的桌上小垃圾桶（${collected}/${TOTAL_BENCH_MINI_BINS}）！請走到 Bench A 或 Bench D 末端的大垃圾桶按 E 倒掉！`,
      };
    }
    return {
      ok: true,
      sound: 'equip',
      message: `🗑️ 已收拾【${stationLabel}】（進度 ${collected}/${TOTAL_BENCH_MINI_BINS}）！可繼續收其他桌，或先倒進 Bench A／D 末端大垃圾桶。`,
    };
  }

  public performDumpBigTrash(stationLabel: string): SopActionResult {
    if (!this.canDumpBigTrash()) {
      return {
        ok: false,
        sound: 'locked',
        message: '手上目前沒有待倒的桌上垃圾喔！請先去收集實驗桌上的小圓桶垃圾。',
      };
    }

    const dumped = this.state.trashCarryingCount;
    this.state.trashCarryingCount = 0;
    const collected = this.state.trashCollectedBenches.length;

    if (collected >= TOTAL_BENCH_MINI_BINS) {
      this.state.trashCompletedDay = this.state.trashDutyDay;
      this.state.trashDutyDay = null;
      this.state.trashCollectedBenches = [];
      this.persist();
      return {
        ok: true,
        sound: 'equip',
        message: `🎉 已將垃圾倒入【${stationLabel}】！本週一值日生倒垃圾任務全數完成，辛苦你了！`,
      };
    }

    this.persist();
    const remain = TOTAL_BENCH_MINI_BINS - collected;
    return {
      ok: true,
      sound: 'equip',
      message: `♻️ 已將 ${dumped} 袋垃圾倒入【${stationLabel}】！還剩 ${remain} 張實驗桌的小垃圾桶未清（進度 ${collected}/${TOTAL_BENCH_MINI_BINS}）。`,
    };
  }

  /** Entry step 1 / Mid-experiment gloved wash / Exit step 3: Wash hands at sink */
  public performWashHands(): SopActionResult {
    if (this.state.hasGloves) {
      this.state.handsWashed = true;
      this.persist();
      return {
        ok: true,
        sound: 'wash',
        message: '🧼 已將戴著的丁腈手套清洗乾淨！（離開實驗室前仍記得脫手套 → 脫實驗衣 → 再洗手）',
      };
    }

    if (!this.state.hasLabCoat && this.state.needsExitWash) {
      this.state.handsWashed = true;
      this.state.needsExitWash = false;
      this.persist();
      return {
        ok: true,
        sound: 'wash',
        message: '🧼 離開前徹底洗手完成！（脫手套 → 脫實驗衣 → 洗手）現在可以安心走出走廊了！',
      };
    }

    this.state.handsWashed = true;
    this.persist();
    if (!this.state.hasLabCoat) {
      return {
        ok: true,
        sound: 'wash',
        message: '🧼 雙手已洗淨！下一步請到門口西南側【實驗衣架】穿上實驗衣。',
      };
    }
    return {
      ok: true,
      sound: 'wash',
      message: '🧼 雙手已清洗乾淨！',
    };
  }

  /** Entry step 2 / Exit step 2: Put on or remove lab coat */
  public performToggleLabCoat(): SopActionResult {
    if (!this.state.hasLabCoat) {
      if (!this.state.handsWashed) {
        return {
          ok: false,
          sound: 'locked',
          message: '⚠️ 順序不對！進實驗室請先到實驗桌末端【洗手台】洗手，再來穿實驗衣！',
        };
      }
      this.state.hasLabCoat = true;
      this.state.needsExitWash = true;
      this.persist();
      return {
        ok: true,
        sound: 'equip',
        labCoatChanged: true,
        message: '🥼 已穿上白色實驗衣！最後一步請到旁邊【丁腈手套站】戴上手套。',
      };
    }

    // Removing lab coat -> must remove gloves FIRST!
    if (this.state.hasGloves) {
      return {
        ok: false,
        sound: 'locked',
        message: '⚠️ 離開順序反了！請先到【丁腈手套站】脫掉最髒的手套，再回來脫實驗衣！',
      };
    }
    this.state.hasLabCoat = false;
    this.state.handsWashed = false;
    this.state.needsExitWash = true;
    this.persist();
    return {
      ok: true,
      sound: 'equip',
      labCoatChanged: true,
      message: '👕 已脫下實驗衣並掛回衣架！離開前最後一步請到【洗手台】徹底洗手。',
    };
  }

  /** Entry step 3 / Exit step 1: Put on or remove nitrile gloves */
  public performToggleGloves(): SopActionResult {
    if (!this.state.hasGloves) {
      if (!this.state.handsWashed) {
        return {
          ok: false,
          sound: 'locked',
          message: '⚠️ 順序不對！進實驗室應依序【① 洗手 → ② 穿實驗衣 → ③ 戴手套】！',
        };
      }
      if (!this.state.hasLabCoat) {
        return {
          ok: false,
          sound: 'locked',
          message: '⚠️ 順序不對！請先到旁邊【實驗衣架】穿上實驗衣，最後才戴手套！',
        };
      }
      this.state.hasGloves = true;
      this.state.needsExitWash = true;
      this.persist();
      return {
        ok: true,
        sound: 'equip',
        glovesChanged: true,
        message: '🧤 已戴上丁腈手套！進場 SOP（洗手 → 實驗衣 → 手套）完成，可以安心活動了！',
      };
    }

    // Removing gloves is Exit step 1!
    this.state.hasGloves = false;
    this.state.needsExitWash = true;
    this.persist();
    return {
      ok: true,
      sound: 'equip',
      glovesChanged: true,
      message: '🧤 已翻脫丁腈手套！離開下一步請到【實驗衣架】脫下實驗衣。',
    };
  }

  public isMissingLabPpe(): boolean {
    if (!this.isPpeRulesActive()) return false;
    return !this.state.handsWashed || !this.state.hasLabCoat || !this.state.hasGloves;
  }

  /**
   * Evaluates exit biosafety SOP AFTER the player steps out from Main Lab into the public Corridor.
   * Only active once player is an 'active_member'.
   */
  public evaluateCorridorExitPenalty(): ExitViolationOutcome {
    if (!this.isPpeRulesActive()) {
      return {
        violated: false,
        missingItems: [],
        sanityPenalty: 0,
        sanity: this.state.sanity,
        isBadEnding: false,
      };
    }

    const missingItems: string[] = [];
    if (this.state.hasGloves) {
      missingItems.push('未脫手套');
    }
    if (this.state.hasLabCoat) {
      missingItems.push('未脫實驗衣');
    }
    if (this.state.needsExitWash || !this.state.handsWashed) {
      missingItems.push('離開前未洗手');
    }

    if (missingItems.length === 0) {
      return {
        violated: false,
        missingItems: [],
        sanityPenalty: 0,
        sanity: this.state.sanity,
        isBadEnding: false,
      };
    }

    const penalty = missingItems.length * 5;
    const { sanity, isBadEnding } = this.applySanityPenalty(penalty);
    return {
      violated: true,
      missingItems,
      sanityPenalty: penalty,
      sanity,
      isBadEnding,
    };
  }

  /**
   * Gentle, zero-penalty reminder when seniors or Kirby spot the player inside
   * the clean Graduate Student Lounge still wearing a lab coat or gloves.
   */
  public getLoungePpeReminder(npcPresetId: string): string | null {
    if (!this.state.hasLabCoat && !this.state.hasGloves) return null;

    const wearing =
      this.state.hasLabCoat && this.state.hasGloves
        ? '穿著實驗衣又戴著手套'
        : this.state.hasLabCoat
          ? '穿著實驗衣'
          : '戴著手套';

    switch (npcPresetId) {
      case 'preset_senior':
        return `💬 小英學姊提醒：「欸，休息室這邊會吃飯跟午睡喔，你還${wearing}，下次進來記得先在實驗室脫掉啦～（不扣點）」`;
      case 'preset_assistant':
        return `💬 卡比提醒：「嘿同學！進休息室記得把實驗衣跟手套留在外面喔，你現在還${wearing}，小心把菌配便當吃下去啦～（不扣點）」`;
      case 'preset_senior_jialing':
        return `💬 佳玲學姊淡淡提醒：「……這裡是清潔休息區。你還${wearing}，下次進來前先脫掉。（不扣點）」`;
      case 'preset_senior_qijun':
        return `💬 騎雞學長小聲提醒：「那個……你還${wearing}進來，休息室會吃東西，記得下次先去實驗室門口脫一下喔……（不扣點）」`;
      case 'preset_senior_xiaoping':
        return `💬 小瓶學長笑著提醒：「哈哈，進休息室放鬆就別${wearing}啦，等等回實驗室記得脫掉比較衛生喔！（不扣點）」`;
      default:
        return null;
    }
  }

  public canNpcScold(npcPresetId: string): boolean {
    return SCOLDING_NPC_IDS.has(npcPresetId);
  }

  /**
   * Called once per encounter when Prof. Jin, Ying Senior, Qiji Senior, or Kirby
   * bumps into an unequipped player wandering inside Main Lab / P2 Lab (after 20s entry grace).
   * Deducts 2 Sanity and returns character-specific reprimand text.
   */
  public scoldPlayerForMissingPpe(npcPresetId: string): ScoldOutcome | null {
    if (!this.canNpcScold(npcPresetId) || !this.isMissingLabPpe()) {
      return null;
    }

    const missingParts: string[] = [];
    if (!this.state.handsWashed) missingParts.push('沒洗手');
    if (!this.state.hasLabCoat) missingParts.push('沒穿實驗衣');
    if (!this.state.hasGloves) missingParts.push('沒戴手套');
    const missing = missingParts.join('、');

    const { sanity, isBadEnding } = this.applySanityPenalty(2);

    const linesByNpc: Record<string, { speaker: string; text: string }> = {
      preset_professor: {
        speaker: '金教授',
        text: `😠 金教授譴責：「在實驗室晃來晃去竟然${missing}？！快去洗手穿戴整齊！」（肝指數 -2）`,
      },
      preset_senior: {
        speaker: '小英學姊',
        text: `😤 小英學姊譴責：「菜鳥！${missing}還敢在實驗室亂晃？別搞髒我的樣本！」（肝指數 -2）`,
      },
      preset_senior_xiaoping: {
        speaker: '小瓶學長',
        text: `🙂 小瓶學長笑咪咪提醒：「同學，${missing}可不行喔，待會跟老師聊天時我可能會不小心提到你喔～」（肝指數 -2）`,
      },
      preset_senior_jialing: {
        speaker: '佳玲學姊',
        text: `😐 佳玲學姊冷冷瞪了一眼：「……${missing}。不合規定。」（肝指數 -2）`,
      },
      preset_senior_qijun: {
        speaker: '騎雞學長',
        text: `😰 騎雞學長譴責：「拜託快去洗手穿實驗衣戴手套啦，你${missing}害我好焦慮……」（肝指數 -2）`,
      },
      preset_assistant: {
        speaker: '卡比',
        text: `🤨 卡比譴責：「欸菜鳥！別學資深助理穿便服，你${missing}快去門口穿好！」（肝指數 -2）`,
      },
    };

    const chosen = linesByNpc[npcPresetId] ?? {
      speaker: '實驗室前輩',
      text: `⚠️ 前輩譴責：「在實驗室${missing}違反安全規範！」（肝指數 -2）`,
    };

    return {
      speaker: chosen.speaker,
      message: chosen.text,
      sanity,
      isBadEnding,
    };
  }

  public saveClockTime(day: number, minute: number): void {
    this.state.clockDay = Math.max(0, Math.floor(day));
    this.state.clockMinute = Math.max(0, Math.min(1439, Math.floor(minute)));
    this.persist();
  }

  public resetAllProgress(): GameProgressState {
    this.state = createInitialGameProgress();
    SaveManager.saveGameProgress(this.state);
    return this.state;
  }

  private persist(): void {
    SaveManager.saveGameProgress(this.state);
  }
}
