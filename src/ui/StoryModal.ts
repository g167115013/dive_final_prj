import {
  VICTORY_ENDING,
  WEEKEND_RECOVERY_EVENT,
  type BadEndingVariant,
  type QuestLevelConfig,
} from '../data/quests';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getSanityColorClass(sanity: number): string {
  if (sanity <= 25) return 'danger';
  if (sanity <= 50) return 'warn';
  return 'healthy';
}

export interface QuestModalStats {
  approval: number;
  sanity: number;
}

/**
 * Unified DOM Modal Suite for 《微累人生》 (Life in Microbiology Lab):
 * - Post-onboarding Stage 1 exam prompt
 * - NPC casual & seniority-rule dialogues
 * - Stage 1/2 Qualification Quizzes & Lv.0–Lv.4 SOP Challenges with live Approval/Sanity bars
 * - Stage 1 -> 2 "週末睡了兩天" full Sanity recovery event
 * - Bad Ending + "喝罐蠻牛重新挑戰" Continue modal
 * - Victory "獨立操作許可證" certificate modal
 */
export class StoryModal {
  private readonly host: HTMLElement;
  private rootEl: HTMLElement | null = null;
  private activeCleanupFns: Array<() => void> = [];

  constructor(host: HTMLElement) {
    this.host = host;
  }

  public isOpen(): boolean {
    return this.rootEl !== null;
  }

  public close(): void {
    for (const fn of this.activeCleanupFns) {
      fn();
    }
    this.activeCleanupFns = [];

    if (this.rootEl && this.rootEl.parentElement) {
      this.rootEl.parentElement.removeChild(this.rootEl);
    }
    this.rootEl = null;
  }

  private mountBackdrop(html: string, customClass = 'story-backdrop'): HTMLElement {
    this.close();
    const el = document.createElement('div');
    el.className = customClass;
    el.innerHTML = html;
    this.host.appendChild(el);
    this.rootEl = el;
    return el;
  }

