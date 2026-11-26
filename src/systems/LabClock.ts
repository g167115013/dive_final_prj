export type ProfessorAbsenceReason = 'not_arrived' | 'off_work' | 'in_class' | 'lunch' | null;

export interface TimeRange {
  startMin: number;
  endMin: number;
}

interface DailyRandomSchedule {
  dayIndex: number; // Monotonic day counter (0, 1, 2, ...)
  profClassSlot: TimeRange | null;
  profLunchSlot: TimeRange | null;
  yingEndMin: number; // Weekday: 17:00 (1020) or occasional late night 20:00 (1200)
  yingWeekendSlot: TimeRange | null; // Weekend: occasional 1-2h daytime visit
  xiaopingWeekendSlot: TimeRange; // Weekend: comes 1 hour every Sat/Sun to prep next week's experiments
  kirbyEndMin: number; // Weekday: 18:00 (1080) or occasional long experiment until 21:00 (1260)
  gradClassSlots: Record<string, TimeRange | null>;
  /** Individual random lunch slots (12:00-14:00) for lab members */
  memberLunchSlots: Record<string, TimeRange | null>;
  /** Whether a lab member eats & naps in grad_lounge during lunch instead of going out */
  memberLunchInLounge: Record<string, boolean>;
}

const WEEKDAY_LABELS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

const LUNCH_MEMBERS = [
  'preset_senior',
  'preset_assistant',
  'preset_senior_xiaoping',
  'preset_senior_qijun',
  'preset_senior_jialing',
  'preset_undergrad_xiaoyu',
  'preset_undergrad_shiqi',
];

/**
 * In-Game Microbiology Lab Clock & Randomized NPC Attendance Scheduler.
 *
 * Schedule Rules:
 * - 金教授 (preset_professor): Mon–Fri 10:00–16:00; random class slot + random lunch between 11:00–14:00
 * - 小英學姊 (preset_senior, PhD): Mon–Fri 10:30–17:00 (occasionally stays late until 20:00);
 *   Sat–Sun occasionally drops by during daytime for 1–2 hours; random lunch 12:00–14:00
 * - 卡比 (preset_assistant): Mon–Fri 09:30–18:00 (occasionally stays late up to 21:00 for long experiments);
 *   NEVER comes on weekends; random lunch 12:00–14:00
 * - 研究生 (騎雞學長, 佳玲學姊): Mon–Fri 09:00–17:00; random class slot + random lunch 12:00–14:00
 * - 大專生 (小魚, 詩琦): Mon, Tue, Fri 12:00–17:00 only; random lunch 12:00–14:00
 * - 王老師 (preset_teacher_wang): Random presence at ANY time of day/week, but not always there
 */
export class LabClock {
  /** Monotonic day counter starting at 1 = Monday (dayOfWeek = dayCounter % 7, where 0=Sun, 1=Mon..6=Sat) */
  private dayCounter: number;
  /** Minute of day [0, 1440) */
  private minuteOfDay: number;
  /** In-game minutes elapsed per real-world second */
  private readonly minutesPerRealSec = 1.0;

  private dailyCache = new Map<number, DailyRandomSchedule>();

  // Teacher Wang's independent roving presence state (any time, on/off randomly)
  private wangPresent = true;
  private wangNextToggleTotalMin = 0;

  constructor(initialDayCounter = 1, initialMinuteOfDay = 10 * 60 + 15) {
    this.dayCounter = Math.max(0, Math.floor(initialDayCounter));
    this.minuteOfDay = ((initialMinuteOfDay % 1440) + 1440) % 1440;

    // Initialize Teacher Wang's first random corridor presence window
    this.wangPresent = Math.random() < 0.72;
    this.wangNextToggleTotalMin = this.getTotalMinutes() + 25 + Math.random() * 25;
  }

  public getDayCounter(): number {
    return this.dayCounter;
  }

  /** 0 = 週日, 1 = 週一, 2 = 週二, 3 = 週三, 4 = 週四, 5 = 週五, 6 = 週六 */
  public getDayOfWeek(): number {
    return ((this.dayCounter % 7) + 7) % 7;
  }

  public getMinuteOfDay(): number {
    return this.minuteOfDay;
  }

  public getTotalMinutes(): number {
    return this.dayCounter * 1440 + this.minuteOfDay;
  }

  public getFormattedTime(): {
    weekdayLabel: string;
    timeLabel: string;
    periodIcon: string;
    fullLabel: string;
  } {
    const dow = this.getDayOfWeek();
    const weekdayLabel = WEEKDAY_LABELS[dow];
    const totalMin = Math.floor(this.minuteOfDay);
    const hh = String(Math.floor(totalMin / 60)).padStart(2, '0');
    const mm = String(totalMin % 60).padStart(2, '0');
    const hour = totalMin / 60;
    const periodIcon = hour >= 6 && hour < 17 ? '☀️' : hour >= 17 && hour < 20 ? '🌆' : '🌙';
    return {
      weekdayLabel,
      timeLabel: `${hh}:${mm}`,
      periodIcon,
      fullLabel: `${periodIcon} ${weekdayLabel} ${hh}:${mm}`,
    };
  }

