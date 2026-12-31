export type Team = 'CT' | 'T';

export type WeaponId =
  | 'knife'
  | 'usp'
  | 'glock'
  | 'p250'
  | 'deagle'
  | 'mp7'
  | 'p90'
  | 'famas'
  | 'ak47'
  | 'm4a4'
  | 'ssg08'
  | 'awp';

export type WeaponCategory = 'melee' | 'pistol' | 'smg' | 'rifle' | 'sniper';

export type GrenadeType = 'he' | 'flash' | 'smoke';

export type EquipmentId = 'kevlar' | 'helmet' | 'defusekit';

export type BuyItemId = WeaponId | GrenadeType | EquipmentId;

export type HitZone = 'head' | 'chest' | 'stomach' | 'limb';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export type GameMode = 'competitive' | 'deathmatch';

export type RoundPhase = 'warmup' | 'buy' | 'live' | 'planted' | 'round_end' | 'match_end';

export type GameScreen = 'title' | 'playing' | 'paused' | 'gameover';

export type Rarity =
  | 'consumer'
  | 'milspec'
  | 'restricted'
  | 'classified'
  | 'covert'
  | 'special';

export type WearTier = 'FN' | 'MW' | 'FT' | 'WW' | 'BS';

export type SkinPattern =
  | 'fade'
  | 'asiimov'
  | 'dragon'
  | 'crimson'
  | 'cobalt'
  | 'hyper'
  | 'gold'
  | 'doppler'
  | 'camo'
  | 'amber'
  | 'marble'
  | 'graphite';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  slot: 1 | 2 | 3;
  price: number;
  teamLock?: Team;
  damage: number;
  armorPenetration: number; // 0..1
  rangeModifier: number; // damage retained per 500 units (~12.7m)
  rpm: number; // rounds per minute
  automatic: boolean;
  magSize: number;
  reserveAmmo: number;
  reloadTime: number; // seconds
  moveSpeed: number; // units per second (m/s)
  killReward: number;
  baseSpread: number; // radians
  moveInaccuracy: number;
  crouchFactor: number;
  recoilScale: number;
  sprayPattern: Array<[number, number]>; // [pitchDeg, yawDeg] per shot
  hasScope?: boolean;
  scopeFov?: [number, number];
  description: string;
  stats: {
    damage: number; // 0..100 UI bar
    accuracy: number;
    fireRate: number;
    mobility: number;
  };
}

export interface SkinDef {
  id: string;
  weaponId: WeaponId;
  name: string;
  rarity: Rarity;
  pattern: SkinPattern;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  minFloat: number;
  maxFloat: number;
  basePrice: number;
}

export interface OperatorSkinDef {
  id: string;
  name: string;
  subtitle: string;
  rarity: Rarity;
  uniformColor: string;
  vestColor: string;
  pouchColor: string;
  helmetColor: string;
  visorColor: string;
  pantsColor: string;
  accentColor: string;
  gloveColor: string;
  basePrice: number;
}

export interface CaseDef {
  id: string;
  name: string;
  subtitle: string;
  price: number;
  keyPrice: number;
  accentColor: string;
  secondaryColor: string;
  spriteUrl?: string;
  isOperatorCase?: boolean;
  skinIds: string[];
  specialSkinIds: string[];
}

export interface InventoryItem {
  uid: string;
  kind?: 'weapon' | 'operator';
  skinId: string;
  weaponId: WeaponId;
  operatorSkinId?: string;
  floatValue: number;
  wear: WearTier;
  statTrak: boolean;
  statTrakKills: number;
  obtainedAt: number;
}

export interface CrosshairSettings {
  color: string;
  size: number;
  gap: number;
  thickness: number;
  dot: boolean;
  dynamic: boolean;
}

export interface GameSettings {
  nickname: string;
  sensitivity: number;
  volume: number;
  muted: boolean;
  touchControls: 'auto' | 'on' | 'off';
  crosshair: CrosshairSettings;
  graphicsQuality: 'low' | 'medium' | 'high';
}

export interface PlayerProfile {
  credits: number;
  cases: Record<string, number>; // caseId -> count
  inventory: InventoryItem[];
  equippedSkins: Partial<Record<WeaponId, string>>; // weaponId -> item uid
  equippedOperatorSkin?: string; // inventory item uid for operator skin
  totalKills: number;
  totalHeadshots: number;
  totalWins: number;
  casesOpened: number;
}

export interface MapBox {
  id: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: 'wall' | 'crate' | 'arch' | 'pillar' | 'platform' | 'door' | 'trim' | 'barrier';
  walkableTop?: boolean;
  colorTint?: string;
}

