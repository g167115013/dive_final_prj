/**
 * NPC 日常對話暫擬設定檔（方便後續逐一調整每個角色的台詞）
 *
 * 使用說明：
 * - 每個 NPC 對應一個 presetId，可在 `greetings` 陣列中自由增減或修改對話內容。
 * - 字串中的 `{player}` 會自動替換成玩家自訂的暱稱。
 * - 若 NPC 當下剛好有主線任務但不在指定房間，系統會自動切換成「提醒去指定房間」的對話。
 */

export interface SimpleNpcDialogueProfile {
  presetId: string;
  speaker: string;
  roleTag: string;
  /** 日常遇到時會輪流顯示的簡單暫擬台詞（每項可包含 1~2 句） */
  greetings: string[][];
  /** 全關卡破關（取得獨立操作許可證）後的慶祝台詞 */
  afterClear: string[];
}

export const SIMPLE_NPC_DIALOGUES: Record<string, SimpleNpcDialogueProfile> = {
  preset_professor: {
    presetId: 'preset_professor',
    speaker: '金教授',
    roleTag: '實驗室主持人 (PI)',
    greetings: [
      [
        '「嗨 {player}，剛進實驗室還習慣嗎？」',
        '「記得安全規範要照做，有正式的事情可以到我辦公室找我談。」',
      ],
      [
        '「{player}，實驗數據跟安全一樣重要，別急著做實驗忘了看 SOP 喔。」',
      ],
      [
        '「別看我沒穿白袍，我是出來巡視看大家狀況的——你們菜鳥要乖乖遵守規定！」',
      ],
      [
        '「對了，如果你看到小瓶在辦公室側桌用筆電寫作業，不用太拘謹喔。他只是……嗯，來蹲點學微生物的碩專生，剛好順路幫我帶一下中餐而已。」',
      ],
    ],
    afterClear: [
      '「{player}，恭喜拿到獨立操作許可證！下週 Group Meeting 見喔！」',
    ],
  },

  preset_teacher_wang: {
    presetId: 'preset_teacher_wang',
    speaker: '王老師',
    roleTag: '走廊環安衛巡邏老師',
    greetings: [
      [
        '「欸！{player}！站住！你考過環安衛了沒？？」',
        '「還沒考過實驗室基礎安全跟環安衛測驗，可別想偷偷溜進實驗室喔！」',
      ],
      [
        '「同學，你考過環安衛了沒？？證書效期過了沒有？有沒有記得進實驗室先洗手穿實驗衣？」',
      ],
      [
        '「我每天都在走廊走來走去抽查，就是怕你們這些菜鳥沒考環安衛就衝進去！」',
      ],
      [
        '「還有！看到那位戴眼鏡、總是笑咪咪的小瓶同學，你可要客氣一點！至於他跟金教授的淵源……咳，別多打聽，先把你自己的環安衛測驗顧好！」',
      ],
    ],
    afterClear: [
      '「{player}，雖然你拿到獨立操作許可證了……但我還是要問一句：你今年環安衛複訓考過了沒？？」',
    ],
  },

  preset_senior: {
    presetId: 'preset_senior',
    speaker: '小英學姊',
    roleTag: 'P2 資深學姊',
    greetings: [
      [
        '「喲，{player}，菜鳥到處逛街啊？」',
        '「有空多看看實驗室設備擺在哪，之後跑實驗才不會手忙腳亂。」',
      ],
      [
        '「看什麼看？沒穿白袍是資深學姊的潛規則啦，等你待久了就懂了～」',
      ],
      [
        '「想去 P2 實驗室的話記得要先考過資格考喔，沒過門禁可是不會讓你進的。」',
      ],
      [
        '「你有沒有注意到？全實驗室只有小瓶學長在金教授辦公室裡有自己的專屬小桌子，連老師不在的時候他都能自己開門進去……至於為什麼嘛，別問，問就是神祕力量～」',
      ],
    ],
    afterClear: [
      '「不錯嘛 {player}，真的拿到許可證了，以後 P2 就多靠你幫忙囉～」',
    ],
  },

  preset_assistant: {
    presetId: 'preset_assistant',
    speaker: '卡比',
    roleTag: '資深研究助理',
    greetings: [
      [
        '「哈囉 {player}！我是實驗室助理卡比，找不到藥品或耗材都可以問我。」',
      ],
      [
        '「中央兩條實驗桌末端都有洗手台，外側兩條則是垃圾桶，做實驗前、中、後記得常洗手喔！」',
      ],
      [
        '「嘿嘿，黑T配短褲是資深助理標配，菜鳥可別學我，免得被金教授唸～」',
      ],
      [
        '「偷偷提醒你一件事，{player}——小瓶學長平常雖然笑笑的很愛開玩笑，但大家其實都很敬重他，千萬別因為他是碩專生就隨便得罪他喔……你待久了就會懂的！」',
      ],
    ],
    afterClear: [
      '「恭喜 {player} 順利出師！實驗室以後就交給你一起顧啦！」',
    ],
  },

  preset_senior_qijun: {
    presetId: 'preset_senior_qijun',
    speaker: '騎雞學長',
    roleTag: '焦慮碩班學長',
    greetings: [
      [
        '「啊……嗨 {player}，不好意思我剛在擔心我的菌有沒有長出來……」',
      ],
      [
        '「用離心機一定要對稱配平、滅菌鍋瓶蓋要轉鬆，拜託千萬別忘記，我心臟受不了……」',
      ],
      [
        '「還沒畢業前還是乖乖穿好白袍比較安心，一起加油撐過這學期吧！」',
      ],
      [
        '「前幾天我看到金教授跟小瓶學長一起提著同款便當袋離開實驗室……不不不我什麼都沒看到！我還是專心顧我的離心機好了……」',
      ],
    ],
    afterClear: [
      '「哇 {player} 你已經拿到許可證了！之後可以順便幫我看離心機有沒有配平嗎……」',
    ],
  },

  preset_undergrad_xiaoyu: {
    presetId: 'preset_undergrad_xiaoyu',
    speaker: '小魚',
    roleTag: '專題大專生',
    greetings: [
      [
        '「{player} 你好！請問今天實驗都順利嗎？謝謝你願意跟我打招呼！」',
        '「……啊！不好意思，我剛剛才發現我的 SOP 手冊從頭到尾都拿反了，嘿嘿……」',
      ],
      [
        '「不好意思借過一下喔～謝謝你！我正要去冰箱拿 4°C 培養基……咦？我剛剛好像走到 -80°C 那邊去了！」',
      ],
      [
        '「{player} 辛苦了！我每次進實驗室都很乖地先洗手穿白袍戴手套喔——雖然有一次不小心把兩隻手套都戴成同一邊的左右手反了……」',
      ],
      [
        '「對了 {player}，小瓶學長人超好的！昨天他還在跟金教授討論下班要買什麼菜……啊！學姊說過這件事不能直接跟新生講，要讓你自己慢慢發現才有趣！不好意思我什麼都沒說喔！」',
      ],
    ],
    afterClear: [
      '「恭喜 {player} 拿到獨立操作許可證！太厲害了，以後如果我又忘記貼標籤日期，可以請你提醒我嗎？謝謝你！」',
    ],
  },

  preset_undergrad_shiqi: {
    presetId: 'preset_undergrad_shiqi',
    speaker: '詩琦',
    roleTag: '專題大專生',
    greetings: [
      [
        '「嗨 {player}！我也是這間實驗室的大專生詩琦～今天一樣戴著我最喜歡的棒球帽來顧試管！」',
      ],
      [
        '「牛仔外套配牛仔褲外面再套白袍，其實還挺保暖的耶，冷氣開很強也不怕冷～」',
      ],
      [
        '「進實驗室記得照順序洗手、穿實驗衣、戴手套喔，這樣才不會被卡比跟學長姊抓包！」',
      ],
      [
        '「欸 {player}，你是不是還在納悶為什麼小瓶學長每天最早到、還能在金教授辦公室裡放筆電？嘿嘿，全實驗室都知道為什麼喔，就等你自己猜出來啦！」',
      ],
    ],
    afterClear: [
      '「哇 {player} 恭喜拿到獨立操作許可證！有空再一起交流專題實驗心得喔！」',
    ],
  },

  preset_senior_xiaoping: {
    presetId: 'preset_senior_xiaoping',
    speaker: '小瓶學長',
    roleTag: '碩專班學長（神秘人物）',
    greetings: [
      [
        '「哈哈，{player} 早啊！我本科念 AI 寫程式的，現在來蹲點學養菌，結果發現細菌比神經網路還難馴服耶！」',
        '「有空來辦公室側桌找我聊天啊，反正我門禁刷得進去～（微笑）」',
      ],
      [
        '「別看我總是笑笑的愛開玩笑，做實驗我可是很認真的喔！進實驗室該穿的白袍、該戴的手套一樣都不能少。」',
      ],
      [
        '「金教授今天心情不錯啦，你放心去找她談……呃，我怎麼知道？直覺、純屬多年的直覺，哈哈！」',
      ],
    ],
    afterClear: [
      '「恭喜 {player} 拿到獨立操作許可證！晚上吃飯的時候……咳，我是說開會的時候，會幫你在老師面前多美言幾句的，哈哈！」',
    ],
  },

  preset_senior_jialing: {
    presetId: 'preset_senior_jialing',
    speaker: '佳玲學姊',
    roleTag: '高冷王牌學姊',
    greetings: [
      [
        '「……嗯，{player}。」',
        '「照步驟做，手穩一點。就這樣。」',
      ],
      [
        '「標籤。日期、菌名、姓名。少一項都不行。」',
      ],
      [
        '「……這批樣本一次就成了。別急，按 SOP 來。」',
      ],
      [
        '「……小瓶學長進實驗室都很守規矩。別亂開他玩笑，對你比較好。」',
      ],
    ],
    afterClear: [
      '「……許可證拿到了。表現還行。」',
    ],
  },
};