  public update(dt: number, paused: boolean): void {
    if (paused) return;
    const safeDt = Math.min(dt, 0.05);
    this.advanceMinutes(safeDt * this.minutesPerRealSec);
  }

  public advanceMinutes(deltaMin: number): void {
    if (deltaMin <= 0) return;
    this.minuteOfDay += deltaMin;
    while (this.minuteOfDay >= 1440) {
      this.minuteOfDay -= 1440;
      this.dayCounter += 1;
    }
    this.updateTeacherWangRoving();
  }

  /** Jumps to next day at 10:00 (useful when lab is closed or waiting for next workday) */
  public skipToNextMorning(): void {
    this.dayCounter += 1;
    this.minuteOfDay = 10 * 60;
    this.wangPresent = Math.random() < 0.65;
    this.wangNextToggleTotalMin = this.getTotalMinutes() + 20 + Math.random() * 30;
  }

  /** Jumps to next Monday 10:30 (used after Stage 1 -> Stage 2 "週末睡了兩天" event) */
  public skipToMondayMorning(): void {
    const dow = this.getDayOfWeek();
    const daysUntilMon = dow === 1 ? 7 : (8 - dow) % 7;
    this.dayCounter += daysUntilMon;
    this.minuteOfDay = 10 * 60 + 30;
    this.wangPresent = Math.random() < 0.65;
    this.wangNextToggleTotalMin = this.getTotalMinutes() + 25 + Math.random() * 25;
  }

  public resetToInitial(): void {
    this.dayCounter = 1; // Monday
    this.minuteOfDay = 10 * 60 + 15;
    this.dailyCache.clear();
    this.wangPresent = true;
    this.wangNextToggleTotalMin = this.getTotalMinutes() + 30;
  }

  // ---------------------------------------------------------------------------
  // Professor Jin Office Attendance & Reason Queries
  // ---------------------------------------------------------------------------

  /**
   * Returns null if Prof. Jin is currently present in the lab/office,
   * or the exact reason she is absent ('not_arrived' | 'off_work' | 'in_class' | 'lunch').
   */
  public getProfessorAbsenceReason(): ProfessorAbsenceReason {
    const dow = this.getDayOfWeek();
    const isWeekday = dow >= 1 && dow <= 5;
    if (!isWeekday) {
      return this.minuteOfDay < 12 * 60 ? 'not_arrived' : 'off_work';
    }

    if (this.minuteOfDay < 10 * 60) {
      return 'not_arrived';
    }
    if (this.minuteOfDay >= 16 * 60) {
      return 'off_work';
    }

    const daily = this.getOrCreateDailySchedule(this.dayCounter);
    if (daily.profLunchSlot && this.inRange(this.minuteOfDay, daily.profLunchSlot)) {
      return 'lunch';
    }
    if (daily.profClassSlot && this.inRange(this.minuteOfDay, daily.profClassSlot)) {
      return 'in_class';
    }

    return null;
  }

  /**
   * Office access rule: Prof. Jin's Office is open whenever EITHER
   * 金教授 OR 小瓶學長 is currently present!
   */
  public isOfficeOpen(): boolean {
    return (
      this.isNpcPresent('preset_professor') ||
      this.isNpcPresent('preset_senior_xiaoping')
    );
  }

  public getOfficeClosedMessage(): string | null {
    if (this.isOfficeOpen()) return null;

    const reason = this.getProfessorAbsenceReason();
    const dow = this.getDayOfWeek();
    const isWeekend = dow === 0 || dow === 6;
    if (isWeekend) {
      return '🔒 今天是週末，金教授與小瓶學長目前都不在辦公室！';
    }
    if (reason === 'not_arrived') {
      return '🔒 金教授與小瓶學長都還沒來，辦公室目前未開放！';
    }
    if (reason === 'off_work') {
      return '🔒 金教授與小瓶學長都已下班，現在不在辦公室！（16:00 下班）';
    }
    if (reason === 'lunch') {
      return '🔒 金教授與小瓶學長都去吃午飯了，現在不在辦公室！';
    }
    return '🔒 金教授去上課且小瓶學長目前也不在，辦公室暫時關閉！';
  }

  // ---------------------------------------------------------------------------
  // Per-NPC Presence Check
  // ---------------------------------------------------------------------------

