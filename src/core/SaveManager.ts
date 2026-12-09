import {
  CHARACTER_PRESETS,
  cloneCharacterConfig,
  type CharacterConfig,
} from '../data/characterRoster';
import { QUEST_ORDER, type QuestStepId } from '../data/quests';

const STORAGE_KEY = 'microbio_lab_save_v1';
const SAVE_VERSION = 1;

export type EnrollmentPhase = 'prospect' | 'newly_accepted' | 'active_member';

export interface GameProgressState {
  step: QuestStepId;
  /**
   * Membership lifecycle:
   * - 'prospect': before Prof. Jin accepts player in Lv.0 (cannot touch lab coat/gloves, can only visit Prof's office)
   * - 'newly_accepted': accepted by Prof. Jin, must exit Main Lab to Corridor once before active rules begin
   * - 'active_member': full lab member; starting next entry into Main Lab, wash/coat/gloves SOP & scolding are active!
   */
  enrollmentPhase: EnrollmentPhase;
  /** PI 滿意度 (0 ~ 100) */
  approval: number;
  /** Approval snapshot at start of current quest step (restored on Continue so players can't farm points) */
  checkpointApproval: number;
  /** 肝指數 (0 ~ 100) */
  sanity: number;
  /** Whether player washed hands before donning / after doffing */
  handsWashed: boolean;
  /** True after donning PPE until player finishes exit wash after removing gloves & coat */
  needsExitWash: boolean;
  /** Currently wearing white lab coat */
  hasLabCoat: boolean;
  /** Currently wearing nitrile gloves */
  hasGloves: boolean;
  /** Main Lab entrance unlocked */
  stage1QuizPassed: boolean;
  /** P2 Lab entrance unlocked */
  stage2QuizPassed: boolean;
  /** Whether the Stage 1 -> 2 weekend recovery event has been seen */
  weekendRestSeen: boolean;
  /** Number of times player drank Red Bull ("喝罐蠻牛重新挑戰") */
  continueCount: number;
  /** Persisted in-game calendar day counter (1 = Mon, 2 = Tue, ..., 7 = Sun) */
  clockDay: number;
  /** Persisted in-game minute of day (0..1439) */
  clockMinute: number;
  /** Monday dayCounter currently assigned for weekly trash duty (null if none pending) */
  trashDutyDay: number | null;
  /** Bench IDs whose tabletop mini bins have been collected for current Monday duty */
  trashCollectedBenches: string[];
  /** Number of collected mini-bin bags currently carried in hand waiting to be dumped */
  trashCarryingCount: number;
  /** Last Monday dayCounter on which trash duty was completed */
  trashCompletedDay: number | null;
  /** Last Monday dayCounter on which overdue penalty (-5 Sanity) was applied */
  trashPenalizedDay: number | null;
}

export interface SaveDataV1 {
  version: number;
  updatedAt: string;
  playerProfile: CharacterConfig;
  gameProgress?: GameProgressState;
}

function getDefaultRookieConfig(): CharacterConfig {
  const rookie = CHARACTER_PRESETS.find((p) => p.role === 'rookie') ?? CHARACTER_PRESETS[0];
  return cloneCharacterConfig(rookie.config);
}

export function createInitialGameProgress(): GameProgressState {
  return {
    step: 'stage1_quiz',
    enrollmentPhase: 'prospect',
    approval: 0,
    checkpointApproval: 0,
    sanity: 100,
    handsWashed: false,
    needsExitWash: false,
    hasLabCoat: false,
    hasGloves: false,
    stage1QuizPassed: false,
    stage2QuizPassed: false,
    weekendRestSeen: false,
    continueCount: 0,
    clockDay: 1,
    clockMinute: 10 * 60 + 15,
    trashDutyDay: null,
    trashCollectedBenches: [],
    trashCarryingCount: 0,
    trashCompletedDay: null,
    trashPenalizedDay: null,
  };
}

/**
 * Versioned browser localStorage persistence manager (SPEC.md §1 & §2).
 * Handles both player avatar profile AND 《微累人生》 game progress safely.
 */