const dialogueCycleCursor = new Map<string, number>();

export interface CheekyPpeQuestionSpec {
  questionLabel: string;
  angryReplyLines: string[];
  sanityPenalty: number;
}

/**
 * Cheeky "why aren't YOU wearing a lab coat / gloves?" dialogue option
 * when chatting with Prof. Jin, Ying Senior, Kirby, or Qiji Senior inside a lab room!
 * Asking this angers the senior ("沒大沒小") and deducts 5 Sanity!
 */
export function getCheekyPpeQuestion(
  presetId: string,
  npcHasLabCoat: boolean,
  npcHasGloves: boolean
): CheekyPpeQuestionSpec | null {
  if (npcHasLabCoat && npcHasGloves) return null;

  const missingText =
    !npcHasLabCoat && !npcHasGloves
      ? '沒穿實驗衣也沒戴手套'
      : !npcHasLabCoat
        ? '沒有穿實驗衣'
        : '沒有戴手套';

  switch (presetId) {
    case 'preset_professor':
      return {
        questionLabel: `🤨「教授，請問您怎麼${missingText}？」`,
        angryReplyLines: [
          '「放肆！！沒大沒小！我是這間實驗室的 PI，還輪得到你一個菜鳥來稽核指導教授？！」',
          '「看你這麼有精神，下週 Group Meeting 給我多報兩篇 Nature Paper！（肝指數 -5）」',
        ],
        sanityPenalty: 5,
      };

    case 'preset_senior':
      return {
        questionLabel: `🤨「學姊，你怎麼${missingText}？」`,
        angryReplyLines: [
          '「哈？！菜鳥你沒大沒小喔！我都在這間實驗室待幾年了，還敢管學姊的年資特權？！」',
          '「皮在癢是不是？等一下那兩籃髒燒瓶全部交給你刷乾淨！（肝指數 -5）」',
        ],
        sanityPenalty: 5,
      };

    case 'preset_assistant':
      return {
        questionLabel: `🤨「卡比，你怎麼${missingText}？」`,
        angryReplyLines: [
          '「喂喂喂！連資深助理都敢唸，現在的碩一菜鳥真是沒大沒小！」',
          '「好啊，下次你實驗做到一半沒 Tip 跟滅菌袋，別跑來找我求救喔！（肝指數 -5）」',
        ],
        sanityPenalty: 5,
      };

    case 'preset_senior_qijun':
      return {
        questionLabel: `🤨「騎雞學長，你怎麼${missingText}？」`,
        angryReplyLines: [
          '「啊？！連剛進來的菜鳥都要管我……我只是剛從旁邊走過來拿個紀錄板而已啦！！」',
          '「不要再增加我的焦慮值了啦，沒大沒小的學弟妹真是太可怕了！（肝指數 -5）」',
        ],
        sanityPenalty: 5,
      };

    case 'preset_senior_xiaoping':
      return {
        questionLabel: `🤨「小瓶學長，你怎麼${missingText}？」`,
        angryReplyLines: [
          '「哈哈哈！同學，你膽子挺大的嘛，敢對我開這種玩笑？」',
          '「我笑笑的沒生氣啦——不過等等私下聊天時，我會順口跟金教授誇獎一下你的勇氣喔！（肝指數 -5）」',
        ],
        sanityPenalty: 5,
      };

    case 'preset_senior_jialing':
      return {
        questionLabel: `🤨「佳玲學姊，你怎麼${missingText}？」`,
        angryReplyLines: [
          '「……我剛離台，沒有碰任何樣本。」',
          '「管好你自己的 SOP。多嘴。（肝指數 -5）」',
        ],
        sanityPenalty: 5,
      };

    default:
      return null;
  }
}

export function pickSimpleNpcGreeting(
  presetId: string,
  playerName: string,
  isGameCompleted: boolean
): { speaker: string; roleTag: string; lines: string[] } {
  const profile = SIMPLE_NPC_DIALOGUES[presetId] ?? SIMPLE_NPC_DIALOGUES.preset_undergrad_xiaoyu;

  const replaceVars = (list: string[]): string[] =>
    list.map((line) => line.replace(/\{player\}/g, playerName));

  if (isGameCompleted) {
    return {
      speaker: profile.speaker,
      roleTag: profile.roleTag,
      lines: replaceVars(profile.afterClear),
    };
  }

  const cursor = dialogueCycleCursor.get(presetId) ?? 0;
  const chosen = profile.greetings[cursor % profile.greetings.length] ?? ['「嗨，你好！」'];
  dialogueCycleCursor.set(presetId, cursor + 1);

  return {
    speaker: profile.speaker,
    roleTag: profile.roleTag,
    lines: replaceVars(chosen),
  };
}
