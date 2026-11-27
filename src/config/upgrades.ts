import {
  BASE_MAGNET_PULL_SPEED,
  BASE_MAGNET_RADIUS,
  CORE_BASE_STATS,
  PALETTE
} from './constants';
import type { ComputedMetaBonuses, UpgradeDefinition, UpgradeId } from '../types/game';

export const MOTHERBOARD_CENTER = { x: 960, y: 500 };

export const UPGRADE_DEFINITIONS: UpgradeDefinition[] = [
  // OFFENSE BRANCH (Top-Left, Cyan)
  {
    id: 'fireRate',
    name: 'Clock Speed',
    branch: 'offense',
    color: PALETTE.cyan,
    maxLevel: 8,
    baseCost: 14,
    costMultiplier: 1.52,
    parentId: null,
    x: 690,
    y: 375,
    icon: 'Hz',
    shortDesc: 'Boosts Turret & Core firing cadence.',
    formatValue: (lvl) => `+${lvl * 14}% Fire Rate`
  },
  {
    id: 'damage',
    name: 'Overvoltage',
    branch: 'offense',
    color: PALETTE.cyan,
    maxLevel: 8,
    baseCost: 18,
    costMultiplier: 1.55,
    parentId: 'fireRate',
    x: 470,
    y: 265,
    icon: 'kV',
    shortDesc: 'Increases base weapon and arc damage.',
    formatValue: (lvl) => `+${lvl * 18}% Damage`
  },
  {
    id: 'chainLightning',
    name: 'Arc Conduit',
    branch: 'offense',
    color: PALETTE.cyan,
    maxLevel: 5,
    baseCost: 26,
    costMultiplier: 1.75,
    parentId: 'fireRate',
    x: 430,
    y: 435,
    icon: '⚡',
    shortDesc: 'Turret bolts fork Chain Lightning to nearby glitches.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Locked (0 Jumps)' : `${lvl} Jump${lvl > 1 ? 's' : ''} (${Math.round((0.48 + lvl * 0.07) * 100)}% dmg)`
  },
  {
    id: 'critChance',
    name: 'Crit Matrix',
    branch: 'offense',
    color: PALETTE.cyan,
    maxLevel: 6,
    baseCost: 24,
    costMultiplier: 1.65,
    parentId: 'damage',
    x: 240,
    y: 265,
    icon: 'CR',
    shortDesc: 'Raises Critical Hit rate & hit-stop burst multiplier.',
    formatValue: (lvl) => `${8 + lvl * 6}% Crit / ${(2.0 + lvl * 0.2).toFixed(1)}x`
  },

  // NETWORK BRANCH (Top-Right, Magenta)
  {
    id: 'multiWire',
    name: 'Bus Expansion',
    branch: 'network',
    color: PALETTE.magenta,
    maxLevel: 5,
    baseCost: 20,
    costMultiplier: 1.72,
    parentId: null,
    x: 1230,
    y: 375,
    icon: 'IO',
    shortDesc: 'Adds outgoing wire ports to Core/Nodes & extends cable reach.',
    formatValue: (lvl) => `+${lvl} Core Ports, +${Math.floor(lvl / 2)} Node Ports, +${lvl * 12}% Reach`
  },
  {
    id: 'splitterBoost',
    name: 'Splitter Synth',
    branch: 'network',
    color: PALETTE.magenta,
    maxLevel: 4,
    baseCost: 30,
    costMultiplier: 1.78,
    parentId: 'multiWire',
    x: 1480,
    y: 265,
    icon: 'SP',
    shortDesc: 'Splitters grant multishot chance to wired turrets & stronger EMP arcs.',
    formatValue: (lvl) => `+${lvl * 12}% Linked Multishot, +${lvl * 25}% EMP`
  },
  {
    id: 'ampPower',
    name: 'Amp Resonance',
    branch: 'network',
    color: PALETTE.magenta,
    maxLevel: 4,
    baseCost: 28,
    costMultiplier: 1.72,
    parentId: 'multiWire',
    x: 1500,
    y: 435,
    icon: 'dB',
    shortDesc: 'Amplifies Amplifier aura potency and widens boost radius.',
    formatValue: (lvl) => `+${lvl * 25}% Aura Power${lvl >= 2 ? ' + Wide Radius' : ''}`
  },

  // ECONOMY BRANCH (Bottom-Left, Emerald)
  {
    id: 'magnetSize',
    name: 'Flux Magnet',
    branch: 'economy',
    color: PALETTE.emerald,
    maxLevel: 6,
    baseCost: 12,
    costMultiplier: 1.5,
    parentId: null,
    x: 690,
    y: 635,
    icon: 'MG',
    shortDesc: 'Expands cursor Data Bit pickup radius and pull velocity.',
    formatValue: (lvl) => `${Math.round(BASE_MAGNET_RADIUS * (1 + lvl * 0.28))}px Radius`
  },
  {
    id: 'passiveIncome',
    name: 'Crypto Daemon',
    branch: 'economy',
    color: PALETTE.emerald,
    maxLevel: 6,
    baseCost: 18,
    costMultiplier: 1.6,
    parentId: 'magnetSize',
    x: 455,
    y: 730,
    icon: '₿',
    shortDesc: 'Adds starting Energy, passive Watts/sec, and passive Data Bit mining.',
    formatValue: (lvl) => `+${lvl * 28}⚡ Start, +${(lvl * 2.2).toFixed(1)}⚡/s, +${(lvl * 0.45).toFixed(2)} Bits/s`
  },
  {
    id: 'bitMultiplier',
    name: 'Bit Compression',
    branch: 'economy',
    color: PALETTE.emerald,
    maxLevel: 6,
    baseCost: 25,
    costMultiplier: 1.68,
    parentId: 'passiveIncome',
    x: 235,
    y: 730,
    icon: '2X',
    shortDesc: 'Multiplies Data Bit yield from destroyed enemies and Miners.',
    formatValue: (lvl) => `+${lvl * 22}% Data Bit Yield`
  },

  // DEFENSE BRANCH (Bottom-Right, Amber)
  {
    id: 'coreHp',
    name: 'Firewall Plating',
    branch: 'defense',
    color: PALETTE.amber,
    maxLevel: 6,
    baseCost: 14,
    costMultiplier: 1.52,
    parentId: null,
    x: 1230,
    y: 635,
    icon: 'FW',
    shortDesc: 'Fortifies CPU Core maximum integrity against breaches.',
    formatValue: (lvl) => `${CORE_BASE_STATS.maxHp + lvl * 45} Max Core HP`
  },
  {
    id: 'coreNova',
    name: 'Surge Firewall',
    branch: 'defense',
    color: PALETTE.amber,
    maxLevel: 4,
    baseCost: 28,
    costMultiplier: 1.75,
    parentId: 'coreHp',
    x: 1485,
    y: 730,
    icon: 'NV',
    shortDesc: 'Core damage triggers an EMP blast wave & lowers in-run Overclock cost.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `${35 + lvl * 28} Nova Dmg, -${lvl * 8}% Overclock Cost`
  }
];

