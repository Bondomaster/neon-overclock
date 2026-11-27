import type { AchievementDefinition, AchievementId } from '../types/game';

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'FIRST_LINK',
    title: 'First Circuit',
    description: 'Wire your first energy node to the CPU Core.',
    icon: '⚡'
  },
  {
    id: 'OVERCLOCKED',
    title: 'System Overclocked',
    description: 'Upgrade any placed node to Tier Mk.III during a run.',
    icon: '▲'
  },
  {
    id: 'CHAIN_REACTION',
    title: 'Arc Conductor',
    description: 'Trigger 25 total Chain Lightning jumps across runs.',
    icon: '✦'
  },
  {
    id: 'DATA_HOARDER',
    title: 'Data Hoarder',
    description: 'Harvest 500 cumulative Data Bits across all runs.',
    icon: '◆'
  },
  {
    id: 'POWER_GRID',
    title: 'Power Grid',
    description: 'Maintain 10 simultaneously powered nodes in a single run.',
    icon: '❖'
  },
  {
    id: 'DAEMON_SLAYER',
    title: 'Daemon Slayer',
    description: 'Purge a Malware Daemon boss entity.',
    icon: '✖'
  },
  {
    id: 'THREE_MINUTE_SURVIVOR',
    title: 'Zero-Day Survivor',
    description: 'Survive and stabilize a full 3-minute overclock run.',
    icon: '★'
  },
  {
    id: 'MOTHERBOARD_ARCHITECT',
    title: 'Motherboard Architect',
    description: 'Install 15 total permanent upgrades on the Motherboard.',
    icon: '▣'
  }
];

export const ACHIEVEMENT_MAP: Record<AchievementId, AchievementDefinition> = ACHIEVEMENTS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AchievementId, AchievementDefinition>
);