export class SaveManager {
  private static readRawPayload(): Partial<SaveDataV1> | null {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<SaveDataV1> | null;
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  private static writeRawPayload(payload: SaveDataV1): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
      console.warn('Failed to persist save data to localStorage:', err);
    }
  }

  public static hasPlayerProfile(): boolean {
    return this.loadPlayerProfile() !== null;
  }

  public static loadPlayerProfile(): CharacterConfig | null {
    const parsed = this.readRawPayload();
    if (!parsed || !parsed.playerProfile) return null;

    const defaults = getDefaultRookieConfig();
    const merged: CharacterConfig = {
      ...defaults,
      ...parsed.playerProfile,
      id: 'player_rookie',
      role: 'rookie',
    };

    merged.name =
      typeof merged.name === 'string' && merged.name.trim().length > 0
        ? merged.name.trim().slice(0, 16)
        : defaults.name;

    return merged;
  }

  public static savePlayerProfile(profile: CharacterConfig): void {
    const existing = this.readRawPayload();
    const cleanProfile: CharacterConfig = {
      ...cloneCharacterConfig(profile),
      id: 'player_rookie',
      role: 'rookie',
      name: profile.name.trim().slice(0, 16) || '碩一新生',
    };

    const payload: SaveDataV1 = {
      version: SAVE_VERSION,
      updatedAt: new Date().toISOString(),
      playerProfile: cleanProfile,
      gameProgress: existing?.gameProgress ?? createInitialGameProgress(),
    };
    this.writeRawPayload(payload);
  }

  public static loadGameProgress(): GameProgressState {
    const parsed = this.readRawPayload();
    const base = createInitialGameProgress();
    const saved = parsed?.gameProgress;
    if (!saved || typeof saved !== 'object') return base;

    const step: QuestStepId = QUEST_ORDER.includes(saved.step as QuestStepId)
      ? (saved.step as QuestStepId)
      : 'stage1_quiz';

    const validPhases: EnrollmentPhase[] = ['prospect', 'newly_accepted', 'active_member'];
    const inferredPhase: EnrollmentPhase =
      step === 'stage1_quiz' || step === 'lv0_pi_trial' ? 'prospect' : 'active_member';
    const enrollmentPhase: EnrollmentPhase = validPhases.includes(
      saved.enrollmentPhase as EnrollmentPhase
    )
      ? (saved.enrollmentPhase as EnrollmentPhase)
      : inferredPhase;

    const clamp = (v: unknown, fallback: number, min = 0, max = 100): number =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;

    const optionalDay = (v: unknown): number | null =>
      typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : null;

    const validBenchIds = new Set(['Bench_A', 'Bench_B', 'Bench_C', 'Bench_D']);
    const collectedBenches = Array.isArray(saved.trashCollectedBenches)
      ? Array.from(
          new Set(
            saved.trashCollectedBenches.filter(
              (id): id is string => typeof id === 'string' && validBenchIds.has(id)
            )
          )
        )
      : [];

    return {
      step,
      enrollmentPhase,
      approval: clamp(saved.approval, base.approval, 0, 100),
      checkpointApproval: clamp(saved.checkpointApproval, base.checkpointApproval, 0, 100),
      sanity: clamp(saved.sanity, base.sanity, 0, 100),
      handsWashed: Boolean(saved.handsWashed),
      needsExitWash: Boolean(saved.needsExitWash),
      hasLabCoat: Boolean(saved.hasLabCoat),
      hasGloves: Boolean(saved.hasGloves),
      stage1QuizPassed: Boolean(saved.stage1QuizPassed),
      stage2QuizPassed: Boolean(saved.stage2QuizPassed),
      weekendRestSeen: Boolean(saved.weekendRestSeen),
      continueCount: clamp(saved.continueCount, 0, 0, 999),
      clockDay: clamp(saved.clockDay, base.clockDay, 0, 99999),
      clockMinute: clamp(saved.clockMinute, base.clockMinute, 0, 1439),
      trashDutyDay: optionalDay(saved.trashDutyDay),
      trashCollectedBenches: collectedBenches,
      trashCarryingCount: clamp(saved.trashCarryingCount, 0, 0, 4),
      trashCompletedDay: optionalDay(saved.trashCompletedDay),
      trashPenalizedDay: optionalDay(saved.trashPenalizedDay),
    };
  }

  public static saveGameProgress(progress: GameProgressState): void {
    const existingProfile = this.loadPlayerProfile() ?? getDefaultRookieConfig();
    const payload: SaveDataV1 = {
      version: SAVE_VERSION,
      updatedAt: new Date().toISOString(),
      playerProfile: {
        ...existingProfile,
        hasLabCoat: progress.hasLabCoat,
        hasGloves: progress.hasGloves,
      },
      gameProgress: { ...progress },
    };
    this.writeRawPayload(payload);
  }

  public static resetGameProgress(): GameProgressState {
    const fresh = createInitialGameProgress();
    this.saveGameProgress(fresh);
    return fresh;
  }

  public static clearPlayerProfile(): void {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }

  /** Clears ALL game save data stored in localStorage so the game restarts from a clean slate. */
  public static clearAllData(): void {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.clear();
    } catch {
      // ignore storage errors
    }
  }

  public static createDefaultProfile(): CharacterConfig {
    return getDefaultRookieConfig();
  }
}
