export type CharacterRole = 'professor' | 'assistant' | 'senior' | 'undergrad' | 'rookie';

export type GenderType = 'male' | 'female' | 'neutral';

export type HairStyle =
  | 'long_straight'
  | 'shoulder_length'
  | 'long_wavy'
  | 'bob'
  | 'high_ponytail'
  | 'bun'
  | 'double_bun'
  | 'short_messy'
  | 'side_part'
  | 'buzz_undercut'
  | 'slick_back'
  | 'short_neat'
  | 'hairnet';

export type HighlightMode = 'none' | 'ombre' | 'streaks' | 'both';

export type FacialHairType = 'none' | 'mustache' | 'beard';

export type FacialExpression = 'normal' | 'happy' | 'focused' | 'tired' | 'confused' | 'smug' | 'angry';

export type InnerTopStyle =
  | 'tshirt'
  | 'collar_shirt'
  | 'shirt_tie'
  | 'blouse_bow'
  | 'vneck_knit'
  | 'turtleneck'
  | 'cardigan';

export type BottomStyle =
  | 'long_skirt'
  | 'knee_skirt'
  | 'short_skirt'
  | 'mini_skirt'
  | 'pants'
  | 'shorts'
  | 'skinny_pants'
  | 'baggy_jeans';

export type ShoeStyle = 'sneakers' | 'loafers' | 'boots' | 'heels';

export type PropId =
  | 'none'
  | 'pipette_blue'
  | 'pipette_yellow'
  | 'clipboard'
  | 'tablet'
  | 'inoculation_loop'
  | 'serum_bottle'
  | 'sop_manual'
  | 'reagent_box'
  | 'petri_dish'
  | 'erlenmeyer_flask'
  | 'test_tube_rack'
  | 'centrifuge_box';

export interface CharacterConfig {
  id: string;
  name: string;
  role: CharacterRole;
  gender: GenderType;

  // Height & Body Build (瘦/標準/胖, 矮/標準/高, 啤酒肚)
  heightScale: number; // ~0.85 (petite) to 1.12 (tall)
  bodyBuild: number;   // ~0.82 (slim) to 1.28 (chubby)
  hasBeerBelly: boolean;

  // Appearance, face & makeup
  skinColor: string;
  eyeColor: string;
  expression: FacialExpression;
  hasBlush: boolean;
  hasMakeup: boolean; // Exaggerated lashes, soft eyeshadow & rosy lip gloss
  hasEyeBags: boolean;
  facialHair: FacialHairType;

  // Modular hair & two-tone Morandi highlight system
  hairStyle: HairStyle;
  baseHairColor: string;
  highlightHairColor: string;
  highlightMode: HighlightMode;

  // Inner casual layer & footwear
  innerTopStyle: InnerTopStyle;
  innerTopColor: string;
  tieColor: string;
  bottomStyle: BottomStyle;
  bottomColor: string;
  shoeStyle: ShoeStyle;
  shoeColor: string;

  // Outer biosafety / lab protective layer (no goggles or masks in this lab)
  hasLabCoat: boolean;
  hasGloves: boolean;
  gloveColor: string;
  hasGlasses: boolean;
  hasIdBadge: boolean;
  /** Optional casual baseball cap perched atop hair crown */
  hasBaseballCap?: boolean;
  capColor?: string;

  // Default equipped prop
  defaultProp: PropId;
}

export interface CharacterPreset {
  id: string;
  role: CharacterRole;
  title: string;
  subtitle: string;
  config: CharacterConfig;
}

export interface ColorSwatch {
  name: string;
  hex: string;
}

/**
 * Low-saturation Morandi matte hair palette (SPEC.md §3.2)
 */
export const MORANDI_BASE_HAIR_PALETTE: ColorSwatch[] = [
  { name: '可可深棕', hex: '#4b3629' },
  { name: '石墨炭黑', hex: '#2b303a' },
  { name: '柔霧櫻花粉', hex: '#e696b5' },
  { name: '冷霧銀灰', hex: '#8894a3' },
  { name: '暖茶栗棕', hex: '#6e4e3d' },
  { name: '暮夜靛灰', hex: '#3d4d66' },
  { name: '霧感奶茶', hex: '#8a7460' },
];