export const UPGRADE_MAP: Record<UpgradeId, UpgradeDefinition> = UPGRADE_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.id] = def;
    return acc;
  },
  {} as Record<UpgradeId, UpgradeDefinition>
);

export function getUpgradeCost(def: UpgradeDefinition, currentLevel: number): number {
  return Math.round(def.baseCost * Math.pow(def.costMultiplier, currentLevel));
}

export function isUpgradeUnlocked(
  def: UpgradeDefinition,
  upgrades: Record<UpgradeId, number>
): boolean {
  if (!def.parentId) return true;
  return (upgrades[def.parentId] ?? 0) >= 1;
}

export function computeMetaBonuses(upgrades: Record<UpgradeId, number>): ComputedMetaBonuses {
  const fireRate = upgrades.fireRate ?? 0;
  const damage = upgrades.damage ?? 0;
  const chainLightning = upgrades.chainLightning ?? 0;
  const critChanceLvl = upgrades.critChance ?? 0;
  const multiWire = upgrades.multiWire ?? 0;
  const splitterBoost = upgrades.splitterBoost ?? 0;
  const ampPower = upgrades.ampPower ?? 0;
  const magnetSize = upgrades.magnetSize ?? 0;
  const passiveIncome = upgrades.passiveIncome ?? 0;
  const bitMultiplier = upgrades.bitMultiplier ?? 0;
  const coreHp = upgrades.coreHp ?? 0;
  const coreNova = upgrades.coreNova ?? 0;

  return {
    fireRateMult: 1 + fireRate * 0.14,
    damageMult: 1 + damage * 0.18,
    chainJumps: chainLightning,
    chainDamageRatio: chainLightning > 0 ? 0.48 + chainLightning * 0.07 : 0,
    critChance: 0.08 + critChanceLvl * 0.06,
    critMultiplier: 2.0 + critChanceLvl * 0.2,
    bonusCorePorts: multiWire,
    bonusNodePorts: Math.floor(multiWire / 2),
    wireReachMult: 1 + multiWire * 0.12,
    splitterMultishotChance: splitterBoost * 0.12,
    splitterPulseBonus: 1 + splitterBoost * 0.25,
    ampBonusMult: 1 + ampPower * 0.25,
    ampRangeCells: ampPower >= 2 ? 2 : 1,
    magnetRadius: BASE_MAGNET_RADIUS * (1 + magnetSize * 0.28),
    magnetPullSpeed: BASE_MAGNET_PULL_SPEED * (1 + magnetSize * 0.18),
    passiveBitsPerSec: passiveIncome * 0.45,
    passiveEnergyBonus: passiveIncome * 2.2,
    startingEnergyBonus: passiveIncome * 28,
    bitValueMult: 1 + bitMultiplier * 0.22,
    coreMaxHp: CORE_BASE_STATS.maxHp + coreHp * 45,
    coreNovaDamage: coreNova > 0 ? 35 + coreNova * 28 : 0,
    overclockDiscount: coreNova * 0.08
  };
}
