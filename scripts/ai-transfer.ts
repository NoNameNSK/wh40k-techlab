import { createHash } from 'node:crypto';
import { armyFactionKeywords, hasKeyword, type Snapshot } from '@techlab/protocol';

const ordered = (values: readonly string[]) => [...values].sort();
const normalized = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');
const pair = (values: (string | undefined)[]) => values.every(Boolean) ? JSON.stringify(ordered(values as string[])) : undefined;

export function transferScenario(state: Snapshot | undefined) {
  const seats = [1, 2] as const;
  return {
    rosters: pair(seats.map(seat => {
      const army = state?.armies?.[seat];
      if (!army?.length) return undefined;
      const composition = JSON.stringify([ordered(army.map(unit => JSON.stringify([
        normalized(unit.name), unit.points, ordered((unit.enhancements ?? []).map(normalized)),
        unit.attachedTo === undefined ? null : normalized(army[unit.attachedTo]?.name ?? ''),
        ordered(unit.models.map(model => JSON.stringify([normalized(model.name), model.count,
          ordered((model.weapons ?? []).map(weapon => normalized(weapon.name)))]))),
      ]))), ordered((state?.rosterDetachments?.[seat] ?? []).map(normalized))]);
      return createHash('sha256').update(composition).digest('hex');
    })),
    factions: pair(seats.map(seat => {
      const faction = state?.armyFactions?.[seat];
      if (faction) return normalized(faction);
      const army = state?.armies?.[seat] ?? [];
      const votes = armyFactionKeywords.map(name => ({ name, votes: army.filter(unit =>
        unit.models.some(model => hasKeyword(model.keywords, name))).length })).sort((a, b) => b.votes - a.votes);
      return votes[0].votes > votes[1].votes ? normalized(votes[0].name) : undefined;
    })),
    layout: state?.layout?.id,
    missions: pair(seats.map(seat => {
      const mission = state?.missions?.players?.[seat]?.primary ?? state?.layout?.missionPair?.[seat - 1];
      return mission && normalized(mission);
    })),
  };
}

export function transferNovelty(scenario: ReturnType<typeof transferScenario>, training: ReturnType<typeof transferScenario>[]) {
  const novel = (key: keyof typeof scenario) => !!scenario[key] && training.every(entry => !!entry[key] && entry[key] !== scenario[key]);
  const novelty = { rosters: novel('rosters'), factions: novel('factions'), layout: novel('layout'), missions: novel('missions') };
  return { ...novelty, independent: Object.values(novelty).every(Boolean) };
}