  public isNpcPresent(presetId: string): boolean {
    const dow = this.getDayOfWeek();
    const isWeekday = dow >= 1 && dow <= 5;
    const min = this.minuteOfDay;
    const daily = this.getOrCreateDailySchedule(this.dayCounter);

    // Everyone (except Teacher Wang & weekend brief visits) randomly takes lunch during 12:00–14:00:
    // ~50% of students/Kirby eat bento & nap inside grad_lounge instead of leaving the building!
    const lunchSlot = daily.memberLunchSlots[presetId];
    if (isWeekday && lunchSlot && this.inRange(min, lunchSlot)) {
      if (!daily.memberLunchInLounge[presetId]) {
        return false;
      }
    }

    switch (presetId) {
      case 'preset_professor':
        return this.getProfessorAbsenceReason() === null;

      case 'preset_senior_xiaoping': {
        // 小瓶學長：週一到五 08:30 ~ 16:00；週六日每天都會來 1 小時準備下週實驗
        if (isWeekday) {
          return min >= 8 * 60 + 30 && min < 16 * 60;
        }
        return this.inRange(min, daily.xiaopingWeekendSlot);
      }

      case 'preset_senior': {
        // 小英學姊（博班生）：
        // 週一到五 10:30 ~ 17:00（偶爾實驗晚到 20:00）；週六日偶爾白天出現 1~2 小時
        if (isWeekday) {
          return min >= 10 * 60 + 30 && min < daily.yingEndMin;
        }
        return daily.yingWeekendSlot !== null && this.inRange(min, daily.yingWeekendSlot);
      }

      case 'preset_assistant': {
        // 卡比（助理）：週一到五 09:30 ~ 18:00（偶爾因長時間實驗留到 21:00），週末絕對不會來
        if (!isWeekday) return false;
        return min >= 9 * 60 + 30 && min < daily.kirbyEndMin;
      }

      case 'preset_senior_qijun':
      case 'preset_senior_jialing': {
        // 其他研究生：週一到五 09:00 ~ 17:00，中間偶爾隨機去上課不在
        if (!isWeekday) return false;
        if (min < 9 * 60 || min >= 17 * 60) return false;
        const classSlot = daily.gradClassSlots[presetId];
        if (classSlot && this.inRange(min, classSlot)) return false;
        return true;
      }

      case 'preset_undergrad_xiaoyu':
      case 'preset_undergrad_shiqi': {
        // 大專生（小魚、詩琦）：僅週一、週二、週五 中午 12:00 ~ 下午 17:00
        const isUndergradDay = dow === 1 || dow === 2 || dow === 5;
        return isUndergradDay && min >= 12 * 60 && min < 17 * 60;
      }

      case 'preset_teacher_wang': {
        // 王老師：無時無刻都可能出現，但不是永遠都在（隨機巡邏出現）
        return this.wangPresent;
      }

      default:
        return isWeekday && min >= 9 * 60 && min < 17 * 60;
    }
  }

  /**
   * Returns a lounge lunch/nap status label when a student or Kirby is spending their
   * 12:00–14:00 lunch break inside the Graduate Student Lounge eating or taking a nap.
   */
  public getNpcLoungeBreakLabel(presetId: string): string | null {
    const dow = this.getDayOfWeek();
    const isWeekday = dow >= 1 && dow <= 5;
    if (!isWeekday) return null;

    const daily = this.getOrCreateDailySchedule(this.dayCounter);
    const lunchSlot = daily.memberLunchSlots[presetId];
    if (!lunchSlot || !daily.memberLunchInLounge[presetId]) return null;
    if (!this.inRange(this.minuteOfDay, lunchSlot)) return null;

    const midpoint = (lunchSlot.startMin + lunchSlot.endMin) * 0.5;
    return this.minuteOfDay < midpoint ? '在休息室吃午飯 🍱' : '午休趴桌小睡中 💤';
  }

  // ---------------------------------------------------------------------------
  // Internal Random Daily Schedule Generation
  // ---------------------------------------------------------------------------

  private updateTeacherWangRoving(): void {
    const nowTotal = this.getTotalMinutes();
    while (nowTotal >= this.wangNextToggleTotalMin) {
      const nextPresent = !this.wangPresent ? Math.random() < 0.72 : Math.random() < 0.28;
      this.wangPresent = nextPresent;
      const duration = nextPresent
        ? 25 + Math.random() * 30 // Stays on corridor 25–55 game mins
        : 15 + Math.random() * 25; // Away 15–40 game mins
      this.wangNextToggleTotalMin += duration;
    }
  }

