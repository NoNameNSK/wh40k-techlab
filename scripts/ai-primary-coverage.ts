export const automatedPrimaryMissions = new Set([
  'Battlefield Dominance', 'Inescapable Dominion', 'Meatgrinder', "Destroyer's Wrath", 'Sabotage',
  'Search and Scour', 'Secure Asset', 'Vanguard Operation',
  'Immovable Object', 'Unstoppable Force', 'Outmanoeuvre',
]);

export function hasAutomatedPrimaryMission(mission: string | undefined) {
  return mission !== undefined && automatedPrimaryMissions.has(mission);
}