export interface BombSite {
  id: 'A' | 'B';
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface Waypoint {
  id: string;
  x: number;
  y: number;
  z: number;
  zone: 'ct' | 't' | 'mid' | 'a' | 'b' | 'a_long' | 'b_tunnel' | 'conn';
  neighbors: string[];
}

export interface ActorState {
  id: string;
  name: string;
  team: Team;
  isBot: boolean;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  hasHelmet: boolean;
  hasDefuseKit: boolean;
  hasBomb: boolean;
  money: number;
  activeWeapon: WeaponId;
  activeSkinId?: string;
  operatorSkinId?: string;
  primaryWeapon: WeaponId | null;
  secondaryWeapon: WeaponId;
  grenades: Record<GrenadeType, number>;
  ammo: number;
  reserveAmmo: number;
  reloading: boolean;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  mvps: number;
  ping: number;
  flashedTimer: number;
  lastShotAt: number;
  hurtFlash: number;
}

export interface BombState {
  status: 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded';
  carrierId: string | null;
  x: number;
  y: number;
  z: number;
  plantTimeLeft: number; // 40s countdown
  defusingBy: string | null;
  defuseProgress: number; // 0..1
  plantingBy: string | null;
  plantProgress: number; // 0..1
  site: 'A' | 'B' | null;
}

export interface GrenadeEntity {
  id: string;
  type: GrenadeType;
  ownerId: string;
  ownerTeam: Team;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  fuse: number; // seconds left
  detonated: boolean;
  smokeLeft: number;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerTeam: Team;
  victimName: string;
  victimTeam: Team;
  weaponId: WeaponId | 'he' | 'c4';
  headshot: boolean;
  wallbang?: boolean;
  timestamp: number;
}

export interface ShotEvent {
  shooterId: string;
  weaponId: WeaponId;
  ox: number;
  oy: number;
  oz: number;
  tx: number;
  ty: number;
  tz: number;
  hitPlayerId?: string;
  hitZone?: HitZone;
  damage?: number;
  kill?: boolean;
  headshot?: boolean;
  isSurface: boolean;
  timestamp: number;
}

export interface RoomSummary {
  id: string;
  name: string;
  mode: GameMode;
  difficulty: BotDifficulty;
  round: number;
  scoreCT: number;
  scoreT: number;
  realPlayers: number;
  maxPlayers: number;
  botsCount: number;
  phase: RoundPhase;
  code?: string;
  source?: 'ws' | 'p2p' | 'local';
  hostId?: string;
}

export interface MatchSnapshot {
  roomId: string;
  roomName: string;
  mode: GameMode;
  round: number;
  maxRounds: number;
  roundsToWin: number;
  phase: RoundPhase;
  phaseTimer: number;
  scoreCT: number;
  scoreT: number;
  winTeam?: Team;
  winReason?: string;
  actors: ActorState[];
  bomb: BombState;
  grenades: GrenadeEntity[];
  serverTime: number;
}

// WebSocket protocol messages
export type ClientMessage =
  | { type: 'list_rooms' }
  | {
      type: 'create_room';
      name: string;
      mode: GameMode;
      difficulty: BotDifficulty;
      roundsToWin: number;
    }
  | {
      type: 'join_room';
      roomId: string;
      nickname: string;
      preferredTeam: Team | 'auto';
      equippedSkins?: Partial<Record<WeaponId, string>>;
    }
  | { type: 'leave_room' }
  | {
      type: 'player_state';
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      vz: number;
      yaw: number;
      pitch: number;
      crouching: boolean;
      activeWeapon: WeaponId;
      activeSkinId?: string;
      ammo: number;
      reserveAmmo: number;
      reloading: boolean;
    }
  | {
      type: 'player_shoot';
      weaponId: WeaponId;
      ox: number;
      oy: number;
      oz: number;
      dx: number;
      dy: number;
      dz: number;
      spreadSeed: number;
    }
  | {
      type: 'player_buy';
      itemId: BuyItemId;
    }
  | {
      type: 'player_throw_grenade';
      grenadeType: GrenadeType;
      ox: number;
      oy: number;
      oz: number;
      vx: number;
      vy: number;
      vz: number;
    }
  | { type: 'player_plant_state'; active: boolean }
  | { type: 'player_defuse_state'; active: boolean }
  | { type: 'switch_team'; team: Team }
  | { type: 'chat'; text: string };

export type ServerMessage =
  | { type: 'rooms_list'; rooms: RoomSummary[] }
  | {
      type: 'joined_room';
      playerId: string;
      team: Team;
      replacedBotName: string | null;
      snapshot: MatchSnapshot;
    }
  | { type: 'snapshot'; snapshot: MatchSnapshot }
  | { type: 'shot'; event: ShotEvent }
  | { type: 'kill'; entry: KillFeedEntry }
  | { type: 'announcement'; text: string; tone?: 'neutral' | 'ct' | 't' | 'gold' }
  | { type: 'grenade_explode'; grenadeId: string; grenadeType: GrenadeType; x: number; y: number; z: number }
  | { type: 'buy_result'; ok: boolean; itemId: BuyItemId; reason?: string; money: number }
  | { type: 'chat'; sender: string; team: Team; text: string }
  | { type: 'error'; message: string };