  private getOrCreateDailySchedule(dayIndex: number): DailyRandomSchedule {
    const existing = this.dailyCache.get(dayIndex);
    if (existing) return existing;

    const dow = ((dayIndex % 7) + 7) % 7;
    const isWeekday = dow >= 1 && dow <= 5;

    // 1. Prof. Jin random lunch slot (flexible: anywhere between 11:00–14:00, ~50–60 mins)
    let profLunchSlot: TimeRange | null = null;
    if (isWeekday) {
      const lunchDur = 45 + Math.floor(Math.random() * 20); // 45..64 mins
      const lunchStart = 11 * 60 + Math.floor(Math.random() * (180 - lunchDur)); // 11:00..(14:00 - dur)
      profLunchSlot = {
        startMin: lunchStart,
        endMin: lunchStart + lunchDur,
      };
    }

    // 2. Prof. Jin random class slot (Mon–Fri within 10:00–16:00)
    // Keep Day 1 morning (10:00–11:00) clear so first-time player isn't immediately blocked on arrival
    let profClassSlot: TimeRange | null = null;
    if (isWeekday && Math.random() < 0.42) {
      const possibleStarts = dayIndex === 1 ? [11, 13, 14] : [10, 11, 13, 14];
      const startHour = possibleStarts[Math.floor(Math.random() * possibleStarts.length)];
      const durHours = Math.random() < 0.55 ? 1 : 2;
      profClassSlot = {
        startMin: startHour * 60,
        endMin: Math.min(16 * 60, (startHour + durHours) * 60),
      };
    }

    // 3. Ying Senior (PhD): weekdays usually until 17:00, occasionally late experiment until 20:00
    const yingEndMin = Math.random() < 0.35 ? 20 * 60 : 17 * 60;

    // Weekend: occasionally drops by during daytime (09:00–16:00) for 1–2 hours
    let yingWeekendSlot: TimeRange | null = null;
    if (!isWeekday && Math.random() < 0.48) {
      const startHour = 9 + Math.floor(Math.random() * 7); // 9..15
      const durMin = 60 + Math.floor(Math.random() * 61); // 60..120 mins (1~2 hrs)
      yingWeekendSlot = {
        startMin: startHour * 60,
        endMin: startHour * 60 + durMin,
      };
    }

    // 3b. Xiaoping Senior (exec-master): comes 1 hour every Saturday & Sunday (09:00–16:00)
    const xpStartHour = 9 + Math.floor(Math.random() * 7); // 9..15
    const xiaopingWeekendSlot: TimeRange = {
      startMin: xpStartHour * 60,
      endMin: xpStartHour * 60 + 60,
    };

    // 4. Kirby (Assistant): Mon–Fri 09:30–18:00, occasionally stays late (up to 21:00) for long experiments
    const kirbyEndMin = Math.random() < 0.3 ? 21 * 60 : 18 * 60;

    // 5. Grad students (Qiji, Jialing): occasional random 1.5–2h class during 09:00–17:00
    const gradClassSlots: Record<string, TimeRange | null> = {};
    for (const gradId of ['preset_senior_qijun', 'preset_senior_jialing']) {
      if (isWeekday && Math.random() < 0.5) {
        const startHour = 10 + Math.floor(Math.random() * 5); // 10..14
        const durMin = Math.random() < 0.5 ? 90 : 120;
        gradClassSlots[gradId] = {
          startMin: startHour * 60,
          endMin: Math.min(17 * 60, startHour * 60 + durMin),
        };
      } else {
        gradClassSlots[gradId] = null;
      }
    }

    // 6. Random lunch break (12:00–14:00, 40–60 mins) for every lab member on weekdays
    // Students & Kirby (~55%) often eat bento & nap right inside grad_lounge!
    const memberLunchSlots: Record<string, TimeRange | null> = {};
    const memberLunchInLounge: Record<string, boolean> = {};
    for (const memberId of LUNCH_MEMBERS) {
      if (isWeekday) {
        const dur = 40 + Math.floor(Math.random() * 21); // 40..60 mins
        const start = 12 * 60 + Math.floor(Math.random() * (120 - dur)); // 12:00..(14:00 - dur)
        memberLunchSlots[memberId] = {
          startMin: start,
          endMin: start + dur,
        };
        memberLunchInLounge[memberId] =
          memberId !== 'preset_senior_xiaoping' && Math.random() < 0.55;
      } else {
        memberLunchSlots[memberId] = null;
        memberLunchInLounge[memberId] = false;
      }
    }

    const schedule: DailyRandomSchedule = {
      dayIndex,
      profClassSlot,
      profLunchSlot,
      yingEndMin,
      yingWeekendSlot,
      xiaopingWeekendSlot,
      kirbyEndMin,
      gradClassSlots,
      memberLunchSlots,
      memberLunchInLounge,
    };
    this.dailyCache.set(dayIndex, schedule);
    return schedule;
  }

  private inRange(min: number, range: TimeRange): boolean {
    return min >= range.startMin && min < range.endMin;
  }
}
