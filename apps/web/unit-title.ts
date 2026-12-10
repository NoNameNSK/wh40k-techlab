import type { Roster } from '@techlab/protocol';

export function unitTitle(unit: Roster[number], enhancements = unit.enhancements ?? []) {
  const leaders = [...new Set(unit.models.flatMap(model => model.sourceUnit ?? []))];
  return [unit.name, ...leaders, ...enhancements].join(' + ');
}
