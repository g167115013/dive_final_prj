/**
 * Data-driven standalone room scenes & portal transitions for the 3D Microbiology Lab.
 * Each space (Corridor, Main Lab, Professor's Office, P2 Lab, Freezer Room) is rendered
 * as a clean, uncluttered Nintendo-style miniature diorama with a cutaway South wall
 * so the camera is NEVER blocked by walls.
 */

export type ZoneId =
  | 'corridor'
  | 'main_lab'
  | 'prof_office'
  | 'p2_lab'
  | 'freezer_room'
  | 'grad_lounge';

export interface DoorPortalConfig {
  id: string;
  label: string;
  sublabel: string;
  /** Which wall edge this door sits on inside the current room */
  side: 'north' | 'south' | 'west' | 'east';
  /** Door center in the current room's local space */
  x: number;
  z: number;
  width: number;
  height: number;
  accentColor: string;
  isBiohazard?: boolean;
  /** Trigger zone center (slightly inside the doorway mat) */
  triggerX: number;
  triggerZ: number;
  triggerRadius: number;
  /** Destination room & spawn coordinates inside destination room */
  targetRoom: ZoneId;
  targetSpawn: {
    x: number;
    z: number;
    /** Player facing yaw in destination room (+Z = 0, -Z = PI, +X = PI/2, -X = -PI/2) */
    yaw: number;
  };
}

export interface BenchConfig {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  /** Fixture mounted at the South narrow end of the bench */
  endFixture: 'sink' | 'trash';
}

export interface FreezerUnitConfig {
  id: string;
  kind: 'minus80' | 'minus20' | 'fridge4';
  label: string;
  x: number;
  z: number;
  rotY: number;
}

export interface NpcPlacementConfig {
  presetId: string;
  x: number;
  y?: number;
  z: number;
  rotY: number;
  wearLabCoat: boolean;
  wearGloves: boolean;
}

export interface RoomSceneConfig {
  id: ZoneId;
  name: string;
  subtitle: string;
  accentColor: string;
  floorColor: string;
  floorLineColor: string;
  floorPattern: 'grid' | 'brick' | 'wood';
  backdropColor: string;
  /** Room interior dimensions centered at (0, 0) */
  width: number;
  depth: number;
  wallHeight: number;
  doors: DoorPortalConfig[];
  npcs: NpcPlacementConfig[];
}

export const WORLD_CONSTANTS = {
  wallThickness: 0.28,
  initialRoom: 'corridor' as ZoneId,
  initialSpawn: {
    x: 0.0,
    z: 1.15,
    yaw: Math.PI, // Facing North (-Z) toward the Lab Main Door
  },
};

/** 4 vertical (North-South) laboratory benches inside the standalone Main Lab scene */
export const MAIN_LAB_BENCHES: BenchConfig[] = [
  { id: 'Bench_A', label: 'Bench A · 西外實驗桌', x: -4.7, z: -0.25, width: 1.25, depth: 5.2, height: 0.88, endFixture: 'trash' },
  { id: 'Bench_B', label: 'Bench B · 西內實驗桌', x: -2.15, z: -0.25, width: 1.25, depth: 5.2, height: 0.88, endFixture: 'sink' },
  { id: 'Bench_C', label: 'Bench C · 東內實驗桌', x: 2.15, z: -0.25, width: 1.25, depth: 5.2, height: 0.88, endFixture: 'sink' },
  { id: 'Bench_D', label: 'Bench D · 東外實驗桌', x: 4.7, z: -0.25, width: 1.25, depth: 5.2, height: 0.88, endFixture: 'trash' },
];

export interface LabSopStationConfig {
  id: string;
  kind: 'sink' | 'coat_rack' | 'glove_box' | 'mini_trash' | 'big_trash';
  room: ZoneId;
  label: string;
  /** Bench ID for tabletop mini trash bins */
  benchId?: string;
  x: number;
  y: number;
  z: number;
  interactRadius: number;
}

/**
 * Interactive biosafety entry/exit SOP stations & Monday trash duty bins:
 * Entry order:  Wash Hands (sink) -> Put on Lab Coat (coat_rack) -> Put on Gloves (glove_box)
 * Exit order:   Remove Gloves (glove_box) -> Remove Lab Coat (coat_rack) -> Wash Hands (sink)
 * Monday Duty:  Collect all 4 tabletop mini_trash bins -> Dump into Bench A or Bench D big_trash bin
 */
