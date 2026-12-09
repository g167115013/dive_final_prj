import { pickSimpleNpcGreeting } from './npcDialogues';
import type { ZoneId } from './worldConfig';

export type QuestStepId =
  | 'stage1_quiz'
  | 'lv0_pi_trial'
  | 'lv1_wash_waste'
  | 'lv2_instruments'
  | 'stage2_quiz'
  | 'lv3_bsc_streak'
  | 'lv4_p2_pathogen'
  | 'completed';

export interface QuizChoice {
  label: string;
  isCorrect: boolean;
  /** Immediate black-humor NPC reaction / SOP explanation */
  feedback: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  choices: QuizChoice[];
  /** Sanity penalty when answered incorrectly (default 25) */
  sanityPenalty: number;
}

export interface QuestLevelConfig {
  id: Exclude<QuestStepId, 'completed'>;
  stage: 1 | 2;
  code: string;
  title: string;
  speakerPresetId: string;
  speakerName: string;
  speakerTitle: string;
  /** Room where this level MUST be triggered */
  requiredRoom: ZoneId;
  requiredRoomLabel: string;
  /** 'door' for Stage 1 / Stage 2 entrance exams; 'npc' for in-room NPC encounters */
  triggerKind: 'door' | 'npc';
  /** HUD objective text */
  objectiveText: string;
  /** Opening black-humor intro before Question 1 */
  introLines: string[];
  /** Closing celebration text after passing all questions */
  outroText: string;
  /** Fixed PI Approval gained upon completing this milestone (sums to 100!) */
  approvalReward: number;
  /** Checkpoint spawn when retrying after Bad Ending ("喝罐蠻牛重新挑戰") */
  retrySpawn: {
    room: ZoneId;
    x: number;
    z: number;
    yaw: number;
  };
  questions: QuizQuestion[];
}

export interface BadEndingVariant {
  title: string;
  badge: string;
  description: string;
  epilogueQuote: string;
}

export const QUEST_ORDER: QuestStepId[] = [
  'stage1_quiz',
  'lv0_pi_trial',
  'lv1_wash_waste',
  'lv2_instruments',
  'stage2_quiz',
  'lv3_bsc_streak',
  'lv4_p2_pathogen',
  'completed',
];