export const MORANDI_HIGHLIGHT_PALETTE: ColorSwatch[] = [
  { name: '莓果桃粉紅', hex: '#cf5687' },
  { name: '奶油淺櫻粉', hex: '#f7c5da' },
  { name: '霧灰玫瑰', hex: '#d48da4' },
  { name: '莫蘭迪晴藍', hex: '#6ca4c7' },
  { name: '鼠尾草薄荷', hex: '#7eb39e' },
  { name: '奶油燕麥金', hex: '#e2c58d' },
  { name: '淡薰衣草紫', hex: '#ad96d1' },
  { name: '焦糖暖橘', hex: '#d89668' },
];

export const INNER_TOP_PALETTE: ColorSwatch[] = [
  { name: '優雅紫羅蘭', hex: '#9470cc' },
  { name: '薰衣草淡紫', hex: '#b19cd9' },
  { name: '奶油象牙白', hex: '#f6f1e7' },
  { name: '柔霧櫻花粉', hex: '#edb4c0' },
  { name: '乾燥玫瑰粉', hex: '#c97b8e' },
  { name: '氣質酒紅', hex: '#9e3b4e' },
  { name: '溫柔燕麥奶茶', hex: '#d6c0a5' },
  { name: '清新草木綠', hex: '#52a878' },
  { name: '鼠尾草灰綠', hex: '#6da694' },
  { name: '任天堂晴空藍', hex: '#5da2de' },
  { name: '陽光蜂蜜黃', hex: '#e5b84b' },
  { name: '經典炭黑', hex: '#282e38' },
];

export const INNER_TOP_STYLE_OPTIONS: Array<{ value: InnerTopStyle; label: string }> = [
  { value: 'blouse_bow', label: '雪紡蝴蝶結襯衫' },
  { value: 'vneck_knit', label: 'V 領針織衫' },
  { value: 'turtleneck', label: '氣質高領毛衣' },
  { value: 'cardigan', label: '針織開襟外套' },
  { value: 'collar_shirt', label: '有領襯衫' },
  { value: 'tshirt', label: '圓領 T 恤' },
  { value: 'shirt_tie', label: '襯衫＋領帶' },
];

export const GLOVE_COLOR_PALETTE: ColorSwatch[] = [
  { name: '丁腈晴藍', hex: '#68b8eb' },
  { name: '丁腈薰衣草紫', hex: '#a389d9' },
  { name: '醫療潔白', hex: '#eef4f8' },
];

export const SHOE_COLOR_PALETTE: ColorSwatch[] = [
  { name: '經典酒紅', hex: '#b83b4d' },
  { name: '紳士深棕', hex: '#4d3629' },
  { name: '百搭漆黑', hex: '#28303d' },
  { name: '奶油象牙白', hex: '#f1f5f9' },
  { name: '焦糖卡其', hex: '#b37d4f' },
  { name: '活力橘紅', hex: '#e85d4a' },
];

export const ROLE_LABELS: Record<CharacterRole, string> = {
  professor: '教授',
  assistant: '研究助理',
  senior: '學長姐',
  undergrad: '大專生',
  rookie: '實驗室菜鳥',
};

