import { hasModelRule, honourGuardAttachmentAllowed, permanentRosterHost, permanentRosterJoin,
  rosterAttachmentIssue, sanctifiersAttachmentAllowed, type Roster } from '@techlab/protocol';

export function attachmentAllowed(roster: Roster, index: number, host: number) {
  const unit = roster[index], target = roster[host];
  if (index === host || target.attachedTo !== undefined || !permanentRosterHost(permanentRosterJoin(unit), target) ||
      !honourGuardAttachmentAllowed(unit, target) || !sanctifiersAttachmentAllowed(unit, target)) return false;
  const joined = roster.filter((entry, i) => i !== index && entry.attachedTo === host);
  return unit.attachedTo === host || !rosterAttachmentIssue(unit, target, joined);
}

// Match only known datasheets or keyword lists. A character without a confirmed rule stays independent.
export function attachImportedLeaders(input: Roster): Roster {
  const roster = input.slice();
  const fixedHosts = new Set(input.map(unit => unit.attachedTo));
  const has = (unit: Roster[number], rule: string) => unit.models.some(model => hasModelRule(model, rule));
  const size = (index: number) => roster[index].models.reduce((sum, model) => sum + model.count, 0);
  for (const role of ['Leader', 'Support']) {
    const available = new Map<number, number[]>();
    for (const [i, unit] of roster.entries()) {
      if (unit.attachedTo !== undefined || fixedHosts.has(i) || permanentRosterJoin(unit) ||
          !unit.attachmentTargets || !has(unit, role)) continue;
      const hosts = roster.flatMap((target, h) => !has(target, 'Leader') && !has(target, 'Support') &&
        attachmentAllowed(roster, i, h) ? [h] : []);
      available.set(i, hosts.sort((a, b) => size(b) - size(a) || a - b));
    }
    // Prefer a free slot. Reassign only suggestions made in this pass, never imported links.
    const assigned = new Map<number, number>();
    function place(i: number, seen: Set<number>): boolean {
      const hosts = available.get(i)!;
      for (const h of hosts) {
        if (!assigned.has(h)) { assigned.set(h, i); return true; }
      }
      for (const h of hosts) {
        if (seen.has(h)) continue;
        seen.add(h);
        if (place(assigned.get(h)!, seen)) { assigned.set(h, i); return true; }
      }
      return false;
    }
    for (const i of available.keys()) place(i, new Set());
    for (const [host, i] of assigned) {
      if (attachmentAllowed(roster, i, host)) roster[i] = { ...roster[i], attachedTo: host };
    }
  }
  return roster;
}
