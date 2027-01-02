import { boardModelProfile, coherenceViolations, distanceToObjective, hasKeyword, objectiveAreas,
  type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];

export function casualtyOrder(state: Snapshot, members: Model[], eligible?: ReadonlySet<string>) {
  const objectives = state.layout?.objectives ?? [];
  const worth = new Map(members.map(model => {
    const profile = boardModelProfile(state, model);
    const leader = hasKeyword(model.keywords, 'CHARACTER');
    const weapon = Math.max(0, ...(profile?.weapons ?? []).map(entry => entry.strength + Math.abs(entry.ap)));
    const holds = model.position && !model.battleShocked && objectives.filter(objective =>
      distanceToObjective(model, objective) <= (objectiveAreas(objective).length ? 1e-6 : 3)).length || 0;
    return [model.id, 3 + model.maxWounds + weapon * .3 + Number(leader) * 30 + holds * model.oc * 5];
  }));
  const cache = new Map<string, Set<string>>();
  const violations = (survivors: Model[]) => {
    const key = survivors.map(model => model.id).join(',');
    const existing = cache.get(key);
    if (existing) return existing;
    const result = coherenceViolations(survivors);
    cache.set(key, result);
    return result;
  };
  return members.filter(model => !eligible || eligible.has(model.id)).map(model => {
    const survivors = members.filter(member => member.id !== model.id);
    const broken = violations(survivors);
    if (!broken.size) return { model, extra: 0, cost: worth.get(model.id)! };
    const repairs = survivors.filter(member => broken.has(member.id));
    const singleRepair = repairs.filter(repair => !violations(survivors.filter(member => member !== repair)).size);
    const extra = singleRepair.length ? 1 : Math.max(2, repairs.length);
    const cost = worth.get(model.id)! + (singleRepair.length
      ? Math.min(...singleRepair.map(repair => worth.get(repair.id)!))
      : repairs.reduce((sum, repair) => sum + worth.get(repair.id)!, 0));
    return { model, extra, cost };
  }).sort((a, b) => a.extra - b.extra || a.cost - b.cost || a.model.wounds - b.model.wounds || a.model.id.localeCompare(b.model.id))
    .map(entry => entry.model);
}