export const HAIR_STYLE_OPTIONS: Array<{
  value: HairStyle;
  label: string;
  group: 'female' | 'male' | 'unisex';
}> = [
  { value: 'long_straight', label: '女生 · 及腰長直髮（擺動）', group: 'female' },
  { value: 'shoulder_length', label: '女生 · 氣質及肩中長髮', group: 'female' },
  { value: 'long_wavy', label: '女生 · 浪漫波浪長捲髮', group: 'female' },
  { value: 'bob', label: '女生 · 日系可愛鮑伯頭', group: 'female' },
  { value: 'high_ponytail', label: '女生 · 活力高馬尾（擺動）', group: 'female' },
  { value: 'bun', label: '女生 · 俐落丸子頭／盤髮', group: 'female' },
  { value: 'double_bun', label: '女生 · 可愛雙包頭', group: 'female' },
  { value: 'short_messy', label: '男生 · 任天堂刺蝟短髮', group: 'male' },
  { value: 'side_part', label: '男生 · 韓系中分逗號瀏海', group: 'male' },
  { value: 'buzz_undercut', label: '男生 · 俐落漸層寸頭短髮', group: 'male' },
  { value: 'slick_back', label: '男生 · 後梳紳士油頭', group: 'male' },
  { value: 'short_neat', label: '中性 · 清新側分短髮', group: 'unisex' },
  { value: 'hairnet', label: '通用 · 無菌實驗髮網', group: 'unisex' },
];

export const SHOE_STYLE_OPTIONS: Array<{ value: ShoeStyle; label: string }> = [
  { value: 'sneakers', label: '運動球鞋' },
  { value: 'loafers', label: '紳士皮鞋' },
  { value: 'boots', label: '時尚短靴' },
  { value: 'heels', label: '優雅高跟鞋' },
];

export const BOTTOM_SKIRT_OPTIONS: Array<{ value: BottomStyle; label: string }> = [
  { value: 'long_skirt', label: '長裙' },
  { value: 'knee_skirt', label: '及膝裙' },
  { value: 'short_skirt', label: '短裙' },
  { value: 'mini_skirt', label: '迷你裙' },
];

export const BOTTOM_PANTS_OPTIONS: Array<{ value: BottomStyle; label: string }> = [
  { value: 'pants', label: '長褲' },
  { value: 'shorts', label: '短褲' },
  { value: 'skinny_pants', label: '緊身褲' },
  { value: 'baggy_jeans', label: '寬鬆牛仔褲' },
];

export const BOTTOM_COLOR_PALETTE: ColorSwatch[] = [
  { name: '經典丹寧藍', hex: '#4a6e94' },
  { name: '淺刷色牛仔', hex: '#7ba1c7' },
  { name: '深炭黑', hex: '#2c3544' },
  { name: '氣質深海藍', hex: '#314461' },
  { name: '溫柔卡其杏', hex: '#c2a887' },
  { name: '奶油米白', hex: '#eae2d3' },
  { name: '復古酒紅', hex: '#8a3546' },
  { name: '莫蘭迪灰綠', hex: '#5f7d72' },
];

export const PROP_OPTIONS: Array<{
  id: PropId;
  label: string;
  category: 'none' | 'single' | 'two_hand';
}> = [
  { id: 'none', label: '空手（自然擺臂）', category: 'none' },
  { id: 'pipette_blue', label: '微量吸管（1000µL 藍 Tip）', category: 'single' },
  { id: 'pipette_yellow', label: '微量吸管（200µL 黃 Tip）', category: 'single' },
  { id: 'clipboard', label: '硬殼實驗紀錄板', category: 'single' },
  { id: 'tablet', label: '實驗數據平板電腦', category: 'single' },
  { id: 'inoculation_loop', label: '微生物接種環', category: 'single' },
  { id: 'serum_bottle', label: '血清瓶（培養基瓶）', category: 'single' },
  { id: 'sop_manual', label: '實驗室 SOP 手冊', category: 'single' },
  { id: 'reagent_box', label: '試劑盒', category: 'single' },
  { id: 'petri_dish', label: '培養皿（雙手端持）', category: 'two_hand' },
  { id: 'erlenmeyer_flask', label: '三角燒瓶（雙手端持）', category: 'two_hand' },
  { id: 'test_tube_rack', label: '試管架（雙手端持）', category: 'two_hand' },
  { id: 'centrifuge_box', label: '離心管盒（雙手端持）', category: 'two_hand' },
];

/**
 * Five core laboratory character presets:
 * - Young stylish female professor
 * - Youthful assistant & grad senior
 * - Cheeky, energetic college undergrad & rookie students ("屁孩" vibe)
 */