export const LAB_SOP_STATIONS: LabSopStationConfig[] = [
  { id: 'sink_bench_b', kind: 'sink', room: 'main_lab', label: 'Bench B 洗手台', x: -2.15, y: 1.45, z: 2.75, interactRadius: 1.65 },
  { id: 'sink_bench_c', kind: 'sink', room: 'main_lab', label: 'Bench C 洗手台', x: 2.15, y: 1.45, z: 2.75, interactRadius: 1.65 },
  { id: 'sink_wash_area', kind: 'sink', room: 'main_lab', label: '洗滌區洗手槽', x: -6.95, y: 1.45, z: 1.98, interactRadius: 1.65 },
  { id: 'station_coat_rack', kind: 'coat_rack', room: 'main_lab', label: '實驗衣架', x: -3.1, y: 2.05, z: 4.65, interactRadius: 1.75 },
  { id: 'station_glove_box', kind: 'glove_box', room: 'main_lab', label: '丁腈手套站', x: -4.9, y: 1.55, z: 4.65, interactRadius: 1.75 },
  // 4 tabletop mini cylindrical trash bins (Bench A ~ D) for weekly Monday duty
  { id: 'mini_trash_bench_a', kind: 'mini_trash', room: 'main_lab', benchId: 'Bench_A', label: 'Bench A 桌上小垃圾桶', x: -4.36, y: 1.25, z: 1.57, interactRadius: 1.85 },
  { id: 'mini_trash_bench_b', kind: 'mini_trash', room: 'main_lab', benchId: 'Bench_B', label: 'Bench B 桌上小垃圾桶', x: -1.81, y: 1.25, z: 1.57, interactRadius: 1.85 },
  { id: 'mini_trash_bench_c', kind: 'mini_trash', room: 'main_lab', benchId: 'Bench_C', label: 'Bench C 桌上小垃圾桶', x: 2.49, y: 1.25, z: 1.57, interactRadius: 1.85 },
  { id: 'mini_trash_bench_d', kind: 'mini_trash', room: 'main_lab', benchId: 'Bench_D', label: 'Bench D 桌上小垃圾桶', x: 5.04, y: 1.25, z: 1.57, interactRadius: 1.85 },
  // 2 big bench-end trash bins (Bench A & Bench D, where sinks used to be)
  { id: 'big_trash_bench_a', kind: 'big_trash', room: 'main_lab', label: 'Bench A 末端大垃圾桶', x: -4.7, y: 1.15, z: 2.75, interactRadius: 1.8 },
  { id: 'big_trash_bench_d', kind: 'big_trash', room: 'main_lab', label: 'Bench D 末端大垃圾桶', x: 4.7, y: 1.15, z: 2.75, interactRadius: 1.8 },
];

/** 5 cold-storage units inside the standalone Freezer Room scene */
export const FREEZER_UNITS: FreezerUnitConfig[] = [
  { id: 'Freezer_ULT_1', kind: 'minus80', label: '-80°C #1', x: 2.95, z: -2.1, rotY: -Math.PI / 2 },
  { id: 'Freezer_ULT_2', kind: 'minus80', label: '-80°C #2', x: 2.95, z: -0.35, rotY: -Math.PI / 2 },
  { id: 'Freezer_M20_1', kind: 'minus20', label: '-20°C', x: 2.95, z: 1.35, rotY: -Math.PI / 2 },
  { id: 'Fridge_4C_1', kind: 'fridge4', label: '4°C 試劑櫃 #1', x: -1.15, z: -2.85, rotY: 0 },
  { id: 'Fridge_4C_2', kind: 'fridge4', label: '4°C 培養基櫃 #2', x: 0.55, z: -2.85, rotY: 0 },
];

export interface RoomNavNode {
  id: string;
  x: number;
  z: number;
  /** Optional standing facing direction (radians) when dwelling at this spot */
  lookYaw?: number;
  /** True for desk chair seat (drops character y slightly to sit behind desk) */
  seated?: boolean;
  /** Optional door portal ID if this node is a room-transition doorway */
  doorId?: string;
}

export interface RoomNavGraph {
  nodes: RoomNavNode[];
  edges: Array<[string, string]>;
}

export interface NpcActivitySpot {
  room: ZoneId;
  nodeId: string;
  activityLabel: string;
  /** Higher weight = NPC chooses this activity more often */
  weight: number;
  minDwellSec: number;
  maxDwellSec: number;
}

export interface AutonomousNpcSchedule {
  presetId: string;
  displayName: string;
  walkSpeed: number;
  initialRoom: ZoneId;
  initialNodeId: string;
  /** Whether this NPC wears a white lab coat (false for Prof. Jin, Ying Senior & Kirby Assistant; true for other NPCs) */
  wearLabCoat: boolean;
  wearGlovesInP2: boolean;
  /** If true, strictly dons BOTH lab coat & gloves in lab rooms and removes BOTH in office/corridor/lounge */
  strictLabPpe?: boolean;
  /** Fixed or preferred seat node inside grad_lounge for lunch/nap breaks & studying */
  loungeSeatNodeId?: string;
  activities: NpcActivitySpot[];
}

/**
 * Verified obstacle-free navigation graphs per standalone room.
 * Guarantees autonomous NPCs walk naturally down aisles and around desks/benches without clipping.
 */
