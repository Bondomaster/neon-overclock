export type ScreenState = 'title' | 'playing' | 'summary' | 'motherboard';

export type NodeKind = 'core' | 'turret' | 'amplifier' | 'miner' | 'splitter';
export type PlaceableNodeKind = Exclude<NodeKind, 'core'>;

export type EnemyKind = 'glitch' | 'trojan' | 'worm' | 'phage' | 'daemon';

export type UpgradeId =
  | 'fireRate'
  | 'damage'
  | 'chainLightning'
  | 'critChance'
  | 'multiWire'
  | 'splitterBoost'
  | 'ampPower'
  | 'magnetSize'
  | 'passiveIncome'
  | 'bitMultiplier'
  | 'coreHp'
  | 'coreNova';

export type AchievementId =
  | 'FIRST_LINK'
  | 'OVERCLOCKED'
  | 'CHAIN_REACTION'
  | 'DATA_HOARDER'
  | 'POWER_GRID'
  | 'DAEMON_SLAYER'
  | 'THREE_MINUTE_SURVIVOR'
  | 'MOTHERBOARD_ARCHITECT';

export interface Vec2 {
  x: number;
  y: number;
}

export interface GridCoord {
  col: number;
  row: number;
}

export interface GridNode {
  id: string;
  kind: NodeKind;
  col: number;
  row: number;
  x: number;
  y: number;
  tier: 1 | 2 | 3;
  powered: boolean;
  hopDistance: number;
  cooldown: number;
  secondaryTimer: number;
  angle: number;
  recoil: number;
  pulsePhase: number;
  spawnAnim: number;
  ampStacks: number;
  splitterSynergy: number;
  totalDamage: number;
  totalGenerated: number;
}

export interface PowerWire {
  id: string;
  fromId: string;
  toId: string;
  active: boolean;
  pulseOffset: number;
  createAnim: number;
}

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  coreDamage: number;
  bitReward: number;
  energyReward: number;
  angle: number;
  wobblePhase: number;
  flashTimer: number;
  slowTimer: number;
  slowFactor: number;
  isBoss: boolean;
}

export interface Projectile {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  isCrit: boolean;
  color: string;
  radius: number;
  life: number;
  chainRemaining: number;
  pierceRemaining: number;
  sourceNodeId: string;
}

export interface LightningArc {
  points: Vec2[];
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface DataBit {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  energyValue: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
  magnetized: boolean;
  spin: number;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  branch: 'offense' | 'network' | 'economy' | 'defense';
  color: string;
  maxLevel: number;
  baseCost: number;
  costMultiplier: number;
  parentId: UpgradeId | null;
  x: number;
  y: number;
  icon: string;
  shortDesc: string;
  formatValue: (level: number) => string;
}

export interface AchievementDefinition {
  id: AchievementId;
  title: string;
  description: string;
  icon: string;
}

export interface AudioSettings {
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  screenShake: boolean;
}

export interface LifetimeStats {
  runsPlayed: number;
  runsWon: number;
  totalKills: number;
  totalBitsEarned: number;
  totalChainJumps: number;
  bossesKilled: number;
  maxPoweredNodes: number;
  bestSurvivalSeconds: number;
}

export interface SaveDataV1 {
  version: 1;
  dataBits: number;
  upgrades: Record<UpgradeId, number>;
  achievements: AchievementId[];
  settings: AudioSettings;
  stats: LifetimeStats;
  tutorialWiredOnce: boolean;
}

export interface RunSummary {
  victory: boolean;
  timeSurvived: number;
  enemiesPurged: number;
  bossesDefeated: number;
  critsLanded: number;
  bitsCollected: number;
  victoryBonusBits: number;
  totalBitsEarned: number;
  peakPoweredNodes: number;
  runNumber: number;
}

export interface ComputedMetaBonuses {
  fireRateMult: number;
  damageMult: number;
  chainJumps: number;
  chainDamageRatio: number;
  critChance: number;
  critMultiplier: number;
  bonusCorePorts: number;
  bonusNodePorts: number;
  wireReachMult: number;
  splitterMultishotChance: number;
  splitterPulseBonus: number;
  ampBonusMult: number;
  ampRangeCells: number;
  magnetRadius: number;
  magnetPullSpeed: number;
  passiveBitsPerSec: number;
  passiveEnergyBonus: number;
  startingEnergyBonus: number;
  bitValueMult: number;
  coreMaxHp: number;
  coreNovaDamage: number;
  overclockDiscount: number;
}