export const CHARACTER_PRESETS: CharacterPreset[] = [
  {
    id: 'preset_professor',
    role: 'professor',
    title: '金教授（年輕女性）',
    subtitle: '金教授 · 深棕長髮／紫色上衣／長褲高跟鞋',
    config: {
      id: 'npc_prof_jin',
      name: '金教授',
      role: 'professor',
      gender: 'female',
      heightScale: 1.03,
      bodyBuild: 0.88,
      hasBeerBelly: false,
      skinColor: '#ffe7d1',
      eyeColor: '#4a3028',
      expression: 'focused',
      hasBlush: true,
      hasMakeup: true,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'long_straight',
      baseHairColor: '#4b3629',
      highlightHairColor: '#6e4e3d',
      highlightMode: 'none',
      innerTopStyle: 'vneck_knit',
      innerTopColor: '#9470cc',
      tieColor: '#7a54b5',
      bottomStyle: 'pants',
      bottomColor: '#2c3544',
      shoeStyle: 'heels',
      shoeColor: '#28303d',
      hasLabCoat: false,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: false,
      hasIdBadge: true,
      defaultProp: 'tablet',
    },
  },
  {
    id: 'preset_teacher_wang',
    role: 'professor',
    title: '王老師（走廊環安衛巡邏）',
    subtitle: '王老師 · 黃色短髮／白色T恤／深色長褲球鞋／永遠怒氣衝衝',
    config: {
      id: 'npc_teacher_wang',
      name: '王老師',
      role: 'professor',
      gender: 'female',
      heightScale: 1.0,
      bodyBuild: 0.92,
      hasBeerBelly: false,
      skinColor: '#fde3ca',
      eyeColor: '#3b2c26',
      expression: 'angry',
      hasBlush: true,
      hasMakeup: true,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'bob',
      baseHairColor: '#e6c24c',
      highlightHairColor: '#f5dc78',
      highlightMode: 'none',
      innerTopStyle: 'tshirt',
      innerTopColor: '#f8fafc',
      tieColor: '#282e38',
      bottomStyle: 'pants',
      bottomColor: '#1f2937',
      shoeStyle: 'sneakers',
      shoeColor: '#f1f5f9',
      hasLabCoat: false,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: false,
      hasIdBadge: true,
      defaultProp: 'none',
    },
  },
  {
    id: 'preset_assistant',
    role: 'assistant',
    title: '卡比助理',
    subtitle: '卡比 · 黑短髮啤酒肚／黑T黑短褲／深色球鞋',
    config: {
      id: 'npc_asst_kirby',
      name: '卡比',
      role: 'assistant',
      gender: 'male',
      heightScale: 1.01,
      bodyBuild: 1.22,
      hasBeerBelly: true,
      skinColor: '#f7d8bc',
      eyeColor: '#252d3a',
      expression: 'happy',
      hasBlush: false,
      hasMakeup: false,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'short_neat',
      baseHairColor: '#22262e',
      highlightHairColor: '#3a414f',
      highlightMode: 'none',
      innerTopStyle: 'tshirt',
      innerTopColor: '#282e38',
      tieColor: '#282e38',
      bottomStyle: 'shorts',
      bottomColor: '#222832',
      shoeStyle: 'sneakers',
      shoeColor: '#28303d',
      hasLabCoat: false,
      hasGloves: false,
      gloveColor: '#a389d9',
      hasGlasses: false,
      hasIdBadge: true,
      defaultProp: 'serum_bottle',
    },
  },
  {
    id: 'preset_senior',
    role: 'senior',
    title: '小英學姊',
    subtitle: '小英學姊 · 全頭櫻花粉＋多層次桃粉挑染／屁孩表情／綠T寬褲',
    config: {
      id: 'npc_senior_ying',
      name: '小英學姊',
      role: 'senior',
      gender: 'female',
      heightScale: 1.0,
      bodyBuild: 0.89,
      hasBeerBelly: false,
      skinColor: '#fde3ca',
      eyeColor: '#2f3a54',
      expression: 'smug',
      hasBlush: true,
      hasMakeup: true,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'long_wavy',
      baseHairColor: '#e696b5',
      highlightHairColor: '#cf5687',
      highlightMode: 'both',
      innerTopStyle: 'tshirt',
      innerTopColor: '#52a878',
      tieColor: '#52a878',
      bottomStyle: 'baggy_jeans',
      bottomColor: '#4a6e94',
      shoeStyle: 'sneakers',
      shoeColor: '#f1f5f9',
      hasLabCoat: false,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: false,
      hasIdBadge: true,
      defaultProp: 'pipette_blue',
    },
  },
  {
    id: 'preset_senior_qijun',
    role: 'senior',
    title: '騎雞學長（焦慮碩班生）',
    subtitle: '騎雞學長 · 凌亂黑短髮＋濃濃黑眼圈／眼鏡白袍／紀錄板',
    config: {
      id: 'npc_senior_qijun',
      name: '騎雞學長',
      role: 'senior',
      gender: 'male',
      heightScale: 1.02,
      bodyBuild: 0.9,
      hasBeerBelly: false,
      skinColor: '#f3d8c2',
      eyeColor: '#242b38',
      expression: 'tired',
      hasBlush: false,
      hasMakeup: false,
      hasEyeBags: true,
      facialHair: 'none',
      hairStyle: 'short_messy',
      baseHairColor: '#2b303a',
      highlightHairColor: '#454e5e',
      highlightMode: 'none',
      innerTopStyle: 'tshirt',
      innerTopColor: '#6da694',
      tieColor: '#282e38',
      bottomStyle: 'pants',
      bottomColor: '#2c3544',
      shoeStyle: 'sneakers',
      shoeColor: '#28303d',
      hasLabCoat: true,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: true,
      hasIdBadge: true,
      defaultProp: 'clipboard',
    },
  },
  {
    id: 'preset_senior_xiaoping',
    role: 'senior',
    title: '小瓶學長（神秘碩專生）',
    subtitle: '小瓶學長 · 黑褐中分短髮／白長T牛仔褲白球鞋／進實驗室照規矩穿白袍戴手套',
    config: {
      id: 'npc_senior_xiaoping',
      name: '小瓶學長',
      role: 'senior',
      gender: 'male',
      heightScale: 1.03,
      bodyBuild: 0.96,
      hasBeerBelly: false,
      skinColor: '#f8d8bc',
      eyeColor: '#263040',
      expression: 'happy',
      hasBlush: false,
      hasMakeup: false,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'side_part',
      baseHairColor: '#3a2820',
      highlightHairColor: '#4b3629',
      highlightMode: 'none',
      innerTopStyle: 'tshirt',
      innerTopColor: '#f8fafc',
      tieColor: '#282e38',
      bottomStyle: 'pants',
      bottomColor: '#4a6e94',
      shoeStyle: 'sneakers',
      shoeColor: '#f1f5f9',
      hasLabCoat: false,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: true,
      hasIdBadge: true,
      defaultProp: 'none',
    },
  },
  {
    id: 'preset_senior_jialing',
    role: 'senior',
    title: '佳玲學姊（高冷王牌研究生）',
    subtitle: '佳玲學姊 · 纖瘦／長直褐髮／黑高領／黑灰牛仔褲黑鞋／穿白袍',
    config: {
      id: 'npc_senior_jialing',
      name: '佳玲學姊',
      role: 'senior',
      gender: 'female',
      heightScale: 1.01,
      bodyBuild: 0.8,
      hasBeerBelly: false,
      skinColor: '#fce6d4',
      eyeColor: '#252936',
      expression: 'focused',
      hasBlush: false,
      hasMakeup: false,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'long_straight',
      baseHairColor: '#5c4030',
      highlightHairColor: '#6e4e3d',
      highlightMode: 'none',
      innerTopStyle: 'turtleneck',
      innerTopColor: '#1e242e',
      tieColor: '#1e242e',
      bottomStyle: 'skinny_pants',
      bottomColor: '#363d48',
      shoeStyle: 'boots',
      shoeColor: '#1f242d',
      hasLabCoat: true,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: false,
      hasIdBadge: true,
      defaultProp: 'pipette_yellow',
    },
  },
  {
    id: 'preset_undergrad_xiaoyu',
    role: 'undergrad',
    title: '小魚（大專生）',
    subtitle: '小魚 · 黑色長直髮／黑框眼鏡／紅色長袖T／黑灰寬牛仔褲／黑球鞋／穿白袍',
    config: {
      id: 'npc_undergrad_xiaoyu',
      name: '小魚',
      role: 'undergrad',
      gender: 'female',
      heightScale: 0.94,
      bodyBuild: 0.88,
      hasBeerBelly: false,
      skinColor: '#ffe4cc',
      eyeColor: '#2b2626',
      expression: 'happy',
      hasBlush: true,
      hasMakeup: false,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'long_straight',
      baseHairColor: '#1f242d',
      highlightHairColor: '#2d3442',
      highlightMode: 'none',
      innerTopStyle: 'tshirt',
      innerTopColor: '#c93a47',
      tieColor: '#c93a47',
      bottomStyle: 'baggy_jeans',
      bottomColor: '#373e4a',
      shoeStyle: 'sneakers',
      shoeColor: '#22262e',
      hasLabCoat: true,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: true,
      hasIdBadge: true,
      defaultProp: 'sop_manual',
    },
  },
  {
    id: 'preset_undergrad_shiqi',
    role: 'undergrad',
    title: '詩琦（大專生）',
    subtitle: '詩琦 · 長褐直髮／棒球帽／牛仔外套牛仔長褲／白球鞋／穿白袍',
    config: {
      id: 'npc_undergrad_shiqi',
      name: '詩琦',
      role: 'undergrad',
      gender: 'female',
      heightScale: 0.95,
      bodyBuild: 0.89,
      hasBeerBelly: false,
      skinColor: '#fde3ca',
      eyeColor: '#3a2b24',
      expression: 'happy',
      hasBlush: true,
      hasMakeup: false,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'long_straight',
      baseHairColor: '#6e4e3d',
      highlightHairColor: '#8c6752',
      highlightMode: 'none',
      innerTopStyle: 'cardigan',
      innerTopColor: '#4a6e94',
      tieColor: '#f8fafc',
      bottomStyle: 'baggy_jeans',
      bottomColor: '#3f5f82',
      shoeStyle: 'sneakers',
      shoeColor: '#f1f5f9',
      hasLabCoat: true,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: false,
      hasIdBadge: true,
      hasBaseballCap: true,
      capColor: '#2f4569',
      defaultProp: 'test_tube_rack',
    },
  },
  {
    id: 'preset_rookie',
    role: 'rookie',
    title: '實驗室菜鳥（碩一新生）',
    subtitle: '研究生新生 · 俐落深色短髮／眼鏡襯衫長褲／緊張流汗',
    config: {
      id: 'player_rookie',
      name: '碩一新生',
      role: 'rookie',
      gender: 'male',
      heightScale: 1.0,
      bodyBuild: 0.98,
      hasBeerBelly: false,
      skinColor: '#f8d8bc',
      eyeColor: '#263040',
      expression: 'confused',
      hasBlush: false,
      hasMakeup: false,
      hasEyeBags: false,
      facialHair: 'none',
      hairStyle: 'side_part',
      baseHairColor: '#2b303a',
      highlightHairColor: '#4b5563',
      highlightMode: 'none',
      innerTopStyle: 'collar_shirt',
      innerTopColor: '#6da694',
      tieColor: '#376b5a',
      bottomStyle: 'pants',
      bottomColor: '#2c3544',
      shoeStyle: 'sneakers',
      shoeColor: '#f1f5f9',
      hasLabCoat: false,
      hasGloves: false,
      gloveColor: '#68b8eb',
      hasGlasses: true,
      hasIdBadge: false,
      defaultProp: 'sop_manual',
    },
  },
];

export function cloneCharacterConfig(config: CharacterConfig): CharacterConfig {
  return { ...config };
}
