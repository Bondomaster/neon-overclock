import type { PlaceableNodeKind, UpgradeId } from '../types/game';

export const VIRTUAL_WIDTH = 1920;
export const VIRTUAL_HEIGHT = 1080;

export const RUN_DURATION_SECONDS = 180;

export const GRID_COLS = 13;
export const GRID_ROWS = 7;
export const CELL_SIZE = 94;
export const CORE_COL = 6;
export const CORE_ROW = 3;

export const GRID_WIDTH = GRID_COLS * CELL_SIZE;
export const GRID_HEIGHT = GRID_ROWS * CELL_SIZE;
export const GRID_ORIGIN_X = Math.round((VIRTUAL_WIDTH - GRID_WIDTH) / 2);
export const GRID_ORIGIN_Y = 186;

export const HUD_TOP_HEIGHT = 82;
export const DOCK_TOP_Y = 934;
export const DOCK_HEIGHT = VIRTUAL_HEIGHT - DOCK_TOP_Y;

export const PALETTE = {
  bgDeep: '#040711',
  bgGrid: '#071122',
  gridLine: 'rgba(0, 210, 255, 0.11)',
  gridBorder: 'rgba(0, 240, 255, 0.28)',
  cyan: '#00f0ff',
  cyanSoft: 'rgba(0, 240, 255, 0.28)',
  emerald: '#00ff9d',
  lime: '#a3ff12',
  amber: '#ffb800',
  magenta: '#e879f9',
  crimson: '#ff3366',
  orange: '#ff7a29',
  violet: '#a855f7',
  white: '#ffffff',
  textMain: '#e6f4ff',
  textMuted: '#7f9bb8',
  unpowered: '#4b5f7a'
} as const;

export interface NodeBlueprint {
  kind: PlaceableNodeKind;
  name: string;
  hotkey: string;
  cost: number;
  color: string;
  basePorts: number;
  baseWireReach: number;
  range: number;
  tagline: string;
  description: string;
}

export const NODE_BLUEPRINTS: Record<PlaceableNodeKind, NodeBlueprint> = {
  turret: {
    kind: 'turret',
    name: 'TURRET',
    hotkey: '1',
    cost: 45,
    color: PALETTE.cyan,
    basePorts: 1,
    baseWireReach: 235,
    range: 315,
    tagline: 'Plasma Pulse',
    description: 'Fires high-velocity plasma bolts. Supports Crits, Overcharge & Chain Lightning.'
  },
  amplifier: {
    kind: 'amplifier',
    name: 'AMPLIFIER',
    hotkey: '2',
    cost: 60,
    color: PALETTE.amber,
    basePorts: 1,
    baseWireReach: 235,
    range: 145,
    tagline: '+35% Aura Buff',
    description: 'Boosts neighboring nodes & supercharges bullets passing through it.'
  },
  miner: {
    kind: 'miner',
    name: 'MINER',
    hotkey: '3',
    cost: 50,
    color: PALETTE.emerald,
    basePorts: 1,
    baseWireReach: 235,
    range: 110,
    tagline: '+Watts & Bits',
    description: 'Generates in-run Energy continuously and mines collectible Data Bits.'
  },
  splitter: {
    kind: 'splitter',
    name: 'SPLITTER',
    hotkey: '4',
    cost: 40,
    color: PALETTE.magenta,
    basePorts: 4,
    baseWireReach: 330,
    range: 225,
    tagline: '4-Port Relay',
    description: 'Long-range 4-port power hub. Emits EMP slow arcs & refracts linked bolts.'
  }
};

export const NODE_ORDER: PlaceableNodeKind[] = ['turret', 'amplifier', 'miner', 'splitter'];

export const CORE_BASE_STATS = {
  maxHp: 100,
  basePorts: 3,
  baseWireReach: 265,
  range: 370,
  damage: 15,
  fireInterval: 1.25,
  startingEnergy: 135,
  passiveEnergyPerSec: 7.5
};

export const BASE_MAGNET_RADIUS = 120;
export const BASE_MAGNET_PULL_SPEED = 560;

export const OVERCLOCK_BASE_COSTS: Record<1 | 2, number> = {
  1: 65,
  2: 115
};

/**
 * Includes all 12 original core upgrades PLUS 12 visual/mechanical Synergy upgrades.
 * Existing SaveDataV1 files automatically preserve all original levels and default new IDs to 0.
 */
export const ALL_UPGRADE_IDS: UpgradeId[] = [
  // Original 12 Core Upgrades
  'fireRate',
  'damage',
  'chainLightning',
  'critChance',
  'multiWire',
  'splitterBoost',
  'ampPower',
  'magnetSize',
  'passiveIncome',
  'bitMultiplier',
  'coreHp',
  'coreNova',
  // 12 Visual & Mechanical Synergy Upgrades
  'ampOvercharge',
  'critMissiles',
  'chainStorm',
  'wireLaser',
  'splitterPrism',
  'ampSupernova',
  'magnetVortex',
  'minerDrones',
  'bitDetonation',
  'coreOrbitals',
  'novaStun',
  'overclockBeam'
];
