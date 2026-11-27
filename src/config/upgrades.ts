import {
  BASE_MAGNET_PULL_SPEED,
  BASE_MAGNET_RADIUS,
  CORE_BASE_STATS,
  PALETTE
} from './constants';
import type { ComputedMetaBonuses, UpgradeDefinition, UpgradeId } from '../types/game';

export const MOTHERBOARD_CENTER = { x: 960, y: 528 };

/**
 * 24-node Motherboard Skill Tree:
 * - 12 Core Upgrades (preserving 100% backwards compatibility with existing saves)
 * - 12 Distinct Visual & Mechanical Synergy Upgrades (3 per bus quadrant)
 */
export const UPGRADE_DEFINITIONS: UpgradeDefinition[] = [
  // =========================================================================
  // TOP-LEFT: OFFENSE BUS (Cyan) — 4 Core + 3 Synergies
  // =========================================================================
  {
    id: 'fireRate',
    name: 'Clock Speed',
    branch: 'offense',
    color: PALETTE.cyan,
    maxLevel: 8,
    baseCost: 14,
    costMultiplier: 1.52,
    parentId: null,
    x: 755,
    y: 418,
    icon: 'Hz',
    shortDesc: 'Boosts Turret & CPU Core firing cadence.',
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
    x: 565,
    y: 318,
    icon: 'kV',
    shortDesc: 'Increases base weapon, beam, and arc damage.',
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
    x: 550,
    y: 468,
    icon: '⚡',
    shortDesc: 'Turret bolts fork Chain Lightning to nearby glitches.',
    formatValue: (lvl) =>
      lvl === 0
        ? '0 Jumps'
        : `${lvl} Jump${lvl > 1 ? 's' : ''} (${Math.round((0.48 + lvl * 0.07) * 100)}% dmg)`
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
    x: 365,
    y: 235,
    icon: 'CR',
    shortDesc: 'Raises Critical Hit rate & hit-stop burst multiplier.',
    formatValue: (lvl) => `${8 + lvl * 6}% Crit / ${(2.0 + lvl * 0.2).toFixed(1)}x`
  },

  // --- OFFENSE SYNERGIES ---
  {
    id: 'ampOvercharge',
    name: 'Overcharge Prism',
    branch: 'offense',
    isSynergy: true,
    synergyTag: 'TURRET × AMPLIFIER',
    color: '#38f8ff',
    maxLevel: 3,
    baseCost: 34,
    costMultiplier: 1.85,
    parentId: 'damage',
    x: 365,
    y: 360,
    icon: '◈',
    shortDesc:
      'Pulses passing through an Amplifier double in size, glow blazing gold-cyan, deal bonus damage, and chain to 3+ enemies.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `2x Size, ${2 + lvl} Chains, +${lvl * 45}% Dmg`
  },
  {
    id: 'critMissiles',
    name: 'Seeker Payload',
    branch: 'offense',
    isSynergy: true,
    synergyTag: 'CRIT × HOMING',
    color: '#ff944d',
    maxLevel: 3,
    baseCost: 42,
    costMultiplier: 1.9,
    parentId: 'critChance',
    x: 155,
    y: 235,
    icon: '»',
    shortDesc:
      'Critical hits launch homing micro-missiles with glowing exhaust trails that curve into nearby glitches and detonate in AoE.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `${lvl} Homing Missile${lvl > 1 ? 's' : ''} (${Math.round((0.55 + lvl * 0.15) * 100)}% dmg)`
  },
  {
    id: 'chainStorm',
    name: 'Tesla Supercell',
    branch: 'offense',
    isSynergy: true,
    synergyTag: 'CHAIN × ION FIELD',
    color: '#6ee7ff',
    maxLevel: 3,
    baseCost: 40,
    costMultiplier: 1.85,
    parentId: 'chainLightning',
    x: 270,
    y: 468,
    icon: '◎',
    shortDesc:
      'Chain Lightning strikes leave crackling Ion Storm vortex fields on the grid that continuously zap enemies inside.',
    formatValue: (lvl) => (lvl === 0 ? 'Inactive' : `${26 * lvl} DPS Ion Field (2.4s)`)
  },

  // =========================================================================
  // TOP-RIGHT: NETWORK BUS (Magenta) — 3 Core + 3 Synergies
  // =========================================================================
  {
    id: 'multiWire',
    name: 'Bus Expansion',
    branch: 'network',
    color: PALETTE.magenta,
    maxLevel: 5,
    baseCost: 20,
    costMultiplier: 1.72,
    parentId: null,
    x: 1165,
    y: 418,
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
    x: 1365,
    y: 318,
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
    x: 1385,
    y: 468,
    icon: 'dB',
    shortDesc: 'Amplifies Amplifier aura potency and widens boost radius.',
    formatValue: (lvl) => `+${lvl * 25}% Aura Power${lvl >= 2 ? ' + Wide 2-Cell Radius' : ''}`
  },

  // --- NETWORK SYNERGIES ---
  {
    id: 'wireLaser',
    name: 'Laser Conduit',
    branch: 'network',
    isSynergy: true,
    synergyTag: 'WIRE × BARRIER',
    color: '#ff52c8',
    maxLevel: 3,
    baseCost: 32,
    costMultiplier: 1.85,
    parentId: 'multiWire',
    x: 1365,
    y: 205,
    icon: '═',
    shortDesc:
      'Active power cables superheat into neon laser tripwires, scorching enemies crossing any powered wire with spark showers.',
    formatValue: (lvl) => (lvl === 0 ? 'Inactive' : `${24 * lvl} DPS Wire Burn`)
  },
  {
    id: 'splitterPrism',
    name: 'Prism Refraction',
    branch: 'network',
    isSynergy: true,
    synergyTag: 'TURRET × SPLITTER',
    color: '#f0abfc',
    maxLevel: 3,
    baseCost: 42,
    costMultiplier: 1.9,
    parentId: 'splitterBoost',
    x: 1625,
    y: 295,
    icon: '⟁',
    shortDesc:
      'Turret bolts passing through a powered Splitter refract into a fan of blazing magenta prism beams.',
    formatValue: (lvl) => (lvl === 0 ? 'Inactive' : `Splits into ${2 + lvl} Prism Beams`)
  },
  {
    id: 'ampSupernova',
    name: 'Harmonic Pulse',
    branch: 'network',
    isSynergy: true,
    synergyTag: 'AMP × RESONANCE',
    color: '#ffd166',
    maxLevel: 3,
    baseCost: 38,
    costMultiplier: 1.85,
    parentId: 'ampPower',
    x: 1645,
    y: 468,
    icon: '✶',
    shortDesc:
      'Amplifiers emit expanding golden hex waves that refresh nearby Turret shots & mark glitches for +30% damage taken.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `Pulse every ${(4.4 - lvl * 0.6).toFixed(1)}s (+30% Mark)`
  },

  // =========================================================================
  // BOTTOM-LEFT: ECONOMY BUS (Emerald) — 3 Core + 3 Synergies
  // =========================================================================
  {
    id: 'magnetSize',
    name: 'Flux Magnet',
    branch: 'economy',
    color: PALETTE.emerald,
    maxLevel: 6,
    baseCost: 12,
    costMultiplier: 1.5,
    parentId: null,
    x: 755,
    y: 642,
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
    x: 545,
    y: 722,
    icon: '₿',
    shortDesc: 'Adds starting Energy, passive Watts/sec, and passive Data Bit mining.',
    formatValue: (lvl) => `+${lvl * 28}⚡ Start, +${(lvl * 2.2).toFixed(1)}⚡/s, +${(lvl * 0.45).toFixed(2)} ◆/s`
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
    x: 345,
    y: 785,
    icon: '2X',
    shortDesc: 'Multiplies Data Bit yield from destroyed enemies and Miners.',
    formatValue: (lvl) => `+${lvl * 22}% Data Bit Yield`
  },

  // --- ECONOMY SYNERGIES ---
  {
    id: 'magnetVortex',
    name: 'Singularity Cursor',
    branch: 'economy',
    isSynergy: true,
    synergyTag: 'CURSOR × SIPHON',
    color: '#34d399',
    maxLevel: 3,
    baseCost: 30,
    costMultiplier: 1.85,
    parentId: 'magnetSize',
    x: 555,
    y: 595,
    icon: '◉',
    shortDesc:
      'Turns your cursor magnet into a swirling gravity vortex that slows enemies inside & drains them with emerald siphon beams.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `${18 * lvl} DPS Siphon, ${20 + lvl * 10}% Slow`
  },
  {
    id: 'minerDrones',
    name: 'Harvester Drones',
    branch: 'economy',
    isSynergy: true,
    synergyTag: 'MINER × SWARM',
    color: '#6ee7b7',
    maxLevel: 3,
    baseCost: 38,
    costMultiplier: 1.9,
    parentId: 'passiveIncome',
    x: 350,
    y: 660,
    icon: '▲',
    shortDesc:
      'Each powered Miner launches autonomous neon drones that swoop out to collect nearby Data Bits and zap glitches.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `${lvl} Auto-Drone${lvl > 1 ? 's' : ''} per Miner`
  },
  {
    id: 'bitDetonation',
    name: 'Bit Volatility',
    branch: 'economy',
    isSynergy: true,
    synergyTag: 'DATA BIT × SHARD',
    color: '#a3ff12',
    maxLevel: 3,
    baseCost: 36,
    costMultiplier: 1.85,
    parentId: 'bitMultiplier',
    x: 150,
    y: 785,
    icon: '✦',
    shortDesc:
      'Collecting any Data Bit fires a razor emerald plasma shard from your cursor straight into the nearest enemy.',
    formatValue: (lvl) => (lvl === 0 ? 'Inactive' : `${26 * lvl} Dmg Shard per Bit`)
  },

  // =========================================================================
  // BOTTOM-RIGHT: DEFENSE BUS (Amber) — 2 Core + 3 Synergies
  // =========================================================================
  {
    id: 'coreHp',
    name: 'Firewall Plating',
    branch: 'defense',
    color: PALETTE.amber,
    maxLevel: 6,
    baseCost: 14,
    costMultiplier: 1.52,
    parentId: null,
    x: 1165,
    y: 642,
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
    x: 1380,
    y: 722,
    icon: 'NV',
    shortDesc: 'Core damage triggers an EMP blast wave & lowers in-run Overclock cost.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `${35 + lvl * 28} Nova Dmg, -${lvl * 8}% Overclock Cost`
  },

  // --- DEFENSE SYNERGIES ---
  {
    id: 'coreOrbitals',
    name: 'Aegis Blades',
    branch: 'defense',
    isSynergy: true,
    synergyTag: 'CORE × ORBITAL',
    color: '#fbbf24',
    maxLevel: 3,
    baseCost: 30,
    costMultiplier: 1.85,
    parentId: 'coreHp',
    x: 1380,
    y: 595,
    icon: '✧',
    shortDesc:
      'Deploys spinning amber energy blades orbiting the CPU Core that slice through approaching swarms on contact.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `${lvl * 2} Orbiting Blades (${24 + lvl * 14} Dmg)`
  },
  {
    id: 'novaStun',
    name: 'EMP Singularity',
    branch: 'defense',
    isSynergy: true,
    synergyTag: 'NOVA × STUN',
    color: '#fb923c',
    maxLevel: 3,
    baseCost: 42,
    costMultiplier: 1.9,
    parentId: 'coreNova',
    x: 1630,
    y: 785,
    icon: '✺',
    shortDesc:
      'Auto-fires periodic Core EMP shockwaves that freeze non-boss glitches solid and shatter Armored Elite shields.',
    formatValue: (lvl) =>
      lvl === 0 ? 'Inactive' : `Auto-EMP every ${16 - lvl * 2}s (${(1.1 + lvl * 0.45).toFixed(1)}s Stun)`
  },
  {
    id: 'overclockBeam',
    name: 'Core Hyperbeam',
    branch: 'defense',
    isSynergy: true,
    synergyTag: 'CORE × RAILGUN',
    color: '#fde047',
    maxLevel: 3,
    baseCost: 44,
    costMultiplier: 1.9,
    parentId: 'coreOrbitals',
    x: 1630,
    y: 635,
    icon: '━',
    shortDesc:
      'Every 5th CPU Core shot fires a massive screen-spanning piercing Hyperbeam that vaporizes enemies in a line.',
    formatValue: (lvl) => (lvl === 0 ? 'Inactive' : `${75 * lvl} Piercing Beam Dmg`)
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

  // 12 Synergy Levels
  const ampOvercharge = upgrades.ampOvercharge ?? 0;
  const critMissiles = upgrades.critMissiles ?? 0;
  const chainStorm = upgrades.chainStorm ?? 0;
  const wireLaser = upgrades.wireLaser ?? 0;
  const splitterPrism = upgrades.splitterPrism ?? 0;
  const ampSupernova = upgrades.ampSupernova ?? 0;
  const magnetVortex = upgrades.magnetVortex ?? 0;
  const minerDrones = upgrades.minerDrones ?? 0;
  const bitDetonation = upgrades.bitDetonation ?? 0;
  const coreOrbitals = upgrades.coreOrbitals ?? 0;
  const novaStun = upgrades.novaStun ?? 0;
  const overclockBeam = upgrades.overclockBeam ?? 0;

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
    overclockDiscount: coreNova * 0.08,

    // 12 Synergies
    ampOverchargeLevel: ampOvercharge,
    ampOverchargeChain: ampOvercharge > 0 ? 2 + ampOvercharge : 0,
    ampOverchargeDmgMult: ampOvercharge > 0 ? 1 + ampOvercharge * 0.45 : 1,
    critMissilesCount: critMissiles,
    critMissileDmgMult: critMissiles > 0 ? 0.55 + critMissiles * 0.15 : 0,
    chainStormLevel: chainStorm,
    chainStormDps: chainStorm * 26,
    wireLaserDps: wireLaser * 24,
    splitterPrismBeams: splitterPrism > 0 ? 2 + splitterPrism : 0,
    ampHarmonicLevel: ampSupernova,
    ampHarmonicInterval: ampSupernova > 0 ? Math.max(2.2, 4.4 - ampSupernova * 0.6) : 0,
    magnetVortexDps: magnetVortex * 18,
    magnetVortexSlow: magnetVortex > 0 ? 0.2 + magnetVortex * 0.1 : 0,
    minerDroneCount: minerDrones,
    bitVolatilityDamage: bitDetonation * 26,
    coreOrbitalCount: coreOrbitals * 2,
    coreOrbitalDamage: coreOrbitals > 0 ? 24 + coreOrbitals * 14 : 0,
    novaStunDuration: novaStun > 0 ? 1.1 + novaStun * 0.45 : 0,
    novaAutoInterval: novaStun > 0 ? 16 - novaStun * 2 : 0,
    coreHyperbeamLevel: overclockBeam,
    coreHyperbeamDamage: overclockBeam * 75
  };
}