  /**
   * Registers modal-scoped keyboard shortcuts (e.g. Y/N, A/B/C, 1/2/3, Enter/Space/Esc)
   * with a brief debounce guard so the keypress that opened the modal never misfires.
   */
  private bindKeyShortcuts(getHandlers: () => Record<string, (() => void) | undefined>): void {
    const mountedAt = performance.now();
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (performance.now() - mountedAt < 150) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

      let key = '';
      if (e.code.startsWith('Key')) {
        key = e.code.slice(3).toLowerCase();
      } else if (e.code.startsWith('Digit')) {
        key = e.code.slice(5);
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        key = 'enter';
      } else if (e.code === 'Space') {
        key = 'space';
      } else if (e.code === 'Escape') {
        key = 'escape';
      }
      if (!key) return;

      const fn = getHandlers()[key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    this.activeCleanupFns.push(() => window.removeEventListener('keydown', onKeyDown));
  }

  // ---------------------------------------------------------------------------
  // 1. First-Time Post-Customization Exam Prompt
  // ---------------------------------------------------------------------------

  public openOnboardingExamPrompt(
    playerName: string,
    onStartExamNow: () => void,
    onExploreCorridor: () => void
  ): void {
    const el = this.mountBackdrop(`
      <div class="story-card story-welcome" role="dialog" aria-modal="true" aria-label="歡迎來到微累人生">
        <div class="story-badge-row">
          <span class="story-pill accent">《微累人生》Life in Microbiology Lab</span>
          <span class="story-pill warn">🚪 門禁鎖定中</span>
        </div>
        <h2 class="story-title">歡迎報到，${escapeHtml(playerName)}！</h2>
        <div class="story-body">
          <p>你剛抵達微生物實驗室外的走廊。不過在踏進實驗室、去找<strong>金教授</strong>面談爭取收留之前，必須先通過<strong>【Stage 1 基礎安全資格小考】</strong>才能解鎖大門！</p>
          <div class="story-rule-grid">
            <div class="story-rule-item">
              <span class="rule-icon">⭐</span>
              <div>
                <strong>PI 滿意度（0 ➔ 100）</strong>
                <p>通過資格考與各關卡 SOP 檢定累積滿分，取得《獨立操作許可證》。</p>
              </div>
            </div>
            <div class="story-rule-item">
              <span class="rule-icon">🫀</span>
              <div>
                <strong>肝指數（初始 100）</strong>
                <p>答錯會遭毒舌吐槽並扣血；跨關卡不自動回血，歸零將觸發 Bad Ending！</p>
              </div>
            </div>
          </div>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn secondary" data-action="later"><kbd class="kbd-tag">N</kbd> 先在走廊逛一下</button>
          <button type="button" class="story-btn primary" data-action="start"><kbd class="kbd-tag">Y</kbd> 📝 立刻考 Stage 1 資格小考</button>
        </div>
      </div>
    `);

    const chooseLater = (): void => {
      this.close();
      onExploreCorridor();
    };
    const chooseStart = (): void => {
      this.close();
      onStartExamNow();
    };

    el.querySelector('[data-action="later"]')?.addEventListener('click', chooseLater);
    el.querySelector('[data-action="start"]')?.addEventListener('click', chooseStart);
    this.bindKeyShortcuts(() => ({
      y: chooseStart,
      enter: chooseStart,
      n: chooseLater,
      escape: chooseLater,
    }));
  }

  // ---------------------------------------------------------------------------
  // 1b. P2 Lab Door Access Denied Notice (Unqualified Rookie Warning)
  // ---------------------------------------------------------------------------

  public openP2BlockedNotice(options: {
    canTakeExamNow: boolean;
    currentStepLabel: string;
    onStartExam?: () => void;
    onClose: () => void;
  }): void {
    const detailHtml = options.canTakeExamNow
      ? `<p>你已完成 Stage 1 基礎訓練，但<strong>目前尚未通過 P2 實驗室考核，不能進入 P2 生物安全實驗室！</strong></p>
         <p>請先通過<strong>【Stage 2 資格小考：P2 進出管制與 PPE 穿脫順序】</strong>，即可解鎖 P2 門禁並領取防護手套。</p>`
      : `<p><strong>你目前尚未通過 P2 實驗室考核，不能進入 P2 生物安全實驗室！</strong></p>
         <p>P2 實驗室涉及二級感染性生物材料，新手必須先完成 <strong>Stage 1（P1 基礎訓練）</strong>，再通過 <strong>Stage 2 P2 資格考核</strong> 才能解鎖進入。</p>
         <div class="continue-warning">📌 目前任務進度：<strong>${escapeHtml(options.currentStepLabel)}</strong></div>`;

    const actionButtons = options.canTakeExamNow
      ? `
          <button type="button" class="story-btn secondary" data-action="close"><kbd class="kbd-tag">N</kbd> 先離開</button>
          <button type="button" class="story-btn primary" data-action="exam"><kbd class="kbd-tag">Y</kbd> 📝 立刻參加 P2 實驗室考核</button>
        `
      : `<button type="button" class="story-btn primary" data-action="close"><kbd class="kbd-tag">Enter</kbd> 知道了，先完成 Stage 1</button>`;

    const el = this.mountBackdrop(`
      <div class="story-card story-bad-ending" role="dialog" aria-modal="true" aria-label="P2 門禁阻擋提示">
        <div class="story-badge-row">
          <span class="story-pill danger">☣ BSL-2 門禁管制</span>
          <span class="story-pill warn">🔒 未取得 P2 進入資格</span>
        </div>
        <h2 class="story-title">🚫 無法進入 P2 生物安全實驗室</h2>
        <div class="story-body">
          ${detailHtml}
        </div>
        <div class="story-actions">
          ${actionButtons}
        </div>
      </div>
    `);

    const doClose = (): void => {
      this.close();
      options.onClose();
    };
    const doExam = (): void => {
      this.close();
      options.onStartExam?.();
    };

    el.querySelector('[data-action="close"]')?.addEventListener('click', doClose);
    el.querySelector('[data-action="exam"]')?.addEventListener('click', doExam);
    this.bindKeyShortcuts(() =>
      options.canTakeExamNow
        ? { y: doExam, enter: doExam, n: doClose, escape: doClose }
        : { enter: doClose, space: doClose, y: doClose, n: doClose, escape: doClose }
    );
  }

  // ---------------------------------------------------------------------------
  // 1c. Corridor Exit SOP Violation Warning + Sanity Deduction Modal
  // ---------------------------------------------------------------------------

  public openExitViolationWarning(options: {
    missingItems: string[];
    sanityPenalty: number;
    remainingSanity: number;
    isBadEnding: boolean;
    onAcknowledge: () => void;
  }): void {
    const itemsHtml = options.missingItems
      .map((item) => `<li>${escapeHtml(item)}</li>`)
      .join('');

    const el = this.mountBackdrop(`
      <div class="story-card story-bad-ending" role="dialog" aria-modal="true" aria-label="離開實驗室違規警告">
        <div class="story-badge-row">
          <span class="story-pill danger">🚨 生物安全違規警告</span>
          <span class="story-pill warn">🫀 肝指數 -${options.sanityPenalty}（剩餘 ${options.remainingSanity} / 100）</span>
        </div>
        <h2 class="story-title">⚠️ 違規離開實驗室！</h2>
        <div class="story-body">
          <p>你直接走出了室外走廊，但離開前遺漏了以下防護卸除步驟：</p>
          <ul class="violation-list">${itemsHtml}</ul>
          <div class="continue-warning">
            👉 正確離開順序：<strong>① 脫下手套（手套站）➔ ② 脫下實驗衣（衣架）➔ ③ 洗手（洗手台）</strong>，才可走出公共走廊！
          </div>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn ${options.isBadEnding ? 'danger' : 'primary'}" data-action="close">
            ${options.isBadEnding ? '💀 肝指數歸零……查看結局' : '知道了，下次一定照順序脫除並洗手'}
          </button>
        </div>
      </div>
    `);

    el.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.close();
      options.onAcknowledge();
    });
  }

  // ---------------------------------------------------------------------------
  // 1d. Exit Main Lab Confirmation Prompt (prevents accidental walk-out penalties)
  // ---------------------------------------------------------------------------

  public openExitConfirmPrompt(options: {
    onConfirm: () => void;
    onCancel: () => void;
  }): void {
    const el = this.mountBackdrop(`
      <div class="story-card story-welcome" role="dialog" aria-modal="true" aria-label="確認離開實驗室">
        <div class="story-badge-row">
          <span class="story-pill accent">🚪 主實驗室出口</span>
        </div>
        <h2 class="story-title">確定要離開實驗室走到走廊嗎？</h2>
        <div class="story-body">
          <p>確認後將會走出主實驗室前往【室外走廊】。</p>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn secondary" data-action="cancel"><kbd class="kbd-tag">N</kbd> 先留在實驗室</button>
          <button type="button" class="story-btn primary" data-action="confirm"><kbd class="kbd-tag">Y</kbd> 🚪 確定離開</button>
        </div>
      </div>
    `);

    const doCancel = (): void => {
      this.close();
      options.onCancel();
    };
    const doConfirm = (): void => {
      this.close();
      options.onConfirm();
    };

    el.querySelector('[data-action="cancel"]')?.addEventListener('click', doCancel);
    el.querySelector('[data-action="confirm"]')?.addEventListener('click', doConfirm);
    this.bindKeyShortcuts(() => ({
      y: doConfirm,
      enter: doConfirm,
      n: doCancel,
      escape: doCancel,
    }));
  }

  // ---------------------------------------------------------------------------
  // 2. NPC Casual / Wrong-Room Dialogue (Nintendo Animal Crossing Bottom Box!)
  // ---------------------------------------------------------------------------

  public openCasualDialogue(options: {
    speaker: string;
    roleTag: string;
    lines: string[];
    cheekyChoice?: {
      label: string;
      onChoose: () => {
        replyLines: string[];
        sanityPenalty: number;
        isBadEnding: boolean;
      };
      onBadEnding: () => void;
    };
    replyChoices?: Array<{
      label: string;
      style?: 'polite' | 'cheeky';
      onChoose: () => {
        replyLines: string[];
        penaltyBannerText?: string;
        sanityPenalty?: number;
        isBadEnding?: boolean;
      };
    }>;
    onBadEnding?: () => void;
    onClose: () => void;
  }): void {
    let lines = options.lines.length > 0 ? [...options.lines] : ['「嗨！」'];
    const tagClean = options.roleTag.split('·')[0].trim();
    const nameplateText = tagClean ? `${tagClean} · ${options.speaker}` : options.speaker;

    let lineIdx = 0;
    let charIdx = 0;
    let typingTimer: number | null = null;
    let awaitingChoice = false;
    let choiceResolved = false;
    let pendingBadEnding = false;
    const openedAt = performance.now();

    const el = this.mountBackdrop(
      `
      <div class="ac-dialogue-box" role="dialog" aria-modal="true" aria-label="NPC 對話" data-role="ac-box">
        <div class="ac-nameplate">${escapeHtml(nameplateText)}</div>
        <div class="ac-penalty-tag" data-role="ac-penalty"></div>
        <div class="ac-text" data-role="ac-text"></div>
        <div class="ac-choices-row" data-role="ac-choices"></div>
        <div class="ac-footer-row" data-role="ac-footer">
          <span class="ac-hint">按 E / Space 或點擊繼續</span>
          <span class="ac-triangle" data-role="ac-tri" aria-hidden="true"></span>
        </div>
      </div>
    `,
      'ac-dialogue-layer'
    );

    const boxEl = el.querySelector('[data-role="ac-box"]') as HTMLElement;
    const penaltyEl = el.querySelector('[data-role="ac-penalty"]') as HTMLElement;
    const textEl = el.querySelector('[data-role="ac-text"]') as HTMLElement;
    const choicesEl = el.querySelector('[data-role="ac-choices"]') as HTMLElement;
    const footerEl = el.querySelector('[data-role="ac-footer"]') as HTMLElement;
    const triEl = el.querySelector('[data-role="ac-tri"]') as HTMLElement;

    const stopTyping = (): void => {
      if (typingTimer !== null) {
        window.clearInterval(typingTimer);
        typingTimer = null;
      }
    };

    const chooseCheeky = (): void => {
      if (!options.cheekyChoice || !awaitingChoice) return;
      awaitingChoice = false;
      choiceResolved = true;
      choicesEl.classList.remove('visible');
      choicesEl.innerHTML = '';
      footerEl.style.display = '';

      const res = options.cheekyChoice.onChoose();
      pendingBadEnding = res.isBadEnding;
      penaltyEl.textContent = `💥 沒大沒小惹怒前輩！肝指數 -${res.sanityPenalty}`;
      penaltyEl.classList.add('visible');

      boxEl.classList.remove('shake');
      void boxEl.offsetWidth;
      boxEl.classList.add('shake');

      lines = res.replyLines.length > 0 ? res.replyLines : ['「沒大沒小！」'];
      startLine(0);
    };

    const chooseReplyOption = (index: number): void => {
      if (!options.replyChoices || !awaitingChoice) return;
      const choice = options.replyChoices[index];
      if (!choice) return;

      awaitingChoice = false;
      choiceResolved = true;
      choicesEl.classList.remove('visible');
      choicesEl.innerHTML = '';
      footerEl.style.display = '';

      const res = choice.onChoose();
      pendingBadEnding = Boolean(res.isBadEnding);
      if (res.sanityPenalty && res.sanityPenalty > 0) {
        penaltyEl.textContent =
          res.penaltyBannerText ?? `💥 惹怒對方！肝指數 -${res.sanityPenalty}`;
        penaltyEl.classList.add('visible');

        boxEl.classList.remove('shake');
        void boxEl.offsetWidth;
        boxEl.classList.add('shake');
      }

      lines = res.replyLines.length > 0 ? res.replyLines : ['「哼！」'];
      startLine(0);
    };

    const choosePolite = (): void => {
      if (!awaitingChoice) return;
      this.close();
      options.onClose();
    };

    const showChoiceButtonsIfReady = (): void => {
      if (choiceResolved || lineIdx !== lines.length - 1) {
        return;
      }

      if (options.replyChoices && options.replyChoices.length > 0) {
        awaitingChoice = true;
        footerEl.style.display = 'none';
        const keyLabels = ['A', 'B', 'C', 'D'];
        choicesEl.innerHTML = options.replyChoices
          .map(
            (c, i) => `
              <button type="button" class="ac-choice-btn ${c.style === 'cheeky' ? 'cheeky' : 'polite'}" data-ac-reply-idx="${i}">
                <kbd class="kbd-tag dark">${keyLabels[i] ?? String(i + 1)}</kbd> ${escapeHtml(c.label)}
              </button>
            `
          )
          .join('');
        choicesEl.classList.add('visible');
        choicesEl.querySelectorAll<HTMLButtonElement>('[data-ac-reply-idx]').forEach((btn) => {
          btn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            const idx = Number(btn.dataset.acReplyIdx ?? '-1');
            chooseReplyOption(idx);
          });
        });
        return;
      }

      if (!options.cheekyChoice) {
        return;
      }
      awaitingChoice = true;
      footerEl.style.display = 'none';
      choicesEl.innerHTML = `
        <button type="button" class="ac-choice-btn cheeky" data-ac-choice="cheeky">
          <kbd class="kbd-tag dark">A</kbd> ${escapeHtml(options.cheekyChoice.label)}
        </button>
        <button type="button" class="ac-choice-btn polite" data-ac-choice="polite">
          <kbd class="kbd-tag dark">B</kbd> 😊「沒事，不打擾了！」（結束對話）
        </button>
      `;
      choicesEl.classList.add('visible');

      choicesEl.querySelector('[data-ac-choice="polite"]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        choosePolite();
      });

      choicesEl.querySelector('[data-ac-choice="cheeky"]')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        chooseCheeky();
      });
    };

    const startLine = (idx: number): void => {
      stopTyping();
      lineIdx = idx;
      const fullText = lines[lineIdx];
      charIdx = 0;
      textEl.textContent = '';
      triEl.classList.remove('ready');

      typingTimer = window.setInterval(() => {
        charIdx += 1;
        textEl.textContent = fullText.slice(0, charIdx);
        if (charIdx >= fullText.length) {
          stopTyping();
          triEl.classList.add('ready');
          showChoiceButtonsIfReady();
        }
      }, 24);
    };

    const finishDialogue = (): void => {
      const triggerBad = pendingBadEnding;
      this.close();
      if (triggerBad && options.cheekyChoice) {
        options.cheekyChoice.onBadEnding();
      } else if (triggerBad && options.onBadEnding) {
        options.onBadEnding();
      } else {
        options.onClose();
      }
    };

    const advance = (): void => {
      if (performance.now() - openedAt < 140) return;
      if (awaitingChoice) return;

      const fullText = lines[lineIdx];
      if (charIdx < fullText.length) {
        stopTyping();
        charIdx = fullText.length;
        textEl.textContent = fullText;
        triEl.classList.add('ready');
        showChoiceButtonsIfReady();
        return;
      }

      if (lineIdx < lines.length - 1) {
        startLine(lineIdx + 1);
      } else {
        finishDialogue();
      }
    };

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.repeat) return;
      if (awaitingChoice) {
        if (options.replyChoices && options.replyChoices.length > 0) {
          const map: Record<string, number> = {
            KeyA: 0,
            Digit1: 0,
            KeyB: 1,
            Digit2: 1,
            KeyC: 2,
            Digit3: 2,
            KeyD: 3,
            Digit4: 3,
          };
          if (e.code in map && map[e.code] < options.replyChoices.length) {
            e.preventDefault();
            chooseReplyOption(map[e.code]);
          } else if (e.code === 'Escape') {
            e.preventDefault();
            choosePolite();
          }
          return;
        }
        if (e.code === 'KeyA' || e.code === 'Digit1' || e.code === 'KeyY') {
          e.preventDefault();
          chooseCheeky();
        } else if (e.code === 'KeyB' || e.code === 'Digit2' || e.code === 'KeyN' || e.code === 'Escape') {
          e.preventDefault();
          choosePolite();
        }
        return;
      }
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        advance();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        finishDialogue();
      }
    };

    boxEl.addEventListener('click', advance);
    window.addEventListener('keydown', onKeyDown);
    this.activeCleanupFns.push(() => {
      stopTyping();
      window.removeEventListener('keydown', onKeyDown);
    });

    startLine(0);
  }

  // ---------------------------------------------------------------------------
  // 3. Qualification Quiz & Lv.0–Lv.4 SOP Challenge Flow
  // ---------------------------------------------------------------------------

  public openQuestChallenge(options: {
    level: QuestLevelConfig;
    getStats: () => QuestModalStats;
    onAnswerWrong: (penalty: number) => { sanity: number; isBadEnding: boolean };
    onAnswerRight: () => void;
    onComplete: () => void;
    onBadEndingTriggered: () => void;
    onAbort: () => void;
  }): void {
    const { level } = options;
    let phase: 'intro' | 'question' | 'outro' = 'intro';
    let qIndex = 0;

    const el = this.mountBackdrop(`
      <div class="story-card story-quiz" role="dialog" aria-modal="true" data-role="quiz-card">
        <div class="story-stats-header" data-role="stats-header"></div>
        <div data-role="quiz-stage"></div>
      </div>
    `);

    const cardEl = el.querySelector('[data-role="quiz-card"]') as HTMLElement;
    const statsHeaderEl = el.querySelector('[data-role="stats-header"]') as HTMLElement;
    const stageEl = el.querySelector('[data-role="quiz-stage"]') as HTMLElement;

    let currentKeyMap: Record<string, () => void> = {};
    this.bindKeyShortcuts(() => currentKeyMap);

    const renderStatsHeader = (sanityHit = 0): void => {
      const { approval, sanity } = options.getStats();
      const sanityClass = getSanityColorClass(sanity);
      statsHeaderEl.innerHTML = `
        <div class="modal-stat-box">
          <div class="modal-stat-label">
            <span>⭐ PI 滿意度</span>
            <strong>${approval} / 100</strong>
          </div>
          <div class="modal-bar-track">
            <div class="modal-bar-fill approval" style="width:${approval}%"></div>
          </div>
        </div>
        <div class="modal-stat-box">
          <div class="modal-stat-label">
            <span>🫀 肝指數 ${sanityHit > 0 ? `<em class="sanity-hit-tag">-${sanityHit}</em>` : ''}</span>
            <strong class="${sanityClass}">${sanity} / 100</strong>
          </div>
          <div class="modal-bar-track">
            <div class="modal-bar-fill sanity ${sanityClass}" style="width:${sanity}%"></div>
          </div>
        </div>
      `;
    };

    const renderCurrentPhase = (): void => {
      renderStatsHeader();

      if (phase === 'intro') {
        const introHtml = level.introLines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');
        stageEl.innerHTML = `
          <div class="story-badge-row">
            <span class="story-pill accent">${escapeHtml(level.code)}</span>
            <span class="story-pill muted">📍 ${escapeHtml(level.requiredRoomLabel)}</span>
            <span class="story-pill reward">通過 +${level.approvalReward} PI 滿意度</span>
          </div>
          <h2 class="story-title">${escapeHtml(level.title)}</h2>
          <div class="story-speaker-strip">
            <strong>${escapeHtml(level.speakerName)}</strong>
            <span>${escapeHtml(level.speakerTitle)}</span>
          </div>
          <div class="story-body story-speech-box">${introHtml}</div>
          <div class="story-actions">
            <button type="button" class="story-btn secondary" data-action="abort"><kbd class="kbd-tag">N</kbd> 先離開準備一下</button>
            <button type="button" class="story-btn primary" data-action="begin"><kbd class="kbd-tag">Y</kbd> 開始考核（共 ${level.questions.length} 題）</button>
          </div>
        `;
        const doAbort = (): void => {
          this.close();
          options.onAbort();
        };
        const doBegin = (): void => {
          phase = 'question';
          qIndex = 0;
          renderCurrentPhase();
        };
        stageEl.querySelector('[data-action="abort"]')?.addEventListener('click', doAbort);
        stageEl.querySelector('[data-action="begin"]')?.addEventListener('click', doBegin);
        currentKeyMap = {
          y: doBegin,
          enter: doBegin,
          space: doBegin,
          n: doAbort,
          escape: doAbort,
        };
        return;
      }

      if (phase === 'question') {
        const q = level.questions[qIndex];
        const choicesHtml = q.choices
          .map(
            (c, i) => `
              <button type="button" class="quiz-choice-btn" data-choice-idx="${i}">
                <span class="choice-letter">${String.fromCharCode(65 + i)}</span>
                <span class="choice-text">${escapeHtml(c.label)}</span>
              </button>
            `
          )
          .join('');

        stageEl.innerHTML = `
          <div class="story-badge-row">
            <span class="story-pill accent">${escapeHtml(level.code)}</span>
            <span class="story-pill muted">第 ${qIndex + 1} / ${level.questions.length} 題</span>
            <span class="story-pill warn">答錯扣 ${q.sanityPenalty} 肝指數</span>
            <span class="story-pill muted">⌨️ 按 A / B / C 作答</span>
          </div>
          <div class="quiz-question-prompt">${escapeHtml(q.prompt)}</div>
          <div class="quiz-choices-list" data-role="choices">${choicesHtml}</div>
          <div class="quiz-feedback-box" data-role="feedback"></div>
          <div class="story-actions" data-role="q-actions">
            <button type="button" class="story-btn secondary" data-action="abort"><kbd class="kbd-tag">Esc</kbd> 中斷離開</button>
          </div>
        `;

        const feedbackEl = stageEl.querySelector('[data-role="feedback"]') as HTMLElement;
        const actionsEl = stageEl.querySelector('[data-role="q-actions"]') as HTMLElement;
        const choiceButtons = Array.from(
          stageEl.querySelectorAll<HTMLButtonElement>('[data-choice-idx]')
        );

        let solved = false;
        let dead = false;

        const doAbortQ = (): void => {
          this.close();
          options.onAbort();
        };

        stageEl.querySelector('[data-action="abort"]')?.addEventListener('click', doAbortQ);

        const triggerChoice = (idx: number): void => {
          const btn = choiceButtons[idx];
          if (!btn || btn.disabled || solved || dead) return;
          const choice = q.choices[idx];
          if (!choice) return;

          if (choice.isCorrect) {
            solved = true;
            btn.classList.add('correct');
            choiceButtons.forEach((b) => {
              b.disabled = true;
            });
            options.onAnswerRight();
            renderStatsHeader();

            feedbackEl.className = 'quiz-feedback-box visible correct';
            feedbackEl.innerHTML = `<strong>✅ 正確！</strong><p>${escapeHtml(choice.feedback)}</p>`;

            const isLast = qIndex >= level.questions.length - 1;
            const doNext = (): void => {
              if (isLast) {
                phase = 'outro';
              } else {
                qIndex += 1;
              }
              renderCurrentPhase();
            };

            actionsEl.innerHTML = `
              <button type="button" class="story-btn primary" data-action="next">
                <kbd class="kbd-tag">Enter</kbd> ${isLast ? '✨ 查看關卡結算' : '下一題 ➜'}
              </button>
            `;
            actionsEl.querySelector('[data-action="next"]')?.addEventListener('click', doNext);
            currentKeyMap = {
              enter: doNext,
              space: doNext,
              e: doNext,
              y: doNext,
            };
          } else {
            btn.classList.add('wrong');
            btn.disabled = true;
            const result = options.onAnswerWrong(q.sanityPenalty);
            renderStatsHeader(q.sanityPenalty);

            // Visual shake feedback on sanity hit
            cardEl.classList.remove('shake');
            void cardEl.offsetWidth;
            cardEl.classList.add('shake');

            feedbackEl.className = 'quiz-feedback-box visible wrong';
            feedbackEl.innerHTML = `<strong>💥 SOP 違規！肝指數 -${q.sanityPenalty}</strong><p>${escapeHtml(choice.feedback)}</p>`;

            if (result.isBadEnding) {
              dead = true;
              choiceButtons.forEach((b) => {
                b.disabled = true;
              });
              const doBadEnding = (): void => {
                this.close();
                options.onBadEndingTriggered();
              };
              actionsEl.innerHTML = `
                <button type="button" class="story-btn danger" data-action="bad-ending">
                  <kbd class="kbd-tag">Enter</kbd> 💀 肝指數歸零……面對現實
                </button>
              `;
              actionsEl.querySelector('[data-action="bad-ending"]')?.addEventListener('click', doBadEnding);
              currentKeyMap = {
                enter: doBadEnding,
                space: doBadEnding,
                e: doBadEnding,
              };
            }
          }
        };

        choiceButtons.forEach((btn, i) => {
          btn.addEventListener('click', () => triggerChoice(i));
        });

        // Map A/B/C/D and 1/2/3/4 directly to quiz choices!
        const qKeys: Record<string, () => void> = {
          escape: doAbortQ,
        };
        const letters = ['a', 'b', 'c', 'd'];
        q.choices.forEach((_, i) => {
          if (letters[i]) qKeys[letters[i]] = () => triggerChoice(i);
          qKeys[String(i + 1)] = () => triggerChoice(i);
        });
        currentKeyMap = qKeys;
        return;
      }

      // Phase === 'outro'
      let unlockBadge = '';
      if (level.id === 'stage1_quiz') {
        unlockBadge = '<div class="unlock-callout">🔓 已解鎖：進入【主實驗室】門禁權限！</div>';
      } else if (level.id === 'lv0_pi_trial') {
        unlockBadge =
          '<div class="unlock-callout">🎓 已獲金教授錄取為實驗室成員！請先離開辦公室並走出【室外走廊】，下次進實驗室即取得實驗衣與手套資格！</div>';
      } else if (level.id === 'stage2_quiz') {
        unlockBadge =
          '<div class="unlock-callout">🧤 已解鎖：進入【P2 生物安全實驗室】門禁 ＋ 丁腈防護手套！</div>';
      }

      stageEl.innerHTML = `
        <div class="story-badge-row">
          <span class="story-pill success">🎉 考核通過</span>
          <span class="story-pill reward">⭐ PI 滿意度 +${level.approvalReward}</span>
        </div>
        <h2 class="story-title">${escapeHtml(level.code)} 完成！</h2>
        ${unlockBadge}
        <div class="story-body story-speech-box">
          <p>${escapeHtml(level.outroText)}</p>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn primary" data-action="finish"><kbd class="kbd-tag">Enter</kbd> 繼續推進微累人生 ➜</button>
        </div>
      `;

      const doFinish = (): void => {
        this.close();
        options.onComplete();
      };
      stageEl.querySelector('[data-action="finish"]')?.addEventListener('click', doFinish);
      currentKeyMap = {
        enter: doFinish,
        space: doFinish,
        e: doFinish,
        y: doFinish,
      };
    };

    renderCurrentPhase();
  }

  // ---------------------------------------------------------------------------
  // 4. Stage 1 -> Stage 2 "週末睡了兩天" Full Sanity Recovery Event
  // ---------------------------------------------------------------------------

  public openWeekendRecovery(onContinue: () => void): void {
    const el = this.mountBackdrop(`
      <div class="story-card story-weekend" role="dialog" aria-modal="true">
        <div class="story-badge-row">
          <span class="story-pill success">${escapeHtml(WEEKEND_RECOVERY_EVENT.badge)}</span>
        </div>
        <div class="story-hero-emoji">🛌💤☀️</div>
        <h2 class="story-title">${escapeHtml(WEEKEND_RECOVERY_EVENT.title)}</h2>
        <div class="story-body">
          <p>${escapeHtml(WEEKEND_RECOVERY_EVENT.description)}</p>
          <div class="unlock-callout">${escapeHtml(WEEKEND_RECOVERY_EVENT.effectText)}</div>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn primary" data-action="go"><kbd class="kbd-tag">Enter</kbd> 精神飽滿！前往 P2 大門 ➜</button>
        </div>
      </div>
    `);

    const doGo = (): void => {
      this.close();
      onContinue();
    };
    el.querySelector('[data-action="go"]')?.addEventListener('click', doGo);
    this.bindKeyShortcuts(() => ({
      enter: doGo,
      space: doGo,
      y: doGo,
      e: doGo,
    }));
  }

  // ---------------------------------------------------------------------------
  // 5. Bad Ending + "喝罐蠻牛重新挑戰" Continue Modal
  // ---------------------------------------------------------------------------

  public openBadEnding(
    variant: BadEndingVariant,
    levelCode: string,
    onDrinkRedBull: () => void
  ): void {
    const el = this.mountBackdrop(`
      <div class="story-card story-bad-ending" role="dialog" aria-modal="true">
        <div class="story-badge-row">
          <span class="story-pill danger">${escapeHtml(variant.badge)}</span>
          <span class="story-pill muted">止步於：${escapeHtml(levelCode)}</span>
        </div>
        <div class="story-hero-emoji">💀🍗🫠</div>
        <h2 class="story-title">${escapeHtml(variant.title)}</h2>
        <div class="story-body">
          <p>${escapeHtml(variant.description)}</p>
          <blockquote class="story-quote">${escapeHtml(variant.epilogueQuote)}</blockquote>
          <div class="continue-warning">
            ⚠️ 接關提醒：退回【${escapeHtml(levelCode)}】起點重試，但肝指數僅恢復至 <strong>50 / 100（虛弱狀態）</strong>，只剩兩次失誤空間！
          </div>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn redbull" data-action="continue">
            <kbd class="kbd-tag dark">Y</kbd> ⚡ 喝罐蠻牛重新挑戰（肝指數 50）
          </button>
        </div>
      </div>
    `);

    const doContinue = (): void => {
      this.close();
      onDrinkRedBull();
    };
    el.querySelector('[data-action="continue"]')?.addEventListener('click', doContinue);
    this.bindKeyShortcuts(() => ({
      y: doContinue,
      enter: doContinue,
      space: doContinue,
    }));
  }

  // ---------------------------------------------------------------------------
  // 6. Victory Ending: 《獨立操作許可證》
  // ---------------------------------------------------------------------------

  public openVictoryEnding(
    playerName: string,
    continueCount: number,
    onKeepExploring: () => void,
    onReplay: () => void
  ): void {
    const el = this.mountBackdrop(`
      <div class="story-card story-victory" role="dialog" aria-modal="true">
        <div class="story-badge-row">
          <span class="story-pill reward">${escapeHtml(VICTORY_ENDING.badge)}</span>
        </div>
        <div class="license-certificate">
          <div class="license-seal">🏅</div>
          <div class="license-heading">微生物實驗室 · 獨立操作許可證</div>
          <div class="license-holder">${escapeHtml(playerName)}</div>
          <div class="license-meta">
            <span>核發人：金教授 (PI)</span>
            <span>PI 滿意度：100 / 100</span>
            <span>喝蠻牛次數：${continueCount} 罐</span>
          </div>
        </div>
        <h2 class="story-title">${escapeHtml(VICTORY_ENDING.title)}</h2>
        <div class="story-body">
          <p>${escapeHtml(VICTORY_ENDING.description)}</p>
          <p class="story-note">${escapeHtml(VICTORY_ENDING.note)}</p>
        </div>
        <div class="story-actions">
          <button type="button" class="story-btn secondary" data-action="replay"><kbd class="kbd-tag">R</kbd> 🔄 重新挑戰（保留造型）</button>
          <button type="button" class="story-btn primary" data-action="explore"><kbd class="kbd-tag">Y</kbd> 🎉 繼續在實驗室自由探索</button>
        </div>
      </div>
    `);

    const doReplay = (): void => {
      this.close();
      onReplay();
    };
    const doExplore = (): void => {
      this.close();
      onKeepExploring();
    };
    el.querySelector('[data-action="replay"]')?.addEventListener('click', doReplay);
    el.querySelector('[data-action="explore"]')?.addEventListener('click', doExplore);
    this.bindKeyShortcuts(() => ({
      y: doExplore,
      enter: doExplore,
      r: doReplay,
      escape: doExplore,
    }));
  }
}