export const QUEST_LEVELS: Record<Exclude<QuestStepId, 'completed'>, QuestLevelConfig> = {
  // ---------------------------------------------------------------------------
  // STAGE 1: P1 基礎實驗室技能
  // ---------------------------------------------------------------------------
  stage1_quiz: {
    id: 'stage1_quiz',
    stage: 1,
    code: 'Stage 1 資格小考',
    title: '實驗室基礎安全與進出規範',
    speakerPresetId: 'preset_assistant',
    speakerName: '實驗室門禁系統（卡比監考）',
    speakerTitle: 'BSL-1 資格認證考官',
    requiredRoom: 'corridor',
    requiredRoomLabel: '實驗室外走廊（主實驗室大門）',
    triggerKind: 'door',
    objectiveText: '走進前方【主實驗室大門】考過 Stage 1 資格考',
    introLines: [
      '「歡迎來到微生物實驗室！不過先別急著衝進去，外面走廊這扇門可是有資格考門禁的。」',
      '「先通過【Stage 1 基礎實驗室安全小考】，門才會開，你才能進去拜見金教授，看他願不願意收留你當實驗室成員！」',
    ],
    outroText:
      '「叮咚！門禁解鎖成功！歡迎踏入微累人生第一步——快進主實驗室，去【金教授辦公室】找金教授面談吧！」',
    approvalReward: 10,
    retrySpawn: { room: 'corridor', x: 0, z: 1.15, yaw: Math.PI },
    questions: [
      {
        id: 's1q1',
        prompt: '你剛買了一杯半糖微冰珍珠奶茶，準備進微生物主實驗室看學長做實驗，應該怎麼做？',
        sanityPenalty: 25,
        choices: [
          {
            label: '偷偷塞進包包帶進去，趁金教授沒看的時候吸兩口。',
            isCorrect: false,
            feedback:
              '卡比：「你想把大腸桿菌當椰果一起吸進去嗎？實驗室嚴禁攜帶任何飲食，扣 25 肝指數清醒一下！」',
          },
          {
            label: '留在走廊置物櫃或完全喝完再進去，絕不把食物與飲料帶入實驗區。',
            isCorrect: true,
            feedback:
              '卡比：「正解！實驗室裡連白開水都不能出現，珍奶乖乖放走廊置物櫃就對了。」',
          },
          {
            label: '放在實驗桌角落的洗手台旁邊，不要碰到培養皿就好。',
            isCorrect: false,
            feedback:
              '卡比：「實驗桌洗手台是洗菌液跟肥皂水的！你想喝含 LB 培養基風味的奶茶嗎？肝指數 -25！」',
          },
        ],
      },
      {
        id: 's1q2',
        prompt: '明天要進實驗室實習，以下哪一種「鞋履與服裝」符合最基本的安全規範？',
        sanityPenalty: 25,
        choices: [
          {
            label: '穿拖鞋配短褲，萬一打翻藥品比較快跑掉。',
            isCorrect: false,
            feedback:
              '卡比：「打翻酸液或破玻璃時，你的腳趾會先寫好遺書！實驗室必須穿包鞋，肝指數 -25！」',
          },
          {
            label: '穿包覆腳趾的包鞋，長髮務必束起，避免垂落進酒精燈或試劑瓶。',
            isCorrect: true,
            feedback:
              '卡比：「非常標準！包鞋＋綁長髮是菜鳥保命基本款，別被酒精燈幫你免費燙捲毛。」',
          },
          {
            label: '穿涼鞋但裡面配一雙厚棉襪，這樣就算有遮到皮膚。',
            isCorrect: false,
            feedback:
              '卡比：「棉襪只會把滲漏的菌液吸得更飽滿，幫你的腳做 37°C 恆溫培養喔！肝指數 -25！」',
          },
        ],
      },
      {
        id: 's1q3',
        prompt: '進實驗室前、脫掉手套後以及離開實驗室前，最不可省略的黃金動作是什麼？',
        sanityPenalty: 25,
        choices: [
          {
            label: '用實驗衣下擺把雙手擦乾，省時又環保。',
            isCorrect: false,
            feedback:
              '卡比：「實驗衣是拿來擋污染的不是你的擦手巾！你想把整組人的菌帶回家吃晚餐嗎？肝指數 -25！」',
          },
          {
            label: '到實驗桌端點洗手台，使用肥皂與清水徹底洗手並以擦手紙擦乾。',
            isCorrect: true,
            feedback:
              '卡比：「沒錯！這就是為什麼我們中央兩條實驗桌末端都裝了單槽洗手台，進進出出都要記得洗手！」',
          },
          {
            label: '只噴一點點酒精揮發就好，不用碰水。',
            isCorrect: false,
            feedback:
              '卡比：「酒精對細菌芽孢跟有機汙垢效果有限，離開實驗室一定要用肥皂加流動清水洗手！肝指數 -25！」',
          },
        ],
      },
    ],
  },

  lv0_pi_trial: {
    id: 'lv0_pi_trial',
    stage: 1,
    code: 'Lv.0 序章：PI 的審判',
    title: '金教授面談與實驗衣授袍',
    speakerPresetId: 'preset_professor',
    speakerName: '金教授',
    speakerTitle: '實驗室主持人 (PI)',
    requiredRoom: 'prof_office',
    requiredRoomLabel: '金教授辦公室',
    triggerKind: 'npc',
    objectiveText: '到【金教授辦公室】找金教授按 E 面談拿實驗衣',
    introLines: [
      '金教授推了推桌上的平板，微笑中帶著一絲難以捉摸的威壓：「哦，你就是剛考過門禁的小菜鳥？」',
      '「想進我這間實驗室跟在我手下做研究，先讓我看看你的基本觀念夠不夠格——答得出來，這件【白色實驗衣】就歸你了。」',
    ],
    outroText:
      '金教授點點頭：「嗯，勉強算個可造之材，我正式收你為實驗室成員！先走出實驗室回到【室外走廊】完成報到，從下一次踏進主實驗室開始，你就有資格穿實驗衣與戴手套——進門記得依序【洗手 → 穿實驗衣 → 戴手套】，離開時反過來喔！」',
    approvalReward: 15,
    retrySpawn: { room: 'main_lab', x: 0, z: 3.45, yaw: Math.PI },
    questions: [
      {
        id: 'lv0q1',
        prompt: '金教授問：「實驗桌上有一瓶沒有貼標籤的透明液體，你覺得應該怎麼處理？」',
        sanityPenalty: 25,
        choices: [
          {
            label: '湊近聞聞看味道，如果沒味道應該就是去離子水，直接倒水槽。',
            isCorrect: false,
            feedback:
              '金教授冷笑：「恭喜你，你剛剛吸了一大口無色無味的揮發性溶劑，差點直接畢業！肝指數 -25！」',
          },
          {
            label: '絕不隨意嗅聞或傾倒，先詢問實驗室成員並依未知廢液規範通報處理；自己配的試劑一律寫明品名、濃度、日期與姓名。',
            isCorrect: true,
            feedback:
              '金教授：「很好！沒有標籤的試劑在我的實驗室裡視同毒藥，這點警覺性我喜歡。」',
          },
          {
            label: '先滴一滴在衛生紙上看會不會冒煙，沒冒煙就收進櫃子假裝沒看到。',
            isCorrect: false,
            feedback:
              '金教授：「你是在拍抖音科學實驗嗎？出了事我的計畫經費都要拿去賠你！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv0q2',
        prompt: '金教授問：「關於你即將拿到的白色實驗衣，以下哪個行為是絕對禁止的？」',
        sanityPenalty: 25,
        choices: [
          {
            label: '在主實驗室操作時扣好鈕扣，離開實驗室前脫下掛在門口的實驗衣架上。',
            isCorrect: false,
            feedback:
              '金教授挑眉：「這是『正確』行為好嗎？看清楚題目問的是『絕對禁止』的！連題目都看錯，論文怎麼辦？肝指數 -25！」',
          },
          {
            label: '穿著實驗衣直接走出走廊去學生餐廳買便當、上廁所或搭電梯。',
            isCorrect: true,
            feedback:
              '金教授：「沒錯！穿著沾滿未知菌種的實驗衣去買便當，你想讓全校一起幫你做宿主實驗嗎？」',
          },
          {
            label: '定期送洗消毒，不與個人日常衣物混洗。',
            isCorrect: false,
            feedback:
              '金教授嘆氣：「我問的是『禁止』的行為！定期分開清洗是好習慣，你的閱讀理解讓我很焦慮，肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv0q3',
        prompt: '金教授最後問：「操作實驗時不小心打翻一管 P1 級大腸桿菌培養液在實驗桌上，第一步應該怎麼做？」',
        sanityPenalty: 25,
        choices: [
          {
            label: '趁沒人看到，用乾抹布擦一擦丟進一般垃圾桶。',
            isCorrect: false,
            feedback:
              '金教授臉色一沉：「乾抹布會把菌抹滿整張桌子，還丟一般垃圾桶害清潔阿姨中標？肝指數 -25！」',
          },
          {
            label: '先戴上手套，以擦手紙覆蓋溢灑液體，由外往內倒入適當濃度消毒劑（如 75% 酒精或漂白水）靜置作用後，再收進生物危害廢棄物袋。',
            isCorrect: true,
            feedback:
              '金教授露出滿意微笑：「覆蓋防飛濺、由外往內消毒並靜置足夠接觸時間——太好了，你正式錄取了！」',
          },
          {
            label: '立刻大喊失火並啟動全棟消防灑水系統。',
            isCorrect: false,
            feedback:
              '金教授扶額：「打翻 5 mL 菌液你把全實驗室三千萬儀器泡水，你打算留級十年還債嗎？肝指數 -25！」',
          },
        ],
      },
    ],
  },

  lv1_wash_waste: {
    id: 'lv1_wash_waste',
    stage: 1,
    code: 'Lv.1 菜鳥打雜與環安衛',
    title: '生物危害廢棄物分類與滅菌袋綁法',
    speakerPresetId: 'preset_assistant',
    speakerName: '卡比',
    speakerTitle: '資深研究助理',
    requiredRoom: 'main_lab',
    requiredRoomLabel: '主實驗室（洗滌與廢棄物區）',
    triggerKind: 'npc',
    objectiveText: '在【主實驗室】找卡比按 E 完成廢棄物分類考核',
    introLines: [
      '卡比拍拍肚子，指著西側靠牆的洗滌與紅桶廢棄物區：「喔～白袍穿起來像模像樣了嘛！先別笑，菜鳥的第一份工作就是搞懂『垃圾怎麼丟』。」',
      '「我們實驗室環安衛稽核超嚴格，分錯桶或滅菌袋亂綁，被校安中心開單你就等著掃一學期廁所喔！」',
    ],
    outroText:
      '卡比豎起大拇指：「漂亮！廢棄物分類跟鵝頸綁法都過關了！接下來去【主實驗室】右側儀器區找那位黑眼圈快掉到地上的【騎雞學長】，學高速離心機跟滅菌鍋（Lv.2）吧！」',
    approvalReward: 15,
    retrySpawn: { room: 'main_lab', x: -5.8, z: 3.55, yaw: -Math.PI / 2 },
    questions: [
      {
        id: 'lv1q1',
        prompt: '剛剛用完的「沾有菌液的塑膠微量吸管 Tip」與「拆封時撕下來的乾淨外包裝紙袋」，應該怎麼分類？',
        sanityPenalty: 25,
        choices: [
          {
            label: '通通丟進一般黑色垃圾桶，反正都是塑膠和紙。',
            isCorrect: false,
            feedback:
              '卡比：「沾菌 Tip 丟一般垃圾桶？！下週環安衛來抽查，我一定把你的名字寫在稽核報告頭條！肝指數 -25！」',
          },
          {
            label: '沾菌 Tip 投入防穿刺容器／生物危害專用滅菌袋，未受污染的外包裝紙袋丟一般垃圾或資源回收。',
            isCorrect: true,
            feedback:
              '卡比：「沒錯！源頭減量＋正確分流，既安全又不會浪費超貴的高溫滅菌袋。」',
          },
          {
            label: '通通塞進紅色生物危害桶裡一起滅菌，比較省事。',
            isCorrect: false,
            feedback:
              '卡比：「把乾淨紙袋全塞生物醫療廢棄物，清運費是按公斤算的欸！金教授看到帳單會把你塞進滅菌袋！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv1q2',
        prompt: '裝滿感染性培養皿與手套的黃色／紅色高溫滅菌袋，在送進高壓滅菌鍋前，袋口應該怎麼處理？',
        sanityPenalty: 25,
        choices: [
          {
            label: '抽成真空並用耐熱膠帶死命封死，一絲空氣都不能漏。',
            isCorrect: false,
            feedback:
              '卡比：「砰！！高溫蒸汽進不去、袋內壓力爆表，滅菌鍋打開直接變『洋菜爆米花災難現場』！肝指數 -25！」',
          },
          {
            label: '裝到約七分滿，先以「鵝頸式綁法」留出蒸汽透氣縫隙（或微鬆袋口並貼上滅菌指示膠帶），滅菌完成冷卻後再確實封緊。',
            isCorrect: true,
            feedback:
              '卡比：「內行喔！留蒸汽通道讓高溫高壓蒸汽穿透殺菌，滅菌指示帶變黑才算真的滅菌完成！」',
          },
          {
            label: '袋口完全大開不綁，塞到滿出來直接抱去滅菌鍋。',
            isCorrect: false,
            feedback:
              '卡比：「走到一半培養皿滾出來摔碎在走廊，你想上演《屍速實驗室》嗎？肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv1q3',
        prompt: '如果不小心打破了裝有菌液的玻璃試管，這些沾菌碎玻璃該丟哪裡？',
        sanityPenalty: 25,
        choices: [
          {
            label: '徒手撿起來，直接丟進普通薄塑膠滅菌袋。',
            isCorrect: false,
            feedback:
              '卡比：「徒手撿碎玻璃＋刺破薄塑膠袋，你是想同時體驗破傷風跟菌血症嗎？肝指數 -25！」',
          },
          {
            label: '先消毒，再以鑷子／掃具夾取放入「防穿刺硬殼尖銳物廢棄桶 (Sharps Container)」，切勿直接丟入軟塑膠袋。',
            isCorrect: true,
            feedback:
              '卡比：「100 分！尖銳物一定要進硬殼防穿刺桶，保護自己也保護後面幫忙清運的人。」',
          },
          {
            label: '沖進實驗桌洗手台的排水孔沖掉。',
            isCorrect: false,
            feedback:
              '卡比：「水管堵死又割傷水電師傅，你這個月津貼全部拿去修水管都不夠！肝指數 -25！」',
          },
        ],
      },
    ],
  },

  lv2_instruments: {
    id: 'lv2_instruments',
    stage: 1,
    code: 'Lv.2 焦慮的碩班學長',
    title: '高速離心機配平與高壓滅菌鍋操作',
    speakerPresetId: 'preset_senior_qijun',
    speakerName: '騎雞學長',
    speakerTitle: '黑眼圈碩班學長',
    requiredRoom: 'main_lab',
    requiredRoomLabel: '主實驗室（東側儀器區）',
    triggerKind: 'npc',
    objectiveText: '在【主實驗室】找騎雞學長按 E 完成儀器區考核',
    introLines: [
      '騎雞學長緊抱著紀錄板，眼神微微發抖：「你、你終於來了……我剛剛差點以為這台離心機要起飛撞破牆壁……」',
      '「這兩台——高速離心機跟高壓滅菌鍋——是本實驗室最容易出人命的儀器！我考你三題，沒答對你絕對不准碰它們！」',
    ],
    outroText:
      '騎雞學長如釋重負地長呼一口氣：「呼……你居然全答對了！看來不用擔心你把實驗室炸掉了。恭喜你完成整個 Stage 1 的 P1 基礎訓練，週末好好睡一覺，下週準備挑戰 P2 門禁考吧！」',
    approvalReward: 20,
    retrySpawn: { room: 'main_lab', x: 5.8, z: 3.55, yaw: Math.PI / 2 },
    questions: [
      {
        id: 'lv2q1',
        prompt: '騎雞學長顫聲問：「你現在只有 3 支裝著 1.5 mL 菌液的微量離心管，要放進 12 孔高速離心機（12,000 rpm），怎麼放才不會讓轉子起飛？」',
        sanityPenalty: 25,
        choices: [
          {
            label: '隨便插在 1、2、3 號相鄰的孔，反正才 1.5 mL 很輕沒差。',
            isCorrect: false,
            feedback:
              '騎雞學長崩潰大喊：「12,000 rpm 下 1 克失衡就能讓轉子變電鋸！整台 40 萬的離心機在跳街舞了啦！肝指數 -25！」',
          },
          {
            label: '排成正三角形對稱（例如 1、5、9 號孔），或補 1 支等重水配平管成對稱兩組（如 1-7、4-10），確保重心與重量絕對對稱。',
            isCorrect: true,
            feedback:
              '騎雞學長鬆了一口氣：「對！絕對對稱配平，而且重量也要一致，離心機運轉才不會發出奪命敲擊聲！」',
          },
          {
            label: '在對面放一支裝滿 1.5 mL 乙醇的管子就好，體積一樣就平衡了。',
            isCorrect: false,
            feedback:
              '騎雞學長扶眼鏡：「乙醇密度只有 0.79，跟水差超多！高速離心看的是『質量（重量）』不是只看液面高度！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv2q2',
        prompt: '準備用高壓滅菌鍋幫一瓶裝有 500 mL LB 培養基的玻璃血清瓶滅菌，瓶蓋與標準滅菌條件應該是？',
        sanityPenalty: 25,
        choices: [
          {
            label: '瓶蓋死命轉到最緊防止水分蒸發，設 100°C 煮 5 分鐘。',
            isCorrect: false,
            feedback:
              '騎雞學長抱頭：「瓶蓋鎖死會炸成玻璃手榴彈，100°C 5 分鐘連細菌芽孢都在裡面泡溫泉咧！肝指數 -25！」',
          },
          {
            label: '液量不超過瓶身 2/3，瓶蓋「旋鬆半圈至一圈」並貼滅菌指示膠帶，設定 121°C、15 psi（約 1.2 kg/cm²）至少 15–20 分鐘。',
            isCorrect: true,
            feedback:
              '騎雞學長激動點頭：「沒錯！121°C、15 psi、15–20 分鐘，而且瓶蓋一定要旋鬆透氣，才不會爆瓶！」',
          },
          {
            label: '把瓶子裝到 100% 全滿，瓶蓋完全拿掉不蓋，設 150°C 烤 1 小時。',
            isCorrect: false,
            feedback:
              '騎雞學長哭笑不得：「裝滿會全部沸騰溢出把滅菌鍋底燒焦，你等著刷鍋刷到論文寫不完！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv2q3',
        prompt: '高壓滅菌鍋剛「嗶嗶」響完結束，你非常趕時間想拿裡面的培養基，這時候該看什麼才能開蓋？',
        sanityPenalty: 25,
        choices: [
          {
            label: '立刻硬轉把手打開鍋蓋，順便拿蒸汽敷臉。',
            isCorrect: false,
            feedback:
              '騎雞學長尖叫：「裡面還有高壓跟 121°C 過熱蒸汽！你硬開蓋不是敷臉是直接進燒燙傷中心！肝指數 -25！」',
          },
          {
            label: '確認壓力錶完全歸零（0 psi）且溫度降至 80°C 以下，戴上隔熱手套並站側面緩慢開啟鍋蓋避開餘熱蒸汽。',
            isCorrect: true,
            feedback:
              '騎雞學長拍拍你的肩：「壓力歸零、溫度降下來、戴隔熱手套從側面開蓋——你比去年的學弟穩重太多了！」',
          },
          {
            label: '打開排氣閥後一秒就開蓋，不用看壓力錶。',
            isCorrect: false,
            feedback:
              '騎雞學長抖了一下：「液體滅菌快速排氣會瞬間暴沸噴泉，而且沒歸零開蓋超危險！肝指數 -25！」',
          },
        ],
      },
    ],
  },

  // ---------------------------------------------------------------------------
  // STAGE 2: P2 核心實驗室技能
  // ---------------------------------------------------------------------------
  stage2_quiz: {
    id: 'stage2_quiz',
    stage: 2,
    code: 'Stage 2 資格小考',
    title: 'P2 實驗室進出管制與 PPE 穿脫順序',
    speakerPresetId: 'preset_senior',
    speakerName: 'P2 門禁系統（小英學姊出題）',
    speakerTitle: 'BSL-2 門禁資格考核',
    requiredRoom: 'main_lab',
    requiredRoomLabel: '主實驗室（西側 P2 實驗室大門）',
    triggerKind: 'door',
    objectiveText: '走向左側【P2 大門】通過 Stage 2 資格考解鎖 P2',
    introLines: [
      'P2 門禁對講機傳出小英學姊慵懶又帶點嘲諷的聲音：「喲～睡完週末復活啦？想進我們 P2 生物安全實驗室，先過這關再說！」',
      '「這裡面養的可不是溫馴的大腸桿菌，給我好好搞懂 P2 進出管制跟真實 PPE 穿脫順序——別拿資深學姊的隨性當藉口，菜鳥給我照 SOP 答！」',
    ],
    outroText:
      '「嗶——綠燈亮起！P2 實驗室門禁解鎖，順便配發你一雙【丁腈防護手套】！進門來【無菌操作台 BSC】前面找我，準備接受 Lv.3 劃線考驗吧～」',
    approvalReward: 10,
    retrySpawn: { room: 'main_lab', x: -5.8, z: -0.25, yaw: -Math.PI / 2 },
    questions: [
      {
        id: 's2q1',
        prompt: '關於 P2（BSL-2）生物安全實驗室的進出與環境管制，以下敘述何者正確？',
        sanityPenalty: 25,
        choices: [
          {
            label: '為了通風涼快，做實驗時應該用門擋把 P2 大門卡開。',
            isCorrect: false,
            feedback:
              '小英學姊：「把門卡開？你是想讓二級病原體氣膠飄出來跟整間主實驗室打招呼嗎？P2 門必須隨時保持關閉！肝指數 -25！」',
          },
          {
            label: '門口張貼生物危害標誌與負責人資訊，門禁控管僅限受訓人員進入，操作時大門保持關閉並維持正確氣流方向。',
            isCorrect: true,
            feedback:
              '小英學姊：「嗯哼，有背熟嘛！標誌清楚、門禁管制、隨時關門，這才是 P2 的基本尊重。」',
          },
          {
            label: '只要穿著白袍，外面路過的好朋友也可以帶進 P2 參觀拍照打卡。',
            isCorrect: false,
            feedback:
              '小英學姊翻白眼：「打卡地點標『衛福部通報現場』嗎？未授權人員嚴禁進入 P2！肝指數 -25！」',
          },
        ],
      },
      {
        id: 's2q2',
        prompt: '進入高規格 P2 作業區前，標準個人防護裝備（PPE）的正確「穿戴順序（Donning）」為何？',
        sanityPenalty: 25,
        choices: [
          {
            label: '先戴手套 → 再穿實驗衣 → 再戴口罩與護目鏡（手才乾淨）。',
            isCorrect: false,
            feedback:
              '小英學姊：「戴著手套再去穿衣服拉拉鍊，手套還沒開始實驗就被你弄髒弄破了！手套是『最後』戴的！肝指數 -25！」',
          },
          {
            label: '手部清潔 → 實驗衣 → 口罩 → 護目鏡／面罩 → 最後戴上手套（並包覆實驗衣袖口）。',
            isCorrect: true,
            feedback:
              '小英學姊：「完美！衣→罩→鏡→套，最後戴手套並蓋住袖口，這樣手腕才不會露出來中招。」',
          },
          {
            label: '先戴護目鏡 → 再戴手套 → 最後再把實驗衣硬套在最外面。',
            isCorrect: false,
            feedback:
              '小英學姊：「你試試看戴著丁腈手套穿實驗衣袖子有多狼狽，順序全亂套了啦！肝指數 -25！」',
          },
        ],
      },
      {
        id: 's2q3',
        prompt: '結束 P2 操作準備離開時，標準 PPE 的正確「卸除順序（Doffing）」應該先脫哪一樣，以降低自我污染？',
        sanityPenalty: 25,
        choices: [
          {
            label: '先脫「最髒的手套」（由內往外翻脫）→ 護目鏡 → 實驗衣 → 最後脫口罩 → 立即以肥皂清水徹底洗手。',
            isCorrect: true,
            feedback:
              '小英學姊：「賓果！先把最可能沾染病原體的手套翻脫，口罩留到最後，卸除完立刻洗手，恭喜通過 P2 資格考！」',
          },
          {
            label: '直接戴著剛摸過菌的手套，先伸手去摘臉上的口罩和護目鏡。',
            isCorrect: false,
            feedback:
              '小英學姊倒抽一口氣：「你直接把 P2 菌塗在自己口鼻上？！最髒的手套一定要『第一個』翻脫！肝指數 -25！」',
          },
          {
            label: '全部穿著直接走出 P2 到主實驗室再慢慢脫。',
            isCorrect: false,
            feedback:
              '小英學姊：「你把 P2 污染整套打包外帶到主實驗室？！PPE 必須在 P2 緩衝／出口處卸除！肝指數 -25！」',
          },
        ],
      },
    ],
  },

  lv3_bsc_streak: {
    id: 'lv3_bsc_streak',
    stage: 2,
    code: 'Lv.3 無菌操作台的考驗',
    title: '生物安全櫃 (BSC) 與金屬接種環劃線分離',
    speakerPresetId: 'preset_senior',
    speakerName: '小英學姊',
    speakerTitle: 'P2 資深學姊',
    requiredRoom: 'p2_lab',
    requiredRoomLabel: 'P2 生物安全實驗室（BSC 前）',
    triggerKind: 'npc',
    objectiveText: '在【P2 實驗室】找小英學姊按 E 完成 BSC 劃線考驗',
    introLines: [
      '小英學姊站在發亮的生物安全櫃前，雙手抱胸：「不錯喔，菜鳥真的混進 P2 了！別盯著我沒穿白袍看，等你發兩篇論文再來談資歷潛規則～」',
      '「現在輪到你的重頭戲：在【無菌操作台 BSC】內用金屬接種環做四區劃線分離！手一抖把洋菜挖爛，這盤直接報廢重來喔！」',
    ],
    outroText:
      '小英學姊難得稱讚：「哎喲，單一菌落分得挺漂亮的嘛，洋菜表面完全沒刮破！最後一關【Lv.4 二級感染材料處理】會由金教授親自巡查驗收，等金教授走進【P2 實驗室】時快找他吧！」',
    approvalReward: 15,
    retrySpawn: { room: 'p2_lab', x: 1.85, z: 0, yaw: -Math.PI / 2 },
    questions: [
      {
        id: 'lv3q1',
        prompt: '啟動生物安全櫃（BSC）準備操作前，拉門高度、風機運轉與檯面擺放的正確做法是？',
        sanityPenalty: 25,
        choices: [
          {
            label: '把玻璃拉門拉到最高才好伸手，順便把參考書跟廢棄物袋全堆在前方進氣格柵上。',
            isCorrect: false,
            feedback:
              '小英學姊：「拉門過高＋堵住前方氣柵＝氣簾保護直接歸零！你在幫氣膠開逃生門嗎？肝指數 -25！」',
          },
          {
            label: '拉門調至標準作業高度，先開風機預吹淨化（約 5–10 分鐘）並以 75% 酒精擦拭檯面，切勿遮擋前後進氣格柵。',
            isCorrect: true,
            feedback:
              '小英學姊：「很好！維持完整氣簾、淨氣柵暢通，操作動作放輕不大幅揮手，這才叫無菌操作！」',
          },
          {
            label: '同時開著 UV 殺菌燈伸手進去劃線，可以順便幫手消毒。',
            isCorrect: false,
            feedback:
              '小英學姊大叫：「UV 燈會灼傷皮膚跟眼睛角膜！操作前一定要先關 UV 燈再開照明燈啦！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv3q2',
        prompt: '使用金屬接種環進行「四區劃線分離（Quadrant Streaking）」時，灼燒滅菌後直接沾取菌液會發生什麼事？正確手法是什麼？',
        sanityPenalty: 25,
        choices: [
          {
            label: '燒到紅通通立刻沾菌液，順便聽「滋——」的療癒聲音。',
            isCorrect: false,
            feedback:
              '小英學姊：「你聽到的不是療癒聲，是整團菌被烤成焦炭＋產生感染性飛沫氣膠的慘叫聲！肝指數 -25！」',
          },
          {
            label: '先待接種環冷卻（可輕觸洋菜空白邊緣確認無滋聲），再沾菌並以「極淺角度（平貼滑動）」輕劃洋菜表面，每換一區皆需重新滅菌冷卻。',
            isCorrect: true,
            feedback:
              '小英學姊：「漂亮！充分冷卻＋淺角度輕滑，既不燙死菌也不會刮破洋菜膠體，明天肯定長出超美單一菌落！」',
          },
          {
            label: '以 90 度垂直用力刺進洋菜裡像耕田一樣來回刮，菌才附著得牢。',
            isCorrect: false,
            feedback:
              '小英學姊看著慘不忍睹的培養皿：「你是在做微生物分離還是在刻木雕？洋菜全爛掉還雜菌橫生，肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv3q3',
        prompt: '劃線完成後，培養皿準備放進 37°C 培養箱時，應該怎麼擺放與標記？',
        sanityPenalty: 25,
        choices: [
          {
            label: '寫在皿蓋正中央，然後「蓋子朝上」平放進去。',
            isCorrect: false,
            feedback:
              '小英學姊：「蓋子朝上會凝結水珠滴回洋菜把菌沖成一鍋粥，而且蓋子跟底盤萬一互換就全搞混了！肝指數 -25！」',
          },
          {
            label: '在「底盤（有洋菜那側）邊緣」標記菌名、日期與操作者，並以「倒置（蓋子朝下、洋菜朝上）」方式放入培養箱。',
            isCorrect: true,
            feedback:
              '小英學姊：「完全正確！寫在底盤防混淆、倒置防冷凝水滴落，你已經有點像個正牌研究生了～」',
          },
          {
            label: '不用寫名字，反正整台培養箱我記得我放哪裡。',
            isCorrect: false,
            feedback:
              '小英學姊冷笑：「明天卡比跟佳玲一打開看到無名培養皿，直接照規矩當不明廢棄物幫你送進滅菌鍋喔！肝指數 -25！」',
          },
        ],
      },
    ],
  },

  lv4_p2_pathogen: {
    id: 'lv4_p2_pathogen',
    stage: 2,
    code: 'Lv.4 二級感染材料的使用',
    title: 'BSL-2 病原體檢體防護與移出前滅菌流程',
    speakerPresetId: 'preset_professor',
    speakerName: '金教授',
    speakerTitle: '最終許可證主考官 (PI)',
    requiredRoom: 'p2_lab',
    requiredRoomLabel: 'P2 生物安全實驗室內部',
    triggerKind: 'npc',
    objectiveText: '在【P2 實驗室】找金教授按 E 完成最終驗收',
    introLines: [
      '金教授走進 P2 實驗室，滿意地看了一眼你的白袍與手套：「很好，聽小英說你的劃線技術沒把洋菜挖穿。」',
      '「這就是最後一關——【二級感染性生物材料處理】與【廢棄物移出 P2 前處理】。全數通過，PI 滿意度就達標 100 分，我立刻核發《獨立操作許可證》給你！」',
    ],
    outroText:
      '金教授露出難得燦爛的笑容：「滿分 100！從進門門禁、環安衛分類、離心滅菌、無菌劃線到 P2 病原體管控全數完美過關——恭喜你正式取得本實驗室的《獨立操作許可證》！」',
    approvalReward: 15,
    retrySpawn: { room: 'p2_lab', x: 1.85, z: 0, yaw: -Math.PI / 2 },
    questions: [
      {
        id: 'lv4q1',
        prompt: '你需要震盪混合（Vortex）或離心含有二級病原體（RG2）的檢體管，以下哪項防護措施是必須的？',
        sanityPenalty: 25,
        choices: [
          {
            label: '在開放式實驗桌上直接震盪，反正管蓋看起來有蓋緊。',
            isCorrect: false,
            feedback:
              '金教授皺眉：「任何可能產生氣膠的操作（震盪、混勻、離心開封）暴露在開放環境都可能導致吸入感染！肝指數 -25！」',
          },
          {
            label: '凡可能產生氣膠的操作皆於 BSC 內進行；離心須使用具防氣膠密封蓋的安全離心杯，並在 BSC 內裝卸檢體管。',
            isCorrect: true,
            feedback:
              '金教授點頭：「非常正確！氣膠是實驗室感染最大元凶，安全離心杯配 BSC 裝卸才是標準 P2 防護。」',
          },
          {
            label: '屏住呼吸五秒鐘在門口快速搖一搖就好。',
            isCorrect: false,
            feedback:
              '金教授：「你以為閉氣五秒病原體就會自動消失嗎？你後面走進來的人全吸進去了！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv4q2',
        prompt: '在 P2 實驗室內操作完畢，有一袋沾染二級病原體的感染性固體廢棄物要移出 P2 實驗室處理，正確的「移出前處理流程」是？',
        sanityPenalty: 25,
        choices: [
          {
            label: '直接提著單層塑膠袋穿過主實驗室走廊，順便放著等明天再說。',
            isCorrect: false,
            feedback:
              '金教授嚴厲制止：「未經去活化或防滲雙層密封就提著病原體在公共區趴趴走，這可是重大生物安全違規！肝指數 -25！」',
          },
          {
            label: '先於 P2 內完成初步去活化／高壓滅菌（或裝入雙層防滲生物危害滅菌袋＋密閉防漏硬殼傳遞桶並標示生物危害），確認外表面消毒無滲漏後方可移送高壓滅菌。',
            isCorrect: true,
            feedback:
              '金教授：「完全正確！『感染性廢棄物不帶菌出門』——就地滅菌或雙層密閉防漏容器外表面消毒後專線滅菌，滴水不漏！」',
          },
          {
            label: '倒一點自來水稀釋一下就可以跟一般廢棄物一起丟掉。',
            isCorrect: false,
            feedback:
              '金教授嘆氣：「稀釋不會殺死二級病原體，你這是把生安檢驗科直接請來喝茶！肝指數 -25！」',
          },
        ],
      },
      {
        id: 'lv4q3',
        prompt: '最後一題：若二級病原體檢體不幸在 BSC 檯面內少量溢灑，下列處置哪一項正確？',
        sanityPenalty: 25,
        choices: [
          {
            label: '立刻關掉 BSC 風機電源，跑出門外假裝什麼都沒發生。',
            isCorrect: false,
            feedback:
              '金教授：「關掉風機會讓氣膠瞬間外逸！BSC 內溢灑時風機反而要保持運轉並立即處理！肝指數 -25！」',
          },
          {
            label: '保持 BSC 風機運轉，立刻以吸收紙覆蓋溢灑處並緩慢淋上新鮮配製之 10% 漂白水（有效氯約 5,000 ppm）靜置至少 20–30 分鐘消毒，再清理收進滅菌袋並回報 PI。',
            isCorrect: true,
            feedback:
              '金教授鼓掌：「風機保持運轉、覆蓋防濺、適當濃度漂白水充足接觸時間、清理並誠實回報——你完全具備獨立操作資格了！」',
          },
          {
            label: '拿吸塵器把地上的跟檯面上的液體一起吸乾淨。',
            isCorrect: false,
            feedback:
              '金教授傻眼：「普通吸塵器會把病原體霧化成超級氣膠噴向全實驗室！這題扣分不冤吧？肝指數 -25！」',
          },
        ],
      },
    ],
  },
};

export const BAD_ENDINGS: BadEndingVariant[] = [
  {
    title: '過勞昏倒在無菌操作台上',
    badge: 'BAD ENDING #01 · 肝指數歸零',
    description:
      '連續被 NPC 毒舌加上一連串工安驚魂，你的肝指數徹底歸零。你在生物安全櫃前眼皮一沉，臉直接貼在玻璃拉門上昏睡過去，夢裡還聽到離心機在跳踢踏舞……',
    epilogueQuote: '「聽說那位新生最後是被卡比用推車推回宿舍的……」',
  },
  {
    title: '氣到休學去開「無菌操作雞排店」',
    badge: 'BAD ENDING #02 · 轉職成功（？）',
    description:
      '你的理智與肝指數雙雙炸裂！你怒摔紀錄板辦了休學，憑著半吊子的無菌觀念在夜市開了一家《BSL-2 無菌操作雞排店》，招牌主打「121°C 高壓酥炸、對稱配平切塊」，意外大排長龍！',
    epilogueQuote: '「雖然沒有獨立操作許可證，但至少雞排不會長雜菌……」',
  },
];

export const WEEKEND_RECOVERY_EVENT = {
  badge: 'STAGE 1 CLEAR · 隱藏回血事件',
  title: '週末睡了兩天！',
  description:
    '歷經 P1 實驗室的震撼教育，你終於撐完了 Stage 1 的所有基礎考核！週六週日你把手機開飛航，一口氣連睡 36 小時、補喝兩碗雞湯——你的精神與肝臟奇蹟般滿血復活了！',
  effectText: '💚 肝指數已完全恢復至 100 / 100！解鎖前往【P2 實驗室大門】參加 Stage 2 資格小考！',
};

export const VICTORY_ENDING = {
  badge: 'ALL CLEAR · PI 滿意度 100 / 100',
  title: '恭喜獲得《獨立操作許可證》！',
  subtitle: '《微累人生》微生物實驗室全階段通關',
  description:
    '你成功熬過了金教授的審判、卡比的廢棄物稽核、騎雞學長的離心機恐懼，以及小英學姊在 P2 無菌操作台的毒舌特訓！從今天起，你正式成為能獨當一面的微生物實驗室合格研究員！',
  note: '（但別高興太早，下週一早上九點的 Group Meeting 報告簡報還在等你喔 😈）',
};

/**
 * Room-aware casual dialogues when the player bumps into an NPC who is either:
 * 1) The current quest target, but encountered in the WRONG room (reminds player where to meet!)
 * 2) Not the current quest target (fun lab ecology & seniority-rule black humor!)
 */
export function getNpcCasualDialogue(
  npcPresetId: string,
  currentRoom: ZoneId,
  activeStep: QuestStepId,
  playerName: string,
  targetNpcCurrentRoomLabel?: string
): { speaker: string; roleTag: string; lines: string[] } {
  const activeQuest = activeStep === 'completed' ? null : QUEST_LEVELS[activeStep];

  // Case 1: Player bumped into the active quest NPC, but in the WRONG room!
  if (
    activeQuest &&
    activeQuest.triggerKind === 'npc' &&
    activeQuest.speakerPresetId === npcPresetId &&
    currentRoom !== activeQuest.requiredRoom
  ) {
    if (npcPresetId === 'preset_professor' && activeStep === 'lv0_pi_trial') {
      return {
        speaker: '金教授',
        roleTag: '實驗室主持人 (PI) · 非指定地點',
        lines: [
          `「${playerName}？你考過門禁啦，不過在走道上談收留太隨便了。」`,
          '「等我巡完回到【金教授辦公室】坐下，你再進辦公室找我正式面談吧！（別問我為什麼沒穿白袍，我現在是來巡視跟看數據的 PI～）」',
        ],
      };
    }
    if (npcPresetId === 'preset_professor' && activeStep === 'lv4_p2_pathogen') {
      return {
        speaker: '金教授',
        roleTag: '實驗室主持人 (PI) · 非指定地點',
        lines: [
          `「${playerName}，最後一關【二級感染材料驗收】不能只在外面嘴上說說。」`,
          '「等我等一下走進【P2 生物安全實驗室】巡查時，我們就在 P2 裡面實地考核！」',
        ],
      };
    }
    if (npcPresetId === 'preset_assistant' && activeStep === 'lv1_wash_waste') {
      return {
        speaker: '卡比',
        roleTag: '資深研究助理 · 非指定地點',
        lines: [
          `「欸 ${playerName}，我現在在忙著補貨跟巡設備啦！」`,
          '「想學【Lv.1 廢棄物分類與滅菌袋綁法】，等我走回【主實驗室】洗滌廢棄物區再找我談喔！」',
        ],
      };
    }
    if (npcPresetId === 'preset_senior_qijun' && activeStep === 'lv2_instruments') {
      return {
        speaker: '騎雞學長',
        roleTag: '焦慮碩班學長 · 非指定地點',
        lines: [
          '「啊……等一下，我剛想到我的菌可能忘記放進培養箱了，頭好痛……」',
          '「【Lv.2 離心機跟滅菌鍋教學】要在設備旁邊講才準，等我晃回【主實驗室】儀器區再找我！」',
        ],
      };
    }
    if (npcPresetId === 'preset_senior' && activeStep === 'lv3_bsc_streak') {
      return {
        speaker: '小英學姊',
        roleTag: 'P2 資深學姊 · 非指定地點',
        lines: [
          `「喲，${playerName}，這裡又沒有無菌操作台（BSC），怎麼教你劃線？」`,
          '「等我回到【P2 生物安全實驗室】站在操作台前面，你再進來找我驗收吧～」',
        ],
      };
    }
  }

  // Case 2: Simple editable casual dialogues from src/data/npcDialogues.ts
  const simple = pickSimpleNpcGreeting(npcPresetId, playerName, activeStep === 'completed');

  // Undergrads (Xiaoyu / Shiqi) also helpfully mention where the current quest NPC is wandering!
  if (
    (npcPresetId === 'preset_undergrad_xiaoyu' || npcPresetId === 'preset_undergrad_shiqi') &&
    activeQuest &&
    activeQuest.triggerKind === 'npc' &&
    targetNpcCurrentRoomLabel
  ) {
    return {
      ...simple,
      lines: [
        ...simple.lines,
        `「對了，我剛剛看到【${activeQuest.speakerName}】好像在【${targetNpcCurrentRoomLabel}】附近喔！（要在【${activeQuest.requiredRoomLabel}】遇到他才會觸發考核）」`,
      ],
    };
  }

  return simple;
}
