import { deploymentZoneIssue, effectiveReplaySteps, isRollbackEvent, isRedoEvent, phases, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { deploymentExposure, deploymentOptions } from '../apps/server/ai-deployment.ts';
import { candidates, decisionHistory, effectiveControl, homeDefenseValue, homeObjective } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { instructionsForRole, roleLabel, rosterRoles, targetClass } from '../apps/server/ai-roles.ts';
import type { TacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

const findingCauses = {
  'Отклонённый вариант ИИ': 'search',
  'Правила деплоя': 'engine',
  'Риск при деплое': 'unclassified',
  'Потеря контроля над целью': 'unclassified',
  'Возможность набрать VP': 'evaluation',
} as const;
const causeLabels = {
  search: 'поиск вариантов', evaluation: 'выбор действия', engine: 'проверка правил движка',
  unclassified: 'требуется сравнение вариантов',
};
type FindingKind = keyof typeof findingCauses;
type Finding = { kind: FindingKind; cause: (typeof findingCauses)[FindingKind]; event: number; round: number; phase: string; actor: Seat;
  decision: string; evidence: string; alternative: string; repeats: number[] };
const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');

export function analyzeReplay(initial: Snapshot, events: MatchEvent[], log: string, policies?: Partial<Record<Seat, TacticalPolicy>>) {
  const decisions = new Map<number, string>();
  for (const line of log.split(/\r?\n/)) {
    const number = /^\uFEFF?№(\d+)\b/u.exec(line);
    if (number) decisions.set(Number(number[1]), line);
  }
  const findings: Finding[] = [];
  const finalState = events.reduce((state, event) => event.voided ? state : event.after, initial);
  const roles = [...rosterRoles(finalState)].map(([unit, role]) => ({
    unit, name: role.name, role: roleLabel(role), points: role.points, specialist: role.specialist,
    instructions: instructionsForRole(role), movement: [] as number[], actions: [] as number[],
    attacks: [] as { event: number; target: string; matches: boolean }[], objectiveWindows: [] as number[],
  }));
  const roleByUnit = new Map(roles.map(entry => [entry.unit, entry]));
  const repeated = new Map<string, Finding>();
  const turnStarts = new Map<string, Snapshot>();
  for (const { index, event, before } of effectiveReplaySteps(initial, events)) {
    const after = event.after;
    const { actor, version } = event;
    const turn = before.round + ':' + before.active;
    if (before.firstPlayer && before.phase === 0 && !before.preBattle && !turnStarts.has(turn)) turnStarts.set(turn, before);
    if (before.firstPlayer && after.firstPlayer && !after.preBattle) {
      const old = new Map((before.models ?? []).map(model => [model.id, model]));
      const moved = new Set((after.models ?? []).flatMap(model => {
        const origin = old.get(model.id)?.position;
        const point = model.position;
        return origin && point && (origin.x !== point.x || origin.y !== point.y || (origin.z ?? 0) !== (point.z ?? 0))
          ? [unitOf(model.id)] : [];
      }));
      for (const unit of moved) roleByUnit.get(unit)?.movement.push(version);
      for (const [unit, turn] of Object.entries(after.unitActions ?? {})) {
        if (before.unitActions?.[unit] !== turn) roleByUnit.get(unit)?.actions.push(version);
      }
      if (before.phase === 4 && (after.active !== before.active || after.round !== before.round ||
          after.phase !== before.phase || after.finished && !before.finished)) {
        const holding = new Set(effectiveControl(before).flatMap(goal => goal.controller ?
          goal.contributing.filter(id => id.startsWith(goal.controller + '-')).map(unitOf) : []));
        for (const unit of holding) roleByUnit.get(unit)?.objectiveWindows.push(version);
      }
      const shot = before.pending;
      const actionSummary = decisions.get(version)?.split(' | ')[1];
      if (shot?.type === 'shot' && after.pending?.type !== 'shot' && after.lastShot &&
          (actionSummary ? /\bapprove\b/.test(actionSummary) :
            JSON.stringify(before.lastShot) !== JSON.stringify(after.lastShot))) {
        const role = roleByUnit.get(unitOf(shot.attacker));
        const targets = new Set(after.lastShot.declarations?.map(entry => unitOf(entry.targetId)) ?? [unitOf(shot.target)]);
        if (role) for (const unit of targets) {
          const target = (before.models ?? []).filter(model => unitOf(model.id) === unit && model.wounds > 0);
          if (target.length) role.attacks.push({ event: version, target: target[0].unit,
            matches: targetClass(target) === role.specialist });
        }
      }
    }
    function add(kind: FindingKind, evidence: string, alternative: string, group?: string, affectedPlayer = actor) {
      const existing = group && repeated.get(group);
      if (existing) { existing.repeats.push(version); return; }
      const finding = { kind, cause: findingCauses[kind], event: version, round: before.round, phase: before.firstPlayer ? phases[before.phase] : 'Подготовка',
        actor: affectedPlayer, decision: event.label, evidence, alternative, repeats: [] };
      findings.push(finding);
      if (group) repeated.set(group, finding);
    }
    const line = decisions.get(version) ?? '';
    const actionLog = line.split(' | ')[1] ?? '';
    const rejected = line.split(' | отклонено — ')[1];
    if (rejected) for (const item of rejected.split(' / ')) {
      const separator = item.indexOf(': ');
      if (separator === -1) continue;
      const action = item.slice(0, separator);
      const reason = item.slice(separator + 2);
      add('Отклонённый вариант ИИ', action + ' · ' + reason,
        'Исключить недопустимый вариант при генерации. Применённый сервером вариант виден в строке решения.',
        action + ': ' + reason);
    }

    if (!before.firstPlayer && before.layout && before.setup?.deployment?.next === actor) {
      const newlyPlaced = new Set((after.models ?? []).filter(model => model.owner === actor && model.position &&
        before.models?.some(previous => previous.id === model.id && !previous.position)).map(model => unitOf(model.id)));
      for (const unit of newlyPlaced) {
        const issue = deploymentZoneIssue(before, actor, unit, after.models ?? []);
        if (issue) add('Правила деплоя', issue, 'Перепроверить допуск расстановки штатным валидатором.');
        const risk = deploymentExposure(after, actor, unit);
        if (!risk?.direct) continue;
        const safer = deploymentOptions(before, actor).find(option => {
          if (unitOf(option.action.id) !== unit || option.risk.direct !== 0 || option.risk.afterMove > risk.afterMove) return false;
          try {
            applyAction(before, events.slice(0, index), actor, option.action);
            return true;
          } catch (error) {
            if (error instanceof MatchError) return false;
            throw error;
          }
        });
        if (safer) add('Риск при деплое', `Открыта стрельба для ${risk.direct} моделей; найден вариант без прямой угрозы.`,
          `Проверить позицию (${safer.action.position.x.toFixed(1)}, ${safer.action.position.y.toFixed(1)}) ″. ${safer.reason}`);
      }
    }

    if (before.firstPlayer && before.phase === 1 && before.active === actor &&
        /\b(?:moveUnit|reformUnit|placeModel)\b/.test(actionLog)) {
      const home = homeObjective(before, actor);
      if (home >= 0 && effectiveControl(before)[home]?.controller === actor &&
          effectiveControl(after)[home]?.controller !== actor) {
        const { primary, tactical, denial } = homeDefenseValue(before, actor);
        if (primary || tactical || denial) {
          add('Потеря контроля над целью', before.layout!.objectives[home].name +
            ` · прогноз VP за удержание: первичная ${primary}, Tactical ${tactical}, не дать сопернику набрать ${denial}.`,
            'Сравнить ход с удержанием цели до ближайшего начисления и проверить разницу VP в симуляции.');
        }
      }
    }

    if (!before.firstPlayer || before.pending || !before.layout || !before.missions || (before.phase !== 0 && before.phase !== 4) ||
        !/\brequest\b/.test(actionLog)) continue;
    const boundary = events.slice(index + 1).find(next => !next.voided && !isRollbackEvent(next.label) && !isRedoEvent(next.label) && (next.after.phase !== before.phase ||
      next.after.active !== before.active || next.after.round !== before.round || next.after.finished));
    if (!boundary) continue;
    for (const seat of [1, 2] as const) {
      const options = candidates({ state: before, actor: seat, turnStart: turnStarts.get(turn) ?? before,
        tacticalPolicy: policies?.[seat],
        layouts: [before.layout], missions: before.missions.pack, ...decisionHistory(events.slice(0, index), before, seat) });
      for (const { action, reason } of options) {
        if (action.type !== 'scoreSecondary' && (action.type !== 'proposeScore' || action.category !== 'primary')) continue;
        const scored = action.type === 'scoreSecondary' ?
          (boundary.after.missions?.players?.[seat]?.earned[action.card] ?? 0) >
            (before.missions.players?.[seat]?.earned[action.card] ?? 0) :
          (boundary.after.scores?.[seat]?.primary ?? 0) >= action.value;
        if (scored) continue;
        try {
          applyAction(before, events.slice(0, index), seat, action, [before.layout], before.missions.pack);
        } catch (error) {
          if (error instanceof MatchError) continue;
          throw error;
        }
        const detail = action.type === 'scoreSecondary' ? action.card + ' · +' + action.points + ' VP' :
          '+' + (action.value - (before.scores?.[seat]?.primary ?? 0)) + ' VP за первичную миссию';
        add('Возможность набрать VP', 'Игрок ' + seat + ' · ' + detail + (reason ? ' · ' + reason : ''),
          'Предложить начисление до перехода. Сервер принял команду на исходном состоянии.',
          [turn, before.phase, seat, detail].join(':'), seat);
      }
    }
  }
  return { events: events.length, decisions: decisions.size, roles, findings, policies };
}

export function renderAnalysis(report: ReturnType<typeof analyzeReplay>, replayName: string) {
  return [
    '# Разбор повтора', '', replayName, '',
    `Проверено событий: ${report.events}. Строк журнала: ${report.decisions}. Находок: ${report.findings.length}.`, '',
    ...([1, 2] as const).flatMap(seat => {
      const policy = report.policies?.[seat];
      return policy ? [`Игрок ${seat} · политика ${policy.version}.`, ...policy.instructions.map(line => '- ' + line), ''] : [];
    }),
    '## Роли ростера', '',
    ...report.roles.map(role => {
      const last = (events: number[]) => events.length ? ` (первое №${events[0]})` : '';
      const suited = role.attacks.filter(attack => attack.matches).length;
      const focus = role.instructions.length ? ' ' + role.instructions.join(' ') : '';
      return `- ${role.name} · ${role.unit} · ${role.role || 'универсальный'}` +
        (role.points === undefined ? '' : ` · ${role.points} очков`) +
        `. Перемещений ${role.movement.length}${last(role.movement)}, экшенов ${role.actions.length}${last(role.actions)}, атак ${role.attacks.length}` +
        ` (по своему типу цели: ${suited}), вклад в контроль целей в конце хода: ${role.objectiveWindows.length}${last(role.objectiveWindows)}.` + focus;
    }), '',
    ...report.findings.flatMap(finding => [
      `## №${finding.event} · ${finding.kind}`, '',
      `Раунд ${finding.round} · ${finding.phase} · игрок ${finding.actor} · ${causeLabels[finding.cause]}`, '',
      '- Решение — ' + finding.decision, '- Наблюдение — ' + finding.evidence, '- Следующий шаг — ' + finding.alternative,
      `- Воспроизведение — открыть событие №${finding.event} и вернуться на шаг назад.`,
      ...(finding.repeats.length ? ['- Повторяется в событиях ' + finding.repeats.map(n => '№' + n).join(', ')] : []), '',
    ]),
  ].join('\n');
}