export const ROOM_NAV_GRAPHS: Record<ZoneId, RoomNavGraph> = {
  corridor: {
    nodes: [
      { id: 'cor_door', x: 0.0, z: -1.9, lookYaw: Math.PI, doorId: 'door_corridor_to_lab' },
      { id: 'cor_mid', x: 0.0, z: 0.45, lookYaw: 0 },
      { id: 'cor_west', x: -3.2, z: 0.35, lookYaw: Math.PI },
      { id: 'cor_east', x: 3.1, z: 0.35, lookYaw: Math.PI },
    ],
    edges: [
      ['cor_door', 'cor_mid'],
      ['cor_mid', 'cor_west'],
      ['cor_mid', 'cor_east'],
    ],
  },
  main_lab: {
    nodes: [
      { id: 'lab_door_south', x: 0.0, z: 4.75, lookYaw: 0, doorId: 'door_lab_to_corridor' },
      { id: 'lab_door_north', x: 0.0, z: -4.75, lookYaw: Math.PI, doorId: 'door_lab_to_office' },
      { id: 'lab_door_west', x: -7.1, z: -0.25, lookYaw: -Math.PI / 2, doorId: 'door_lab_to_p2' },
      { id: 'lab_door_east', x: 7.1, z: -0.25, lookYaw: Math.PI / 2, doorId: 'door_lab_to_freezer' },
      { id: 'lab_door_east_lounge', x: 7.1, z: -3.25, lookYaw: Math.PI / 2, doorId: 'door_lab_to_lounge' },
      { id: 'lab_center_s', x: 0.0, z: 3.75, lookYaw: Math.PI },
      { id: 'lab_center_mid', x: 0.0, z: -0.25, lookYaw: -Math.PI / 2 },
      { id: 'lab_center_n', x: 0.0, z: -3.85, lookYaw: 0 },
      { id: 'lab_w_outer_s', x: -6.25, z: 3.75, lookYaw: Math.PI / 2 },
      { id: 'lab_w_outer_mid', x: -6.25, z: -0.25, lookYaw: Math.PI / 2 },
      { id: 'lab_w_outer_n', x: -6.25, z: -3.85, lookYaw: Math.PI },
      { id: 'lab_w_inner_s', x: -3.42, z: 3.75, lookYaw: Math.PI },
      { id: 'lab_w_inner_mid', x: -3.42, z: -0.25, lookYaw: Math.PI / 2 },
      { id: 'lab_w_inner_n', x: -3.42, z: -3.85, lookYaw: Math.PI },
      { id: 'lab_e_inner_s', x: 3.42, z: 3.75, lookYaw: Math.PI },
      { id: 'lab_e_inner_mid', x: 3.42, z: -0.25, lookYaw: -Math.PI / 2 },
      { id: 'lab_e_inner_n', x: 3.42, z: -3.85, lookYaw: Math.PI },
      { id: 'lab_e_outer_s', x: 6.25, z: 3.75, lookYaw: -Math.PI / 2 },
      { id: 'lab_e_outer_mid', x: 6.25, z: -0.25, lookYaw: -Math.PI / 2 },
      { id: 'lab_e_outer_n', x: 6.25, z: -3.85, lookYaw: Math.PI },
    ],
    edges: [
      ['lab_door_south', 'lab_center_s'],
      ['lab_door_north', 'lab_center_n'],
      ['lab_door_west', 'lab_w_outer_mid'],
      ['lab_door_east', 'lab_e_outer_mid'],
      ['lab_door_east_lounge', 'lab_e_outer_n'],
      ['lab_door_east_lounge', 'lab_e_outer_mid'],
      // Central spine
      ['lab_center_s', 'lab_center_mid'],
      ['lab_center_mid', 'lab_center_n'],
      // South cross-aisle
      ['lab_w_outer_s', 'lab_w_inner_s'],
      ['lab_w_inner_s', 'lab_center_s'],
      ['lab_center_s', 'lab_e_inner_s'],
      ['lab_e_inner_s', 'lab_e_outer_s'],
      // North cross-aisle
      ['lab_w_outer_n', 'lab_w_inner_n'],
      ['lab_w_inner_n', 'lab_center_n'],
      ['lab_center_n', 'lab_e_inner_n'],
      ['lab_e_inner_n', 'lab_e_outer_n'],
      // Vertical aisles between benches
      ['lab_w_outer_s', 'lab_w_outer_mid'],
      ['lab_w_outer_mid', 'lab_w_outer_n'],
      ['lab_w_inner_s', 'lab_w_inner_mid'],
      ['lab_w_inner_mid', 'lab_w_inner_n'],
      ['lab_e_inner_s', 'lab_e_inner_mid'],
      ['lab_e_inner_mid', 'lab_e_inner_n'],
      ['lab_e_outer_s', 'lab_e_outer_mid'],
      ['lab_e_outer_mid', 'lab_e_outer_n'],
    ],
  },
  prof_office: {
    nodes: [
      { id: 'off_door', x: 0.0, z: 2.72, lookYaw: 0, doorId: 'door_office_to_lab' },
      { id: 'off_front', x: 0.0, z: 1.35, lookYaw: Math.PI },
      { id: 'off_left_mid', x: -2.1, z: 0.85, lookYaw: -Math.PI / 2 },
      { id: 'off_bookshelf', x: -2.85, z: -0.65, lookYaw: -Math.PI / 2 },
      { id: 'off_left_back', x: -2.0, z: -1.88, lookYaw: Math.PI / 2 },
      { id: 'off_desk_seat', x: 0.0, z: -1.88, lookYaw: 0, seated: true },
      { id: 'off_sofa', x: 1.45, z: 1.05, lookYaw: Math.PI / 2 },
      { id: 'off_east_aisle', x: 1.65, z: -1.25, lookYaw: Math.PI / 2 },
      { id: 'off_east_back', x: 1.75, z: -2.55, lookYaw: Math.PI / 2 },
      { id: 'off_xiaoping_desk', x: 2.85, z: -2.55, lookYaw: 0, seated: true },
    ],
    edges: [
      ['off_door', 'off_front'],
      ['off_front', 'off_left_mid'],
      ['off_front', 'off_sofa'],
      ['off_front', 'off_east_aisle'],
      ['off_sofa', 'off_east_aisle'],
      ['off_east_aisle', 'off_east_back'],
      ['off_east_back', 'off_xiaoping_desk'],
      ['off_left_mid', 'off_bookshelf'],
      ['off_bookshelf', 'off_left_back'],
      ['off_left_back', 'off_desk_seat'],
    ],
  },
  p2_lab: {
    nodes: [
      { id: 'p2_door', x: 3.25, z: 0.0, lookYaw: Math.PI / 2, doorId: 'door_p2_to_lab' },
      { id: 'p2_center', x: 0.65, z: 0.0, lookYaw: -Math.PI / 2 },
      { id: 'p2_bsc1', x: -1.9, z: -1.45, lookYaw: -Math.PI / 2 },
      { id: 'p2_bsc2', x: -1.9, z: 1.25, lookYaw: -Math.PI / 2 },
      { id: 'p2_incub', x: -0.55, z: -1.75, lookYaw: Math.PI },
    ],
    edges: [
      ['p2_door', 'p2_center'],
      ['p2_center', 'p2_bsc1'],
      ['p2_center', 'p2_bsc2'],
      ['p2_center', 'p2_incub'],
      ['p2_bsc1', 'p2_incub'],
      ['p2_bsc1', 'p2_bsc2'],
    ],
  },
  freezer_room: {
    nodes: [
      { id: 'frz_door', x: -3.15, z: 0.0, lookYaw: -Math.PI / 2, doorId: 'door_freezer_to_lab' },
      { id: 'frz_center', x: -0.4, z: 0.0, lookYaw: Math.PI / 2 },
      { id: 'frz_ult1', x: 1.6, z: -2.0, lookYaw: Math.PI / 2 },
      { id: 'frz_ult2', x: 1.6, z: -0.35, lookYaw: Math.PI / 2 },
      { id: 'frz_m20', x: 1.6, z: 1.35, lookYaw: Math.PI / 2 },
      { id: 'frz_4c', x: -0.3, z: -1.7, lookYaw: Math.PI },
    ],
    edges: [
      ['frz_door', 'frz_center'],
      ['frz_center', 'frz_ult1'],
      ['frz_center', 'frz_ult2'],
      ['frz_center', 'frz_m20'],
      ['frz_center', 'frz_4c'],
      ['frz_ult1', 'frz_ult2'],
      ['frz_ult2', 'frz_m20'],
    ],
  },
  grad_lounge: {
    nodes: [
      { id: 'lounge_door_lab', x: -3.45, z: 2.75, lookYaw: -Math.PI / 2, doorId: 'door_lounge_to_lab' },
      { id: 'lounge_aisle_s', x: 0.0, z: 2.55, lookYaw: Math.PI },
      { id: 'lounge_aisle_3', x: 0.0, z: 0.75, lookYaw: Math.PI },
      { id: 'lounge_aisle_2', x: 0.0, z: -0.85, lookYaw: Math.PI },
      { id: 'lounge_aisle_1', x: 0.0, z: -2.45, lookYaw: Math.PI },
      { id: 'lounge_pantry', x: 0.0, z: -2.95, lookYaw: Math.PI },
      // West wall row (3 back-to-back wall-facing desks -> seated facing West wall)
      { id: 'lounge_seat_ying', x: -2.65, z: -2.45, lookYaw: -Math.PI / 2, seated: true },
      { id: 'lounge_seat_kirby', x: -2.65, z: -0.85, lookYaw: -Math.PI / 2, seated: true },
      { id: 'lounge_seat_open1', x: -2.65, z: 0.75, lookYaw: -Math.PI / 2, seated: true },
      // East wall row (3 back-to-back wall-facing desks -> seated facing East wall)
      { id: 'lounge_seat_jialing', x: 2.65, z: -2.45, lookYaw: Math.PI / 2, seated: true },
      { id: 'lounge_seat_qijun', x: 2.65, z: -0.85, lookYaw: Math.PI / 2, seated: true },
      { id: 'lounge_seat_open2', x: 2.65, z: 0.75, lookYaw: Math.PI / 2, seated: true },
    ],
    edges: [
      ['lounge_door_lab', 'lounge_aisle_s'],
      ['lounge_aisle_s', 'lounge_aisle_3'],
      ['lounge_aisle_3', 'lounge_aisle_2'],
      ['lounge_aisle_2', 'lounge_aisle_1'],
      ['lounge_aisle_1', 'lounge_pantry'],
      ['lounge_aisle_1', 'lounge_seat_ying'],
      ['lounge_aisle_1', 'lounge_seat_jialing'],
      ['lounge_aisle_2', 'lounge_seat_kirby'],
      ['lounge_aisle_2', 'lounge_seat_qijun'],
      ['lounge_aisle_3', 'lounge_seat_open1'],
      ['lounge_aisle_3', 'lounge_seat_open2'],
    ],
  },
};

