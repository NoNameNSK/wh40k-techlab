export type ReferenceCard = {
  name: string;
  url: string;
  cost?: number;
  phases?: string[];
  turn?: 'your' | 'opponents' | 'either';
  when?: string;
  target?: string;
  effect?: string;
  restrictions?: string;
};

export type ArmyReference = {
  enhancementNames?: string[];
  core: ReferenceCard[];
  profiles: { unit: string; model: string; toughness?: number; save?: number; leadership?: number; rules?: string[];
    invulnerable?: number;
    abilities?: { name: string; description?: string }[];
    weaponProfiles?: { name: string; melee: boolean; range?: string; attacks?: string; skill?: string;
      strength?: string; ap?: string; damage?: string; keywords?: string[] }[];
    rangedWeaponDistances?: RangedWeaponDistance[] }[];
  factions: {
    name: string;
    rules: ReferenceCard[];
    detachments: { name: string; rules: ReferenceCard[]; stratagems: ReferenceCard[] }[];
  }[];
  unmatchedDetachments: string[];
  coreUnavailable: boolean;
  factionUnavailable: boolean;
};
import type { RangedWeaponDistance } from './roster.ts';