/**
 * Autonomous multi-room schedules for every non-player laboratory NPC.
 * NPCs roam naturally across rooms, sit/stand, inspect benches, check cabinets, and monitor lab safety.
 */
export const AUTONOMOUS_NPC_SCHEDULES: AutonomousNpcSchedule[] = [
  {
    presetId: 'preset_professor',
    displayName: '金教授',
    walkSpeed: 1.75,
    initialRoom: 'prof_office',
    initialNodeId: 'off_desk_seat',
    wearLabCoat: false,
    wearGlovesInP2: false,
    activities: [
      { room: 'prof_office', nodeId: 'off_desk_seat', activityLabel: '辦公桌看論文', weight: 4, minDwellSec: 8, maxDwellSec: 15 },
      { room: 'prof_office', nodeId: 'off_bookshelf', activityLabel: '書櫃找參考資料', weight: 2.5, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'prof_office', nodeId: 'off_sofa', activityLabel: '整理研究筆記', weight: 1.2, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'main_lab', nodeId: 'lab_center_mid', activityLabel: '巡視學生做實驗', weight: 3, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'main_lab', nodeId: 'lab_w_inner_mid', activityLabel: '確認實驗安全規則', weight: 2.2, minDwellSec: 5, maxDwellSec: 8 },
      { room: 'main_lab', nodeId: 'lab_e_inner_mid', activityLabel: '指導實驗操作', weight: 2.2, minDwellSec: 5, maxDwellSec: 8 },
      { room: 'p2_lab', nodeId: 'p2_center', activityLabel: '巡查 P2 安全規範', weight: 2.8, minDwellSec: 6, maxDwellSec: 11 },
      { room: 'freezer_room', nodeId: 'frz_center', activityLabel: '確認菌種保存狀況', weight: 1.0, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
  {
    presetId: 'preset_senior',
    displayName: '小英學姊',
    walkSpeed: 2.05,
    initialRoom: 'p2_lab',
    initialNodeId: 'p2_bsc1',
    wearLabCoat: false,
    wearGlovesInP2: true,
    loungeSeatNodeId: 'lounge_seat_ying',
    activities: [
      { room: 'p2_lab', nodeId: 'p2_bsc1', activityLabel: '無菌操作台接種', weight: 3.6, minDwellSec: 7, maxDwellSec: 12 },
      { room: 'p2_lab', nodeId: 'p2_incub', activityLabel: '檢查 CO₂ 培養箱', weight: 2.4, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'main_lab', nodeId: 'lab_w_inner_mid', activityLabel: '實驗桌配製樣本', weight: 2.4, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'main_lab', nodeId: 'lab_w_outer_n', activityLabel: '藥品櫃拿取試劑', weight: 1.8, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'main_lab', nodeId: 'lab_w_inner_s', activityLabel: '實驗桌洗手清潔', weight: 1.4, minDwellSec: 3, maxDwellSec: 6 },
      { room: 'freezer_room', nodeId: 'frz_ult1', activityLabel: '取 -80°C 菌種管', weight: 1.8, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_ying', activityLabel: '固定座位寫博班報告', weight: 2.8, minDwellSec: 7, maxDwellSec: 13 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_ying', activityLabel: '等培養結果休息小睡 💤', weight: 1.8, minDwellSec: 6, maxDwellSec: 11 },
      { room: 'grad_lounge', nodeId: 'lounge_pantry', activityLabel: '茶水區微波便當吃飯', weight: 1.2, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'prof_office', nodeId: 'off_front', activityLabel: '向金教授回報進度', weight: 1.1, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
  {
    presetId: 'preset_senior_qijun',
    displayName: '騎雞學長',
    walkSpeed: 1.95,
    initialRoom: 'main_lab',
    initialNodeId: 'lab_e_outer_s',
    wearLabCoat: true,
    wearGlovesInP2: true,
    loungeSeatNodeId: 'lounge_seat_qijun',
    activities: [
      { room: 'main_lab', nodeId: 'lab_e_outer_s', activityLabel: '盯著高速離心機配平', weight: 3.6, minDwellSec: 7, maxDwellSec: 12 },
      { room: 'main_lab', nodeId: 'lab_e_outer_mid', activityLabel: '檢查高壓滅菌鍋壓力', weight: 2.8, minDwellSec: 6, maxDwellSec: 10 },
      { room: 'main_lab', nodeId: 'lab_e_inner_n', activityLabel: '焦慮核對實驗紀錄', weight: 2.0, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'freezer_room', nodeId: 'frz_ult2', activityLabel: '確認菌種有沒有死掉', weight: 1.6, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'p2_lab', nodeId: 'p2_bsc2', activityLabel: '趕做 P2 補測樣本', weight: 1.5, minDwellSec: 5, maxDwellSec: 8 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_qijun', activityLabel: '固定座位趕報 Paper 報告', weight: 2.8, minDwellSec: 7, maxDwellSec: 12 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_qijun', activityLabel: '等滅菌鍋結果趴桌午睡 💤', weight: 2.0, minDwellSec: 6, maxDwellSec: 11 },
      { room: 'grad_lounge', nodeId: 'lounge_pantry', activityLabel: '茶水區吃飯補充能量', weight: 1.3, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'prof_office', nodeId: 'off_front', activityLabel: '忐忑向金教授報進度', weight: 1.3, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
  {
    presetId: 'preset_teacher_wang',
    displayName: '王老師',
    walkSpeed: 1.9,
    initialRoom: 'corridor',
    initialNodeId: 'cor_west',
    wearLabCoat: false,
    wearGlovesInP2: false,
    activities: [
      { room: 'corridor', nodeId: 'cor_west', activityLabel: '正在發怒 · 你考過環安衛沒??', weight: 3.2, minDwellSec: 2, maxDwellSec: 4.5 },
      { room: 'corridor', nodeId: 'cor_mid', activityLabel: '正在發怒 · 走廊巡邏盯學生', weight: 3.2, minDwellSec: 2, maxDwellSec: 4.0 },
      { room: 'corridor', nodeId: 'cor_east', activityLabel: '正在發怒 · 檢查環安衛公告', weight: 3.0, minDwellSec: 2, maxDwellSec: 4.5 },
      { room: 'corridor', nodeId: 'cor_door', activityLabel: '正在發怒 · 門口抽查環安衛', weight: 2.8, minDwellSec: 2.5, maxDwellSec: 4.5 },
    ],
  },
  {
    presetId: 'preset_assistant',
    displayName: '卡比',
    walkSpeed: 1.65,
    initialRoom: 'main_lab',
    initialNodeId: 'lab_w_outer_s',
    wearLabCoat: false,
    wearGlovesInP2: true,
    loungeSeatNodeId: 'lounge_seat_kirby',
    activities: [
      { room: 'main_lab', nodeId: 'lab_w_outer_s', activityLabel: '整理洗滌與廢棄物區', weight: 3.4, minDwellSec: 7, maxDwellSec: 11 },
      { room: 'main_lab', nodeId: 'lab_e_outer_n', activityLabel: '盤點靠牆藥品櫃', weight: 2.4, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'main_lab', nodeId: 'lab_w_outer_n', activityLabel: '整理耗材器材櫃', weight: 2.0, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'freezer_room', nodeId: 'frz_ult1', activityLabel: '檢查 -80°C 溫度', weight: 2.2, minDwellSec: 5, maxDwellSec: 8 },
      { room: 'freezer_room', nodeId: 'frz_4c', activityLabel: '補貨 4°C 培養基', weight: 1.8, minDwellSec: 5, maxDwellSec: 8 },
      { room: 'p2_lab', nodeId: 'p2_bsc2', activityLabel: '維護 P2 儀器設備', weight: 1.4, minDwellSec: 5, maxDwellSec: 8 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_kirby', activityLabel: '固定座位核對耗材清單', weight: 2.6, minDwellSec: 6, maxDwellSec: 12 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_kirby', activityLabel: '在座位吃便當午休補眠 💤', weight: 2.0, minDwellSec: 6, maxDwellSec: 11 },
      { room: 'corridor', nodeId: 'cor_east', activityLabel: '張貼實驗室公告', weight: 1.0, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
  {
    presetId: 'preset_senior_xiaoping',
    displayName: '小瓶學長',
    walkSpeed: 1.95,
    initialRoom: 'prof_office',
    initialNodeId: 'off_xiaoping_desk',
    wearLabCoat: true,
    wearGlovesInP2: true,
    strictLabPpe: true,
    activities: [
      { room: 'prof_office', nodeId: 'off_xiaoping_desk', activityLabel: '側桌用筆電寫 AI 作業', weight: 4.2, minDwellSec: 8, maxDwellSec: 15 },
      { room: 'main_lab', nodeId: 'lab_w_inner_mid', activityLabel: '認真學做微生物實驗', weight: 3.0, minDwellSec: 6, maxDwellSec: 10 },
      { room: 'main_lab', nodeId: 'lab_center_mid', activityLabel: '邊笑邊巡看大家進度', weight: 2.0, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'main_lab', nodeId: 'lab_e_inner_s', activityLabel: '實驗桌洗手準備下一輪', weight: 1.6, minDwellSec: 3, maxDwellSec: 6 },
      { room: 'freezer_room', nodeId: 'frz_4c', activityLabel: '準備下週實驗培養基', weight: 1.8, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'p2_lab', nodeId: 'p2_center', activityLabel: '觀摩 P2 實驗步驟', weight: 1.4, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'grad_lounge', nodeId: 'lounge_pantry', activityLabel: '來茶水區泡咖啡找大家聊天', weight: 1.0, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
  {
    presetId: 'preset_senior_jialing',
    displayName: '佳玲學姊',
    walkSpeed: 1.95,
    initialRoom: 'main_lab',
    initialNodeId: 'lab_e_inner_mid',
    wearLabCoat: true,
    wearGlovesInP2: true,
    loungeSeatNodeId: 'lounge_seat_jialing',
    activities: [
      { room: 'main_lab', nodeId: 'lab_e_inner_mid', activityLabel: '精準微量分注（零失誤）', weight: 3.2, minDwellSec: 6, maxDwellSec: 10 },
      { room: 'p2_lab', nodeId: 'p2_bsc2', activityLabel: 'BSC 完美劃線分離', weight: 2.8, minDwellSec: 6, maxDwellSec: 10 },
      { room: 'p2_lab', nodeId: 'p2_incub', activityLabel: '核對培養箱菌落（全數成功）', weight: 2.0, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'main_lab', nodeId: 'lab_e_outer_n', activityLabel: '依序核對試劑效期', weight: 2.0, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'main_lab', nodeId: 'lab_e_inner_s', activityLabel: '照 SOP 精確洗手 20 秒', weight: 1.8, minDwellSec: 4, maxDwellSec: 6 },
      { room: 'freezer_room', nodeId: 'frz_ult1', activityLabel: '依編號整理 -80°C 菌種盒', weight: 1.8, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_jialing', activityLabel: '固定座位整理實驗報告', weight: 2.8, minDwellSec: 7, maxDwellSec: 12 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_jialing', activityLabel: '靜靜吃飯並準時小休 15 分鐘', weight: 1.6, minDwellSec: 6, maxDwellSec: 10 },
      { room: 'prof_office', nodeId: 'off_front', activityLabel: '簡短呈交完美數據', weight: 1.2, minDwellSec: 3, maxDwellSec: 6 },
    ],
  },
  {
    presetId: 'preset_undergrad_xiaoyu',
    displayName: '小魚',
    walkSpeed: 1.9,
    initialRoom: 'main_lab',
    initialNodeId: 'lab_w_inner_mid',
    wearLabCoat: true,
    wearGlovesInP2: true,
    loungeSeatNodeId: 'lounge_seat_open1',
    activities: [
      { room: 'main_lab', nodeId: 'lab_w_inner_mid', activityLabel: '認真核對 SOP（好像拿反了）', weight: 3.0, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'main_lab', nodeId: 'lab_w_inner_s', activityLabel: '乖乖到洗手台洗手', weight: 2.2, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'main_lab', nodeId: 'lab_w_outer_n', activityLabel: '找試劑瓶（忘記放哪格）', weight: 2.2, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'main_lab', nodeId: 'lab_e_inner_s', activityLabel: '想起來剛忘記寫標籤日期', weight: 1.8, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'freezer_room', nodeId: 'frz_4c', activityLabel: '找 4°C 培養基（開錯層）', weight: 1.8, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_open1', activityLabel: '公用座位寫專題實驗預報', weight: 2.6, minDwellSec: 6, maxDwellSec: 11 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_open1', activityLabel: '在休息室吃點心趴桌小睡 💤', weight: 1.8, minDwellSec: 5, maxDwellSec: 10 },
      { room: 'corridor', nodeId: 'cor_east', activityLabel: '在走廊禮貌問好', weight: 1.4, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'prof_office', nodeId: 'off_front', activityLabel: '有禮貌向金教授請教', weight: 1.2, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
  {
    presetId: 'preset_undergrad_shiqi',
    displayName: '詩琦',
    walkSpeed: 2.05,
    initialRoom: 'main_lab',
    initialNodeId: 'lab_e_inner_n',
    wearLabCoat: true,
    wearGlovesInP2: true,
    loungeSeatNodeId: 'lounge_seat_open2',
    activities: [
      { room: 'main_lab', nodeId: 'lab_e_inner_n', activityLabel: '實驗桌整理試管架', weight: 3.0, minDwellSec: 5, maxDwellSec: 9 },
      { room: 'main_lab', nodeId: 'lab_center_mid', activityLabel: '調整棒球帽看實驗紀錄', weight: 2.2, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'main_lab', nodeId: 'lab_e_inner_s', activityLabel: '實驗桌末端洗手', weight: 2.0, minDwellSec: 3, maxDwellSec: 6 },
      { room: 'main_lab', nodeId: 'lab_e_outer_n', activityLabel: '器材櫃拿取離心管', weight: 1.9, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'freezer_room', nodeId: 'frz_m20', activityLabel: '取 -20°C 樣本試管', weight: 1.8, minDwellSec: 4, maxDwellSec: 8 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_open2', activityLabel: '公用座位寫作業與報告', weight: 2.6, minDwellSec: 6, maxDwellSec: 11 },
      { room: 'grad_lounge', nodeId: 'lounge_seat_open2', activityLabel: '等實驗結果吃飯午休 💤', weight: 1.8, minDwellSec: 5, maxDwellSec: 10 },
      { room: 'corridor', nodeId: 'cor_west', activityLabel: '走廊置物櫃放背包', weight: 1.5, minDwellSec: 4, maxDwellSec: 7 },
      { room: 'prof_office', nodeId: 'off_front', activityLabel: '向金教授討論專題', weight: 1.2, minDwellSec: 4, maxDwellSec: 7 },
    ],
  },
];

export const ROOM_SCENES: Record<ZoneId, RoomSceneConfig> = {
  corridor: {
    id: 'corridor',
    name: '實驗室外走廊',
    subtitle: '教學研究大樓 3F 走廊 · 走進前方大門即可進入主實驗室',
    accentColor: '#38bdf8',
    floorColor: '#ece4d5',
    floorLineColor: '#d7ccb8',
    floorPattern: 'brick',
    backdropColor: '#cde6f7',
    width: 10.4,
    depth: 5.0,
    wallHeight: 3.2,
    doors: [
      {
        id: 'door_corridor_to_lab',
        label: '主實驗室',
        sublabel: 'MICROBIOLOGY LAB',
        side: 'north',
        x: 0,
        z: -2.5,
        width: 2.2,
        height: 2.4,
        accentColor: '#0284c7',
        triggerX: 0,
        triggerZ: -2.0,
        triggerRadius: 0.82,
        targetRoom: 'main_lab',
        targetSpawn: { x: 0, z: 3.45, yaw: Math.PI },
      },
    ],
    npcs: [],
  },

  main_lab: {
    id: 'main_lab',
    name: '主實驗室 Main Lab',
    subtitle: '北：金教授辦公室 ｜ 西：洗滌廢棄物區＆P2 ｜ 東：儀器區＆冰箱室＆研究生休息室',
    accentColor: '#34d399',
    floorColor: '#eef4f8',
    floorLineColor: '#d3dee8',
    floorPattern: 'grid',
    backdropColor: '#c8e1f4',
    width: 15.6,
    depth: 10.8,
    wallHeight: 3.3,
    doors: [
      {
        id: 'door_lab_to_corridor',
        label: '室外走廊',
        sublabel: 'CORRIDOR',
        side: 'south',
        x: 0,
        z: 5.4,
        width: 2.2,
        height: 2.35,
        accentColor: '#0284c7',
        triggerX: 0,
        triggerZ: 4.88,
        triggerRadius: 0.82,
        targetRoom: 'corridor',
        targetSpawn: { x: 0, z: -0.55, yaw: 0 },
      },
      {
        id: 'door_lab_to_office',
        label: '金教授辦公室',
        sublabel: 'PROF. JIN OFFICE',
        side: 'north',
        x: 0,
        z: -5.4,
        width: 1.9,
        height: 2.35,
        accentColor: '#d97706',
        triggerX: 0,
        triggerZ: -4.88,
        triggerRadius: 0.82,
        targetRoom: 'prof_office',
        targetSpawn: { x: 0, z: 1.5, yaw: Math.PI },
      },
      {
        id: 'door_lab_to_p2',
        label: 'P2 實驗室',
        sublabel: 'BSL-2 LAB',
        side: 'west',
        x: -7.8,
        z: -0.25,
        width: 1.9,
        height: 2.35,
        accentColor: '#dc2626',
        isBiohazard: true,
        triggerX: -7.25,
        triggerZ: -0.25,
        triggerRadius: 0.82,
        targetRoom: 'p2_lab',
        targetSpawn: { x: 2.05, z: 0.0, yaw: -Math.PI / 2 },
      },
      {
        id: 'door_lab_to_freezer',
        label: '低溫冰箱室',
        sublabel: 'FREEZER ROOM',
        side: 'east',
        x: 7.8,
        z: -0.25,
        width: 1.9,
        height: 2.35,
        accentColor: '#2563eb',
        triggerX: 7.25,
        triggerZ: -0.25,
        triggerRadius: 0.82,
        targetRoom: 'freezer_room',
        targetSpawn: { x: -1.95, z: 0.0, yaw: Math.PI / 2 },
      },
      {
        id: 'door_lab_to_lounge',
        label: '研究生休息室',
        sublabel: 'GRAD LOUNGE',
        side: 'east',
        x: 7.8,
        z: -3.25,
        width: 1.85,
        height: 2.35,
        accentColor: '#0d9488',
        triggerX: 7.25,
        triggerZ: -3.25,
        triggerRadius: 0.82,
        targetRoom: 'grad_lounge',
        targetSpawn: { x: -2.25, z: 2.75, yaw: Math.PI / 2 },
      },
    ],
    npcs: [
      {
        presetId: 'preset_senior_jialing',
        x: 1.15,
        z: 1.2,
        rotY: -0.65,
        wearLabCoat: true,
        wearGloves: false,
      },
    ],
  },

  prof_office: {
    id: 'prof_office',
    name: '金教授辦公室',
    subtitle: '金教授研究室 · 獨立空間（從下方原門返回主實驗室）',
    accentColor: '#f59e0b',
    floorColor: '#dfc8a4',
    floorLineColor: '#c7ab82',
    floorPattern: 'wood',
    backdropColor: '#e8dcc8',
    width: 8.6,
    depth: 6.6,
    wallHeight: 3.2,
    doors: [
      {
        id: 'door_office_to_lab',
        label: '主實驗室',
        sublabel: 'MAIN LAB',
        side: 'south',
        x: 0,
        z: 3.3,
        width: 1.9,
        height: 2.35,
        accentColor: '#34d399',
        triggerX: 0,
        triggerZ: 2.82,
        triggerRadius: 0.8,
        targetRoom: 'main_lab',
        targetSpawn: { x: 0, z: -3.55, yaw: 0 },
      },
    ],
    npcs: [
      {
        // Prof. Lin seated comfortably behind her desk facing South (+Z) straight at the doorway!
        presetId: 'preset_professor',
        x: 0.0,
        y: -0.06,
        z: -1.88,
        rotY: 0.0,
        wearLabCoat: false,
        wearGloves: false,
      },
    ],
  },

  p2_lab: {
    id: 'p2_lab',
    name: 'P2 生物安全實驗室',
    subtitle: 'BSL-2 無菌操作台（BSC）與 CO₂ 培養箱 ｜ 右門返回主實驗室',
    accentColor: '#f87171',
    floorColor: '#d8f0ec',
    floorLineColor: '#b3dbd4',
    floorPattern: 'grid',
    backdropColor: '#c4e4e0',
    width: 7.8,
    depth: 7.2,
    wallHeight: 3.2,
    doors: [
      {
        id: 'door_p2_to_lab',
        label: '主實驗室',
        sublabel: 'MAIN LAB',
        side: 'east',
        x: 3.9,
        z: 0.0,
        width: 1.9,
        height: 2.35,
        accentColor: '#34d399',
        isBiohazard: false,
        triggerX: 3.35,
        triggerZ: 0.0,
        triggerRadius: 0.82,
        targetRoom: 'main_lab',
        targetSpawn: { x: -6.1, z: -0.25, yaw: Math.PI / 2 },
      },
    ],
    npcs: [
      {
        presetId: 'preset_senior',
        x: -1.35,
        z: -0.95,
        rotY: 1.15,
        wearLabCoat: true,
        wearGloves: true,
      },
    ],
  },

  freezer_room: {
    id: 'freezer_room',
    name: '低溫冰箱室',
    subtitle: '-80°C 超低溫冷凍櫃 / -20°C / 4°C 冰箱 ｜ 左門返回主實驗室',
    accentColor: '#60a5fa',
    floorColor: '#ddebf7',
    floorLineColor: '#bdd6ea',
    floorPattern: 'grid',
    backdropColor: '#c5dcf0',
    width: 7.6,
    depth: 7.2,
    wallHeight: 3.2,
    doors: [
      {
        id: 'door_freezer_to_lab',
        label: '主實驗室',
        sublabel: 'MAIN LAB',
        side: 'west',
        x: -3.8,
        z: 0.0,
        width: 1.9,
        height: 2.35,
        accentColor: '#34d399',
        triggerX: -3.25,
        triggerZ: 0.0,
        triggerRadius: 0.82,
        targetRoom: 'main_lab',
        targetSpawn: { x: 6.1, z: -0.25, yaw: -Math.PI / 2 },
      },
    ],
    npcs: [
      {
        presetId: 'preset_assistant',
        x: 1.1,
        z: -0.6,
        rotY: -1.1,
        wearLabCoat: false,
        wearGloves: false,
      },
    ],
  },

  grad_lounge: {
    id: 'grad_lounge',
    name: '研究生休息室',
    subtitle: '兩排六張面牆背靠背書桌＆茶水休息區 ｜ 西門返回主實驗室',
    accentColor: '#14b8a6',
    floorColor: '#e8dccb',
    floorLineColor: '#d4c3aa',
    floorPattern: 'wood',
    backdropColor: '#e0d6c6',
    width: 8.4,
    depth: 8.2,
    wallHeight: 3.2,
    doors: [
      {
        id: 'door_lounge_to_lab',
        label: '主實驗室',
        sublabel: 'MAIN LAB',
        side: 'west',
        x: -4.2,
        z: 2.75,
        width: 1.85,
        height: 2.35,
        accentColor: '#34d399',
        triggerX: -3.66,
        triggerZ: 2.75,
        triggerRadius: 0.82,
        targetRoom: 'main_lab',
        targetSpawn: { x: 6.1, z: -3.25, yaw: -Math.PI / 2 },
      },
    ],
    npcs: [],
  },
};
