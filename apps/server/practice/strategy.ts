/**
 * Strategy for the tabletop game. Inputs are the player's observation, not
 * the authoritative room, history of private choices or random tape.
 * This is a cheap, deterministic approximation. The engine remains the
 * only authority for legal movement, damage, mission scoring and turns.
 */
import {baseDistance,
  boardModelProfile, distanceToObjective, hasKeyword, objectiveAreas,
  objectiveControlForState, objectiveMissionRule, objectiveMissionRules, objectiveMissionActions,
  cleanseOptions, deathTrapOptions, cpTurn, sensorMission, woundThreshold, visibleToShooter, modelInObjectiveRange,
  movementCharacteristic, movementSpent, movementPhaseKey, advanceFor, arrivalBlocksMovement,
  supportsAutomaticShooting, supportsAutomaticMelee, eligibleChargeTargets, chargeDistance, inMeleeRange,
  canShootAfterRetreat, canChargeAfterAdvance, transportDisembarkBlocksCharge, timedShootingBan, fallBackFor,
  type Command, type Layout, type ModelProfile, type Seat, type Snapshot,
} from '@techlab/protocol';
import {dedicatedTransportFormationCredit} from './transport-formation.ts';

type BoardModel = NonNullable<Snapshot['models']>[number];
type Weapon = NonNullable<ModelProfile['weapons']>[number];
type Action = Command['action'];
type Point = { x: number; y: number; z?: number };
export type RoleAllocationMode = 'legacy' | 'role-aware-candidate';
export type StrategyStyle = 'balanced' | 'aggressive' | 'defensive' | 'shooting' | 'assault' | 'missions';
export type UnitRole = 'holder' | 'runner' | 'screen' | 'assault' | 'fire-support' | 'transport' | 'support';
export type UnitTask = 'hold' | 'capture' | 'deny' | 'mission' | 'screen' | 'engage' | 'fire-support' | 'deliver' | 'support';
export interface UnitAnalysis {
  unit: string;
  owner: Seat;
  name: string;
  role: UnitRole;
  living: number;
  initialSize: number;
  oc: number;
  wounds: number;
  maxWounds: number;
  points: number | null;
  value: number;
  movement: number;
  rangedPower: number;
  meleePower: number;
  range: number;
  centre?: Point;
  board: boolean;
  battleShocked: boolean;
  transport: boolean;
  support: boolean;
  attackLight: number;
  attackHeavy: number;
}
export interface ObjectivePlan {
  objective: number;
  point: Point;
  territory: 'home' | 'forward' | 'enemy';
  priority: number;
  denial: number;
  control: Seat | null;
  projectedControl: Seat | null;
  ours: number;
  theirs: number;
  danger: number;
  window: 'turn-end' | 'next-command' | 'battle-end';
  action?: string;
}
export interface UnitAssignment {
  unit: string;
  role: UnitRole;
  task: UnitTask;
  objective?: number;
  target?: Point;
  targetUnit?: string;
  priority: number;
  deadline: { round: number; phase: number; window: ObjectivePlan['window'] };
  replacements: string[];
  explanation: string;
  /** Experimental coverage metadata; not an engine legality assertion. */
  coverageEssential?: boolean;
  feasibility?: 'occupant' | 'normal-lower-bound' | 'conditional-advance';
  combatReserved?: boolean;
}
export interface TurnPlan {
  seat: Seat;
  round: number;
  phase: number;
  style: StrategyStyle;
  posture: 'protect-lead' | 'recover-deficit' | 'contest';
  primary?: string;
  secondaries: string[];
  score: { ours: number; theirs: number; margin: number; estimate: number };
  objectives: ObjectivePlan[];
  own: UnitAnalysis[];
  enemy: UnitAnalysis[];
  assignments: UnitAssignment[];
  focusTargets: string[];
  detachments: {own:string[];enemy:string[]};
  resources: {cp:number; reserveCP:number; reserveReason:string};
}
const other = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const unitKey = (id: string) => id.split('-').slice(0, 2).join('-');
const compareKey = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const dist = (a: Point | undefined, b: Point | undefined) => a && b ? Math.hypot(a.x - b.x, a.y - b.y) : Infinity;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const totalVP = (state: Snapshot, seat: Seat) => {
  const score = state.scores?.[seat]; return (score?.primary ?? 0) + (score?.secondary ?? 0) + (score?.battleReady ?? 0);
};
function expectation(value: number | string | null | undefined) {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return 0;
  const m = /^(\d*)D([36])(?:\+(\d+))?$/i.exec(value);
  return m ? (Number(m[1]) || 1) * ((Number(m[2]) + 1) / 2) + (Number(m[3]) || 0) : 0;
}
const pD6 = (threshold: number) => clamp((7 - threshold) / 6, 0, 5/6);
const contains = (keywords: string[] | undefined, name: string) => !!keywords?.some(k => k.toLowerCase().includes(name.toLowerCase()));
/** Approximate wounds from a printed profile against a representative target.
 * No unobserved roll, legality or future damage claim. */
function expectedWeapon(weapon: Weapon, toughness: number, save: number, invulnerable?: number, wounds?: number, count?: number) {
  const strength = Number(weapon.strength) || 1;
  let attacks = expectation(weapon.attacks) * (count ?? weapon.count);
  const torrent = weapon.hit === null || contains(weapon.keywords, 'torrent');
  const hit = torrent ? 1 : pD6(weapon.hit ?? 4);
  // Avoid inflating profiles by assuming repeated critical effects.
  const lethal = !torrent && contains(weapon.keywords, 'lethal hits') ? 1/6 : 0;
  const sustained = !torrent ? weapon.keywords.find(k => /^sustained hits/i.test(k))?.match(/(D3|\d+)$/i)?.[1] : null;
  const addedHits = sustained ? (sustained === 'D3' ? 2 : Number(sustained)) / 6 : 0;
  let wound = pD6(woundThreshold(strength, toughness));
  if (contains(weapon.keywords, 'twin-linked')) wound += (1 - wound) * wound;
  const failed = 1 - pD6(Math.min(save - weapon.ap, invulnerable ?? 7));
  const damage = Math.min(expectation(weapon.damage), wounds ?? Infinity);
  return attacks * Math.max(0, ((hit + addedHits - lethal) * wound + lethal)) * failed * damage;
}
/** A weapon mode can be selected only once; do not sum all alternate profiles. */
function profilePowers(p: ModelProfile | undefined) {
  const buckets = new Map<string, { range: number; light: number; heavy: number }>();
  for (const w of p?.weapons ?? []) {
    const group = w.modeGroup ?? w.name.replace(/\s*[-–—]\s*(?:standard|supercharge|frag|krak|strike|sweep|focused|dispersed).*$/i, '');
    const key = (w.range === null ? 'm:' : 'r:') + group;
    const old = buckets.get(key);
    const row = { range: w.range ?? 0, light: expectedWeapon(w, 4, 3, undefined, 2), heavy: expectedWeapon(w, 10, 3, 5, 12) };
    if (!old || row.light + row.heavy > old.light + old.heavy) buckets.set(key, row);
  }
  let ranged = 0, melee = 0, range = 0, light = 0, heavy = 0;
  for (const [k, w] of buckets) {
    const amount = .6 * w.light + .4 * w.heavy;
    if (k.startsWith('m:')) melee += amount;
    else { ranged += amount; range = Math.max(range, w.range); }
    light += w.light; heavy += w.heavy;
  }
  return { ranged, melee, range, light, heavy };
}
function profile(state: Snapshot, model: BoardModel): ModelProfile | undefined {
  // boardModelProfile incorporates visible, active profile modifiers. A
  // projected observation may omit an enemy roster or a source profile.
  return boardModelProfile(state, model);
}
function centre(models: BoardModel[]): Point | undefined {
  const a = models.filter(m => m.position);
  if (!a.length) return;
  return { x: a.reduce((s, m) => s + m.position!.x, 0) / a.length,
    y: a.reduce((s, m) => s + m.position!.y, 0) / a.length };
}
export function analyzeArmy(state: Snapshot, seat: Seat): UnitAnalysis[] {
  const groups = new Map<string, BoardModel[]>();
  for (const model of state.models ?? []) {
    // Observe grouped models/roster only. An entirely unknown reserve
    // remains unknown and cannot contribute an invented position.
    if (model.owner !== seat) continue;
    const key = unitKey(model.id);
    const rows = groups.get(key) ?? [];
    rows.push(model); groups.set(key, rows);
  }
  const out: UnitAnalysis[] = [];
  for (const [unit, members] of groups) {
    const alive = members.filter(m => m.wounds > 0);
    const rosterUnit = state.armies?.[seat]?.[Number(unit.split('-')[1])];
    const maxWounds = members.reduce((a, m) => a + m.maxWounds, 0);
    const wounds = alive.reduce((a,m) => a + m.wounds, 0);
    const oc = alive.reduce((a,m) => a + (m.battleShocked ? 0 : m.oc), 0);
    const points = rosterUnit?.points ?? null;
    const value = (points ?? maxWounds * 10) * (maxWounds ? wounds / maxWounds : 0);
    const movement = alive.length ? Math.min(...alive.map(m => m.movement)) : 0;
    let rangedPower = 0, meleePower = 0, range = 0, attackLight = 0, attackHeavy = 0;
    let transport = false, support = false, toughness = 0, durability = 0;
    for (const m of alive) {
      const p = profile(state, m), w = profilePowers(p);
      rangedPower += w.ranged; meleePower += w.melee; range = Math.max(range, w.range);
      attackLight += w.light; attackHeavy += w.heavy;
      toughness += p?.toughness ?? 4;
      durability += Math.max(1, m.wounds) * (1 + (7-(p?.save ?? 5))*.1);
      transport ||= !!p?.transport || hasKeyword(m.keywords, 'TRANSPORT');
      support ||= !!p?.rules?.some(r => /aura|leader|healing|repair|synapse|command/i.test(r)) ||
        hasKeyword(m.keywords, 'CHARACTER', 'SYNAPSE');
    }
    const enoughOC = oc >= 2;
    const role: UnitRole = transport ? 'transport' :
      range >= 20 && rangedPower >= Math.max(meleePower*1.05, 1.3) ? 'fire-support' :
      meleePower > rangedPower * 1.5 && meleePower >= 3.5 ? 'assault' :
      movement >= 10 && enoughOC ? 'runner' :
      enoughOC && (durability >= 7 || oc >= 4) ? 'holder' :
      support && meleePower + rangedPower < 4 ? 'support' :
      meleePower > rangedPower * 1.35 && meleePower >= 1.2 ? 'assault' :
      movement >= 8 && oc > 0 ? 'runner' : enoughOC && (points === null || points < 110) ? 'screen' :
      support ? 'support' : meleePower >= rangedPower ? 'assault' : 'fire-support';
    out.push({ unit, owner: seat, name: rosterUnit?.name ?? members[0].unit, role, living: alive.length, initialSize: members.length,
      oc, wounds, maxWounds, points, value, movement, rangedPower, meleePower, range, centre: centre(alive),
      board: alive.some(m => !!m.position), battleShocked: alive.length > 0 && alive.every(m=>m.battleShocked),
      transport, support, attackLight, attackHeavy });
  }
  return out.sort((a,b)=>compareKey(a.unit,b.unit));
}
function objectiveCentre(o: Layout['objectives'][number]) {
  if (o.marker) return o.marker;
  const vertices = objectiveAreas(o).flat();
  return vertices.length ? {x: vertices.reduce((s,p)=>s+p.x,0)/vertices.length, y:vertices.reduce((s,p)=>s+p.y,0)/vertices.length} : {x:30,y:22};
}
function territory(state: Snapshot, objective: Layout['objectives'][number], seat: Seat, p: Point): ObjectivePlan['territory'] {
  const name = objective.name.toLowerCase();
  const defender = state.setup?.defender ?? 1;
  if (/домашняя цель|home objective/i.test(name)) {
    const ideal = /защитник|defender/.test(name) ? defender : /атакующ|attacker/.test(name) ? other(defender) : undefined;
    if (ideal) return ideal === seat ? 'home' : 'enemy';
  }
  // Fallback for a named layout's own deployment area, not a guess at
  // the opposing player's hidden formation.
  const zoneCentre = (zone: Point[] | undefined) => zone?.length ? {
    x: zone.reduce((s,q)=>s+q.x,0)/zone.length,y:zone.reduce((s,q)=>s+q.y,0)/zone.length } : undefined;
  const home = zoneCentre(state.layout?.zones?.[defender === seat ? 'defender' : 'attacker']);
  const enemy = zoneCentre(state.layout?.zones?.[defender === seat ? 'attacker' : 'defender']);
  if (home && dist(home,p) <= 7) return 'home';
  if (enemy && dist(enemy,p) <= 7) return 'enemy';
  return 'forward';
}
function replyThreat(point: Point | undefined, army: UnitAnalysis[]) {
  if (!point) return 0;
  let risk = 0;
  for (const enemy of army) {
    const d = dist(enemy.centre,point);
    if (!enemy.board || d === Infinity) continue;
    // Smooth reachable threat, capped to avoid treating 20 nearby models
    // as damage in excess of their whole target's resources.
    const shooting = clamp(1 - Math.max(0,d - enemy.range) / Math.max(1,enemy.movement + 3),0,1);
    const melee = clamp(1 - Math.max(0,d - enemy.movement - 5) / 7,0,1);
    risk += enemy.rangedPower * shooting + enemy.meleePower * melee;
  }
  return risk;
}
/** The strategy's territory heuristic is for staging only, not mission
 * eligibility. Match the engine's named home objective and the phase-
 * independent restrictions of objectiveMissionActions / cleanseOptions. */
function ownHomeObjective(state:Snapshot,actor:Seat,objective:Layout['objectives'][number]){
  return objective.name.startsWith('Домашняя цель '+(state.setup?.defender===actor?'защитника':'атакующего'));
}
function plannedPrimaryAction(state:Snapshot,actor:Seat,objective:Layout['objectives'][number],index:number){
  const mission=objectiveMissionRule(state,actor);
  if(!mission||ownHomeObjective(state,actor,objective))return;
  const rule=objectiveMissionRules[mission];
  if(state.round<rule.minRound||
    (mission==='Death Trap'&&objectiveAreas(objective).length>0)||
    ((mission==='Vital Link'||sensorMission(mission))&&!objective.name.startsWith('Центральная'))||
    (sensorMission(mission)&&state.firstPlayer&&!state.preBattle&&(state.sensorOperationMarkers?.length??0)<2))return;
  const started=(state.primaryObjectiveActions??[]).filter(entry=>entry.owner===actor&&entry.turn===cpTurn(state));
  if((rule.once&&started.length)||started.some(entry=>entry.objective===index)||
    (rule.token&&rule.token!=='link'&&state.missionObjectiveTokens?.some(token=>
      token.owner===actor&&token.kind===rule.token&&token.objective===index)))return;
  // Control and current unit permission are evaluated separately. A forward
  // objective may be a future capture/deny target before the action is legal.
  return rule.action;
}
function plannedCleanse(state:Snapshot,actor:Seat,objective:Layout['objectives'][number],index:number){
  const mission=state.missions?.players?.[actor];
  if(mission?.mode!=='tactical'||!mission.active.includes('cleanse')||ownHomeObjective(state,actor,objective))return false;
  const used=mission.cleanse?.turn===cpTurn(state)?mission.cleanse.actions:[];
  return !used.some(entry=>entry.objective===index);
}
function objectiveWeights(state: Snapshot, actor: Seat, o: Layout['objectives'][number], index: number, place: ObjectivePlan['territory']) {
  const own = state.missions?.players?.[actor], primary = own?.primary, cards = own?.active ?? [];
  const centre = /центральная|central/i.test(o.name);
  const primaryMax = state.missions?.pack.scoring?.primaryMax ?? 45;
  const primaryRoom = clamp((primaryMax - (state.scores?.[actor]?.primary ?? 0))/5,0,1);
  let weight = place === 'home' ? 2.5 : place === 'enemy' ? 2 : 3.6;
  if (primary === 'Battlefield Dominance' && place === 'home') weight += 1.2;
  if (['Determined Acquisition','Immovable Object','Unstoppable Force','Outmanoeuvre'].includes(primary ?? '') && place === 'home') weight *= .45;
  if (primary === 'Vital Link' && centre) weight += 5;
  if (primary === 'Vital Link' && place === 'enemy' && state.round >= 4) weight += 8;
  if (['Punishment','Inescapable Dominion','Vanguard Operation','Outmanoeuvre','Consecrate'].includes(primary ?? '') && place === 'enemy' && state.round >= 4) weight += 5;
  if (primary === 'Gather Intel' && centre && state.round === 1) weight += 5;
  if (primary === 'Delaying Action' && (centre || /расширения|expansion/i.test(o.name))) weight += 1.8;
  if (primary === 'Triangulation' && state.round === 5) weight += 3;
  weight *= primaryRoom;
  if (cards.includes('a-tempting-target') && index === own?.temptingTarget) weight += 4;
  if (cards.includes('defend-stronghold') && place === 'home') weight += 3;
  if (cards.includes('forward-position') && place !== 'home') weight += 2;
  if (cards.includes('secure-no-man-s-land') && place === 'forward') weight += 3;
  if (cards.includes('burden-of-trust')) weight += 1.8;
  if (cards.includes('cleanse')) weight += 1.2;
  if (cards.includes('centre-ground') && centre) weight += 3.5;
  let action: string | undefined=plannedPrimaryAction(state,actor,o,index);
  if(action)weight+=1.7;
  else if((state.primaryObjectiveActions??[]).some(entry=>entry.owner===actor&&entry.turn===cpTurn(state)&&
      entry.objective===index&&entry.completed===undefined))weight+=1.7; // keep a live action's settlement goal
  if (!action && plannedCleanse(state,actor,o,index)) action = 'Cleanse';
  if (cards.includes('burden-of-trust') && !action) action = 'Guard';
  return {weight, action};
}
function objectivePlans(state: Snapshot, actor: Seat, enemy: UnitAnalysis[], posture: TurnPlan['posture']) {
  const controls = objectiveControlForState(state);
  return (state.layout?.objectives ?? []).map((o,index): ObjectivePlan => {
    const point = objectiveCentre(o), place = territory(state,o,actor,point);
    const {weight,action} = objectiveWeights(state,actor,o,index,place);
    const enemyWeight = objectiveWeights(state,other(actor),o,index,territory(state,o,other(actor),point)).weight;
    const status = state.objectiveState?.[index];
    const control = status?.override ? status.override.controller : status ? status.controller : controls[index]?.controller ?? null;
    const projectedControl = status?.override ? status.override.controller : controls[index]?.controller ?? (status?.secured ?? null);
    const danger = replyThreat(point,enemy);
    const denial = Math.max(0,enemyWeight) * (control === other(actor) ? 1.1 : .75);
    let priority = weight + denial;
    if (posture === 'protect-lead') priority += control === actor ? 3 : -Math.min(2,danger*.2);
    if (posture === 'recover-deficit') priority += control !== actor ? 3.5 : 0;
    const window: ObjectivePlan['window'] = state.round >= 5 ? 'battle-end' : action || state.round === 1 ? 'turn-end' : 'next-command';
    return {objective:index, point, territory:place, control, projectedControl, priority, denial,
      ours:controls[index]?.oc[actor] ?? 0, theirs:controls[index]?.oc[other(actor)] ?? 0, danger, action, window};
  });
}
function unitDistanceToGoal(state: Snapshot, unit: string, index: number, point: Point) {
  const objective = state.layout?.objectives[index];
  const members = (state.models ?? []).filter(m=>unitKey(m.id)===unit&&m.wounds>0&&m.position);
  if (!objective || !members.length) return Infinity;
  const d = Math.min(...members.map(m=>distanceToObjective(m,objective)));
  return Number.isFinite(d) ? d : Math.min(...members.map(m=>dist(m.position!,point)));
}
function objectiveSuitability(state: Snapshot, unit: UnitAnalysis, objective: ObjectivePlan) {
  if (!unit.living || unit.battleShocked || unit.oc === 0) return -Infinity;
  const gap = unitDistanceToGoal(state,unit.unit,objective.objective,objective.point);
  const deployable = !state.firstPlayer && !unit.board;
  // Reserves can be assigned goals, but never claim guaranteed arrival.
  const travel = deployable ? 1.2 : unit.board ? Math.max(0,gap-2.5)/Math.max(1,unit.movement) : 3;
  const contest = clamp((unit.oc - objective.theirs)/Math.max(2,objective.theirs+1),-1.5,1.5);
  const roleBonus = unit.role === 'holder' ? 1.2 : unit.role==='runner'?1 : unit.role==='screen'?.6 : unit.role==='fire-support'?-0.8:0;
  const priceRisk = Math.max(0,objective.danger - unit.wounds*.35) * (unit.value/Math.max(1,unit.wounds)) * .025;
  return 2*contest + Math.log1p(unit.oc) + roleBonus + (!deployable&&gap<=3?.9:0) - travel - priceRisk +
    (objective.action && unit.role !== 'fire-support' ? .5 : 0);
}
function enemyFocus(state: Snapshot, enemy: UnitAnalysis[], plan: ObjectivePlan[], seat: Seat) {
  const cards=state.missions?.players?.[seat]?.active??[];
  const targets = enemy.filter(u=>u.living&&u.board).map(unit=>{
    const marker = Math.max(0,...plan.map(o=> Math.max(0,1-dist(unit.centre,o.point)/7)*o.priority));
    return {id:unit.unit, rank: marker + unit.oc*.45 + unit.rangedPower*.5 + unit.meleePower*.4 +
      (unit.support?1.5:0) + (cards.includes('bring-it-down')&&unit.maxWounds>=10?3:0) +
      (cards.includes('assassination')&&unit.support?2:0) + (unit.wounds/unit.maxWounds<.35?2:0)};
  });
  return targets.sort((a,b)=>b.rank-a.rank||compareKey(a.id,b.id)).map(e=>e.id);
}
type GoalEdge={u:UnitAnalysis;rank:number;oc:number;inRange:boolean;feasibility:'occupant'|'normal-lower-bound'|'conditional-advance'};
type CoverageChoice={edges:GoalEdge[];value:number};
/** Bounded disclosed-training candidate. Straight-line reach is a lower
 * bound, not a legal route; an Advance edge is conditional, not guaranteed.
 * Exact objective range/observed controller use the existing engine helpers. */
function goalEdges(state:Snapshot,seat:Seat,own:UnitAnalysis[],o:ObjectivePlan,shootingNow:boolean,
  canStartAction:(unit:string,o:ObjectivePlan)=>boolean):GoalEdge[] {
  const objective=state.layout?.objectives[o.objective];if(!objective)return [];
  const actionAvailable=shootingNow&&!!o.action&&o.projectedControl===seat&&o.action!=='Guard';
  return own.flatMap(u=>{
    if(!u.living||!u.board||u.battleShocked)return [];
    const ms=(state.models??[]).filter(m=>m.owner===seat&&unitKey(m.id)===u.unit&&m.wounds>0&&m.position);
    if(!ms.length)return [];
    const present=ms.some(m=>modelInObjectiveRange(m,objective));
    const actionLegal=actionAvailable&&canStartAction(u.unit,o);
    if(!u.oc&&!actionLegal)return [];
    const gap=present?0:Math.max(0,unitDistanceToGoal(state,u.unit,o.objective,o.point)-(objectiveAreas(objective).length?0:3));
    if(!Number.isFinite(gap))return [];
    // Later phases have no ordinary move opportunity; an already moved unit
    // or arrival-blocked unit cannot be promised another normal move.
    const moved=state.phase===1&&(state.normalMoveCompleted?.[u.unit]===movementPhaseKey(state)||
      ms.some(m=>m.movedOnTurn===cpTurn(state))||arrivalBlocksMovement(state,u.unit));
    const normal=state.phase<=1&&!moved?Math.max(0,Math.min(...ms.map(m=>movementCharacteristic(state,m,true)-
      (state.phase===1?movementSpent(m,movementPhaseKey(state)):0)))):0;
    const advance=state.phase===1?advanceFor(state,u.unit):undefined;
    const available=normal+(typeof advance==='number'&&!moved?advance:0);
    let feasibility:GoalEdge['feasibility']|undefined=present?'occupant':available>0&&gap<=available+1e-7?'normal-lower-bound':undefined;
    // A runner can stage with an as-yet-unrolled Advance, but don't send
    // combat units to a speculative distant objective just to fill a slot.
    if(!feasibility&&normal>0&&advance===undefined&&(u.role==='runner'||u.role==='holder'||u.role==='screen')&&gap<=normal+6+1e-7)
      feasibility='conditional-advance';
    if(!feasibility)return [];
    const oc=present?ms.filter(m=>modelInObjectiveRange(m,objective)&&!m.battleShocked).reduce((n,m)=>n+m.oc,0):u.oc;
    const rank=objectiveSuitability(state,u,o);
    const combatCost=(u.role==='fire-support'||u.role==='assault')?Math.min(2,(u.rangedPower+u.meleePower)*.12):0;
    return [{u,oc,inRange:present,feasibility,rank:(Number.isFinite(rank)?rank:0)+(present?1.8:0)-combatCost-
      (feasibility==='conditional-advance'?1.3:0)+(actionLegal?4:0)}];
  }).sort((a,b)=>b.rank-a.rank||compareKey(a.u.unit,b.u.unit));
}
function coverageOptions(o:ObjectivePlan,edges:GoalEdge[],seat:Seat,actionNeeded:boolean,canStartAction:(unit:string,o:ObjectivePlan)=>boolean):CoverageChoice[]{
  const threshold=o.projectedControl===other(seat)&&!o.action?Math.max(1,o.theirs):o.theirs+1;
  const eligible=(set:GoalEdge[])=>set.reduce((n,e)=>n+e.oc,0)>=threshold||
    (actionNeeded&&o.projectedControl===seat&&set.some(e=>canStartAction(e.u.unit,o)));
  const actionOk=(set:GoalEdge[])=>!actionNeeded||set.some(e=>canStartAction(e.u.unit,o));
  const options:CoverageChoice[]=[];
  // Cap the pairing shortlist; this is a cheap assignment policy, not a
  // combinatorial engine search. Current occupants rank highly.
  const head=edges.slice(0,8);
  for(const e of edges)if(eligible([e])&&actionOk([e]))options.push({edges:[e],value:e.rank});
  // A contested held marker may require two real holders. No fake summing
  // of a unit allocated to another goal.
  for(let i=0;i<head.length;i++)for(let j=i+1;j<head.length;j++){
    const pair=[head[i],head[j]];
    if(eligible(pair)&&actionOk(pair)&&!pair.some(e=>eligible([e])&&actionOk([e])))
      options.push({edges:pair,value:(head[i].rank+head[j].rank)/2-1.2});
  }
  return options.sort((a,b)=>b.value-a.value||a.edges.length-b.edges.length||
    compareKey(a.edges.map(e=>e.u.unit).join(','),b.edges.map(e=>e.u.unit).join(',')));
}
function meaningfulCombat(state:Snapshot,u:UnitAnalysis,enemy:UnitAnalysis[]){
  if(!u.board||!u.living||!['assault','fire-support'].includes(u.role))return -Infinity;
  const foes=enemy.filter(e=>e.board&&e.living&&e.centre);
  const nearest=Math.min(...foes.map(e=>dist(u.centre,e.centre)));
  if(!Number.isFinite(nearest))return -Infinity;
  const reach=Math.max(u.range,u.movement+12)+u.movement;
  if(nearest>reach+5)return -Infinity;
  const current=attackOpportunity(state,u.owner,u.unit).value;
  return u.rangedPower+u.meleePower+current*.6-Math.max(0,nearest-reach)*.2;
}
function roleAwareCoverage(state:Snapshot,seat:Seat,own:UnitAnalysis[],enemy:UnitAnalysis[],goals:ObjectivePlan[],
  margin:number,shootingNow:boolean,canStartAction:(unit:string,o:ObjectivePlan)=>boolean){
  const useful=goals.filter(o=>o.priority>.1),primary=state.missions?.players?.[seat]?.primary,active=state.missions?.players?.[seat]?.active??[];
  const options=new Map<number,CoverageChoice[]>();
  for(const o of useful){
    const edges=goalEdges(state,seat,own,o,shootingNow,canStartAction);
    const actionNeeded=shootingNow&&!!o.action&&o.action!=='Guard'&&o.projectedControl===seat&&edges.some(e=>canStartAction(e.u.unit,o));
    options.set(o.objective,coverageOptions(o,edges,seat,actionNeeded,canStartAction));
  }
  const possible=useful.filter(o=>options.get(o.objective)!.length>0);
  const essential=new Set<number>();
  // Existing own controllers with actual friendly OC must not be silently
  // vacated. No body assigned to empty sticky markers solely to claim them.
  for(const o of possible)if(o.projectedControl===seat&&o.ours>0)essential.add(o.objective);
  // Do not force a retreat to an *uncontrolled* home on a generic
  // count-of-markers primary when a real forward opportunity exists. A
  // controlled/scoring home or explicit Defend Stronghold is different.
  const reachableForward=possible.some(o=>o.territory==='forward'&&options.get(o.objective)!.some(c=>c.edges.every(e=>e.feasibility!=='conditional-advance')));
  const home=possible.filter(o=>o.territory==='home'&&(active.includes('defend-stronghold')||o.projectedControl===seat||
    primary==='Battlefield Dominance'&&!reachableForward));
  for(const o of home)if(!(o.projectedControl===seat&&o.ours===0))essential.add(o.objective);
  // Keep one high-priority public mission objective opportunistically; the
  // shooting phase additionally protects every real legal action window.
  const mission=possible.filter(o=>o.action&&o.action!=='Guard'&&(!shootingNow||options.get(o.objective)!.some(c=>c.edges.some(e=>canStartAction(e.u.unit,o)))))
    .sort((a,b)=>b.priority-a.priority||a.objective-b.objective);
  if(shootingNow)for(const o of mission)essential.add(o.objective);
  else if(mission.length)essential.add(mission[0].objective);
  // Meet a meaningful forward primary/secondary opportunity rather than
  // assigning all positive-weight empty objectives. Opponent-controlled
  // contested edges require enough OC to at least deny.
  if(!possible.some(o=>o.territory==='forward'&&essential.has(o.objective))){
    const forwardPool=possible.filter(o=>o.territory==='forward'&&o.projectedControl!==seat);
    const normal=forwardPool.filter(o=>options.get(o.objective)!.some(c=>c.edges.every(e=>e.feasibility!=='conditional-advance')));
    const forward=(normal.length?normal:forwardPool).sort((a,b)=>
      b.priority-a.priority||options.get(b.objective)![0].value-options.get(a.objective)![0].value||a.objective-b.objective)[0];
    if(forward)essential.add(forward.objective);
  }
  const required=possible.filter(o=>essential.has(o.objective)).sort((a,b)=>{
    const order=(o:ObjectivePlan)=>shootingNow&&o.action&&o.action!=='Guard'?0:o.territory==='home'?1:o.projectedControl===seat?2:3;
    return order(a)-order(b)||options.get(a.objective)!.length-options.get(b.objective)!.length||b.priority-a.priority||a.objective-b.objective;
  });
  function allocate(reserved?:string){
    const used=new Set<string>(),map=new Map<number,GoalEdge[]>();
    const legal=(choice:CoverageChoice)=>choice.edges.every(e=>e.u.unit!==reserved&&!used.has(e.u.unit));
    for(let n=0;n<required.length;n++){
      const o=required[n],availableChoices=options.get(o.objective)!.filter(legal);
      const reliable=availableChoices.filter(c=>c.edges.every(e=>e.feasibility!=='conditional-advance'));
      const choices=reliable.length?reliable:availableChoices;
      // Preserve scarce alternatives for other required goals, especially a
      // fast runner that is the only lower-bound forward choice.
      const penalty=(choice:CoverageChoice)=>required.slice(n+1).reduce((sum,g)=>{
        const available=options.get(g.objective)!.filter(legal);
        return sum+(available.length&&!available.some(c=>c.edges.every(e=>!choice.edges.some(x=>x.u.unit===e.u.unit)))?8:0);
      },0);
      const chosen=choices.sort((a,b)=>(b.value-penalty(b))-(a.value-penalty(a))||compareKey(a.edges[0].u.unit,b.edges[0].u.unit))[0];
      if(!chosen)continue;
      map.set(o.objective,chosen.edges);chosen.edges.forEach(e=>used.add(e.u.unit));
    }
    return {map,used};
  }
  const initial=allocate();let allocation=initial,reserved:string|undefined;
  // Never reserve a combat unit at the expense of attainable essential
  // coverage. Late trailing turns release the experimental reservation.
  if(!(state.round>=4&&margin<0)&&own.filter(u=>u.board&&u.living).length>=2){
    const combat=own.map(u=>({u,score:meaningfulCombat(state,u,enemy)})).filter(x=>Number.isFinite(x.score)).sort((a,b)=>b.score-a.score||compareKey(a.u.unit,b.u.unit));
    for(const {u} of combat){
      const attempt=allocate(u.unit);
      if(required.every(o=>{
        const before=initial.map.get(o.objective),after=attempt.map.get(o.objective);
        return !before||!!after&&(!before.every(e=>e.feasibility!=='conditional-advance')||
          after.every(e=>e.feasibility!=='conditional-advance'));
      })){
        reserved=u.unit;allocation=attempt;break;
      }
    }
  }
  // Optional goals only get useful reachable units not already needed for
  // a required task or the combat reserve. A distant speculative objective
  // is not a mandatory current-turn task.
  for(const o of possible.filter(o=>!allocation.map.has(o.objective)).sort((a,b)=>b.priority-a.priority||a.objective-b.objective)){
    const choice=options.get(o.objective)!.find(c=>c.edges.every(e=>e.u.unit!==reserved&&!allocation.used.has(e.u.unit))&&
      c.edges.every(e=>e.feasibility!=='conditional-advance'||state.round>=4&&margin<0));
    if(!choice)continue;
    allocation.map.set(o.objective,choice.edges);choice.edges.forEach(e=>allocation.used.add(e.u.unit));
  }
  return {map:allocation.map,essential,reserved};
}
function combatStagingTarget(state:Snapshot,u:UnitAnalysis,enemy:UnitAnalysis[],focus:string[]){
  const foes=focus.map(k=>enemy.find(e=>e.unit===k&&e.board&&e.living&&e.centre)).filter((e):e is UnitAnalysis=>!!e);
  if(!u.centre||!foes.length)return {};
  const own=(state.models??[]).filter(m=>m.owner===u.owner&&unitKey(m.id)===u.unit&&m.wounds>0&&m.position);
  const hasLane=(e:UnitAnalysis)=>own.some(m=>(profile(state,m)?.weapons??[]).some(w=>w.range!==null&&
    (state.models??[]).some(t=>t.owner!==u.owner&&unitKey(t.id)===e.unit&&t.wounds>0&&t.position&&baseDistance(m,t)<=w.range!&&visibleToShooter(state,m,t))));
  const chosen=u.role==='fire-support'?(foes.find(hasLane)??foes[0]):foes.slice().sort((a,b)=>
    (dist(u.centre,a.centre)-dist(u.centre,b.centre))*.12+focus.indexOf(a.unit)-focus.indexOf(b.unit))[0];
  if(u.role==='fire-support'&&hasLane(chosen))return {point:u.centre,unit:chosen.unit,explanation:'maintain observed firing lane'};
  const d=dist(u.centre,chosen.centre),desired=u.role==='fire-support'?Math.max(5,u.range*.65):6;
  const t=d>desired?Math.max(.05,(d-desired)/d):0;
  return {point:{x:u.centre.x+(chosen.centre!.x-u.centre.x)*t,y:u.centre.y+(chosen.centre!.y-u.centre.y)*t},unit:chosen.unit,
    explanation:u.role==='fire-support'?'stage toward potential firing lane':'stage outside enemy engagement toward charge'};
}
export function buildTurnPlan(state: Snapshot, seat: Seat, previous?: TurnPlan, style: StrategyStyle = 'balanced', allocation:RoleAllocationMode='legacy'): TurnPlan {
  const own = analyzeArmy(state,seat), enemy=analyzeArmy(state,other(seat));
  const ours = totalVP(state, seat), theirs=totalVP(state,other(seat)), margin=ours-theirs;
  const posture: TurnPlan['posture'] = state.round >= 4 && margin >= 4 ? 'protect-lead' :
    state.round >= 4 && margin <= -4 ? 'recover-deficit' : style==='defensive' ? 'protect-lead' :
    style==='aggressive'||style==='assault' ? 'recover-deficit' : 'contest';
  const objectives=objectivePlans(state,seat,enemy,posture);
  const focusTargets=enemyFocus(state,enemy,objectives,seat);
  const assignments: UnitAssignment[]=[];
  const used = new Set<string>();
  const sorted=objectives.slice().sort((a,b)=>b.priority-a.priority||a.objective-b.objective);
  const shootingNow=state.firstPlayer&&state.active===seat&&state.phase===2&&!state.pending&&!state.preBattle;
  const primaryNow=shootingNow?objectiveMissionActions(state,seat):[];
  const cleanseNow=shootingNow?new Map(own.map(u=>[u.unit,cleanseOptions(state,seat,u.unit)])) :new Map<string,number[]>();
  const canStartAction=(unit:string,o:ObjectivePlan)=>!shootingNow||
    o.action==='Guard'||(o.action==='Cleanse'?(cleanseNow.get(unit)?.includes(o.objective)??false):
      primaryNow.some(entry=>entry.unit===unit&&entry.objective===o.objective&&entry.name===o.action));
  const roleAware=allocation==='role-aware-candidate'&&state.firstPlayer&&!state.preBattle&&state.active===seat?
    roleAwareCoverage(state,seat,own,enemy,objectives,margin,!!shootingNow,canStartAction):undefined;
  for (const o of sorted) {
    if (o.priority <= .1) continue;
    const planned=roleAware?.map.get(o.objective);
    if(roleAware&&!planned?.length)continue;
    const ranks=own.filter(u=>!used.has(u.unit)).map(u=>({u,rank:objectiveSuitability(state,u,o)}))
      .filter(x=>Number.isFinite(x.rank)).sort((a,b)=>b.rank-a.rank||compareKey(a.u.unit,b.u.unit));
    // A prior competent holder remains assigned if still alive and near
    // the goal. Re-plan (including selecting the prior backup) on loss.
    // During the action phase the engine knows which units may actually
    // act. Prefer one if there are alternatives, rather than asking an
    // already-fired/shocked/out-of-range holder to perform an impossible task.
    const actionRanks=shootingNow&&o.action&&o.projectedControl===seat?ranks.filter(r=>canStartAction(r.u.unit,o)):[];
    const choices=actionRanks.length?actionRanks:ranks;
    const old = previous?.seat === seat ? previous.assignments.find(a=>a.objective===o.objective && a.task !=='screen') : undefined;
    const incumbent = old && choices.find(r=>r.u.unit===old.unit);
    const chosen = incumbent && unitDistanceToGoal(state,incumbent.u.unit,o.objective,o.point)<=3 &&
      incumbent.rank >= (choices[0]?.rank ?? -Infinity)-2 ? incumbent : choices[0];
    if (!chosen&&!planned?.length) continue;
    const selections=planned??[{u:chosen!.u}];
    for(const item of selections){
    const candidate=item.u;
    used.add(candidate.unit);
    let task: UnitTask = o.projectedControl === seat ? 'hold' : o.control === other(seat) ? 'deny' : 'capture';
    if (o.action && o.projectedControl===seat && canStartAction(candidate.unit,o)) task='mission';
    const opponentHolder = enemy.filter(e=>e.living&&e.board&&e.centre&&dist(e.centre,o.point)<=6)
      .sort((a,b)=>b.oc-a.oc||compareKey(a.unit,b.unit))[0];
    assignments.push({unit:candidate.unit,role:candidate.role,task,objective:o.objective,target:o.point,
      targetUnit:opponentHolder?.unit,priority:o.priority,deadline:{round:o.window==='next-command'?Math.min(5,state.round+1):state.round,
        phase:o.window==='next-command'?0:4,window:o.window},
      replacements: ranks.filter(r=>r.u.unit!==candidate.unit).slice(0,3).map(r=>r.u.unit),
      ...(roleAware?{coverageEssential:roleAware.essential.has(o.objective),feasibility:(item as GoalEdge).feasibility}:{}),
      explanation: `${task}: ${o.territory} objective; OC ${o.ours}:${o.theirs}, ${o.window}${o.action?(task==='mission'?' / ':' / strategic goal: ')+o.action:''}` });
    }
  }
  const ownHolders=assignments.filter(a=>a.objective!==undefined).sort((a,b)=>b.priority-a.priority);
  for (const unit of own.filter(u=>u.living&&!used.has(u.unit))) {
    const primaryTarget=enemy.find(e=>e.unit===focusTargets[0]);
    const holding=ownHolders[0];
    const reserved=roleAware?.reserved===unit.unit;
    const chooseTask: UnitTask = unit.role==='transport'?'deliver':unit.role==='support'?'support':
      unit.role==='fire-support'?'fire-support':unit.role==='screen'||(posture==='protect-lead'&&holding&&!reserved)?'screen':'engage';
    let target = ['screen','support','deliver'].includes(chooseTask) && holding ? holding.target : primaryTarget?.centre ?? holding?.target;
    // Screen just ahead of the high-value holder, rather than piling all
    // the units directly on a marker.
    if (chooseTask==='screen' && holding?.target && primaryTarget?.centre) {
      const a=holding.target,b=primaryTarget.centre,d=dist(a,b);
      if (d>0) target={x:a.x+(b.x-a.x)*Math.min(1,4/d),y:a.y+(b.y-a.y)*Math.min(1,4/d)};
    }
    const staging=roleAware&&(chooseTask==='engage'||chooseTask==='fire-support')?combatStagingTarget(state,unit,enemy,focusTargets):undefined;
    if(staging?.point)target=staging.point;
    assignments.push({unit:unit.unit,role:unit.role,task:chooseTask,target,targetUnit:staging?.unit??primaryTarget?.unit,
      priority:holdPriority(holding?.priority,chooseTask),deadline:{round:state.round,phase:4,window:'turn-end'},
      replacements:[],...(reserved?{combatReserved:true}:{}),explanation:staging?.explanation?(reserved?'combat reserve: ':'')+staging.explanation:`${chooseTask} in support of ${holding?.unit??primaryTarget?.unit??'army'}`});
  }
  const estimate=margin+objectives.reduce((sum,o)=>sum+o.priority*(o.projectedControl===seat?1:o.projectedControl===other(seat)?-1:0),0);
  return { seat,round:state.round,phase:state.phase,style,posture,primary:state.missions?.players?.[seat]?.primary,
    secondaries:[...(state.missions?.players?.[seat]?.active??[])],score:{ours,theirs,margin,estimate},
    objectives,own,enemy,assignments:assignments.sort((a,b)=>b.priority-a.priority||compareKey(a.unit,b.unit)),focusTargets,detachments:{own:[...(state.rosterDetachments?.[seat]??[])],enemy:[...(state.rosterDetachments?.[other(seat)]??[])]},
    resources:{cp:state.scores?.[seat]?.cp??0,reserveCP:state.round<5?1:0,reserveReason:state.round<5?'reaction or decisive reroll at next VP window':'no later turn; spend only for decisive score'} };
}
function holdPriority(n: number | undefined, task: UnitTask) { return Math.max(1,(n??4)*(['support','screen'].includes(task)?.55:.72)); }

/**
 * Experimental generation-only agenda. Do not modify the legacy TurnPlan,
 * its assignments, features, or score. An intent is a public hypothesis
 * about a particular unit/weapon/target, NOT an attack declaration, hit,
 * successful charge, proof of a legal future route, or reserved role.
 */
export type CombatIntentFeasibility = 'observed-range-los' | 'charge-target-lower-bound' |
  'own-move-lower-bound' | 'later-own-move-lower-bound' | 'unavailable';
export interface SoftCombatTarget {
  targetUnit: string;
  sourceModel: string;
  targetModel: string;
  weapon: number;
  kind: 'ranged' | 'charge';
  printedRange: number | null;
  feasibility: CombatIntentFeasibility;
}
export interface SoftCombatIntent {
  unit: string;
  assignedTask?: UnitTask;
  assignedObjective?: number;
  deadline?: UnitAssignment['deadline'];
  /** Legacy suggested replacements are NOT reservations or proven routes. */
  suggestedReplacements: string[];
  /** Actual public occupied controls, not a prediction of phase-end points. */
  heldObjectives: number[];
  targets: SoftCombatTarget[];
}
export const SOFT_COMBAT_TARGETS_PER_UNIT = 2;
/** Input must be the current player's observation, just as buildTurnPlan.
 * At most six enemy units, three source models and two target models per
 * target are sampled. No engine probes, random outcome or new score term.
 * Feasibility tags are geometric lower bounds; terrain, subsequent
 * movement/reactions and phase permissions can invalidate them.
 */
export function buildSoftCombatIntents(state: Snapshot, seat: Seat, plan: TurnPlan, stopped:()=>boolean=()=>false): SoftCombatIntent[] {
  if(!state.firstPlayer||state.preBattle||state.finished||state.finalScoring||state.pending||
    state.active!==seat||state.phase!==1||plan.seat!==seat||plan.round!==state.round)return [];
  const models=(state.models??[]).filter(m=>m.position&&m.wounds>0);
  const enemies=plan.focusTargets.filter(key=>models.some(m=>m.owner!==seat&&unitKey(m.id)===key));
  const orders=new Map(enemies.map((id,i)=>[id,i]));
  const controls=objectiveControlForState(state);
  const feasibilityRank:Record<CombatIntentFeasibility,number>={
    'observed-range-los':3,'charge-target-lower-bound':3,'own-move-lower-bound':2,
    'later-own-move-lower-bound':1,'unavailable':0
  };
  return plan.own.filter(u=>u.living&&u.board).flatMap(u=>{
    if(stopped())return [];
    const assignment=plan.assignments.find(a=>a.unit===u.unit);
    const members=models.filter(m=>m.owner===seat&&unitKey(m.id)===u.unit);
    const moved=state.normalMoveCompleted?.[u.unit]===movementPhaseKey(state)||
      members.some(m=>movementSpent(m,movementPhaseKey(state))>0||m.movedOnTurn===cpTurn(state))||
      arrivalBlocksMovement(state,u.unit);
    const advance=advanceFor(state,u.unit);
    const normal=members.length?Math.max(0,Math.min(...members.map(m=>movementCharacteristic(state,m,true)))):0;
    const move=moved?0:normal+(typeof advance==='number'?advance:0);
    const hasFallenBack=!!fallBackFor(state,u.unit);
    const inCombat=members.some(m=>inMeleeRange(m,models));
    const noCurrentCharge=hasFallenBack||inCombat||transportDisembarkBlocksCharge(state,u.unit)||
      (!!advance&&!canChargeAfterAdvance(state,seat,members,true));
    const currentTargets=!noCurrentCharge?eligibleChargeTargets(state,seat,members,12):new Map();
    const heldObjectives=(state.layout?.objectives??[]).flatMap((o,i)=>
      controls[i]?.controller===seat&&members.some(m=>!m.battleShocked&&m.oc>0&&modelInObjectiveRange(m,o))?[i]:[]);
    const focus=[...new Set([...(assignment?.targetUnit&&enemies.includes(assignment.targetUnit)?[assignment.targetUnit]:[]),...enemies])].slice(0,6);
    const possible:{hint:SoftCombatTarget;rank:number}[]=[];
    for(const targetUnit of focus){
      if(stopped())break;
      const targets=models.filter(m=>m.owner!==seat&&unitKey(m.id)===targetUnit);
      const bestMode=new Map<SoftCombatTarget['kind'],{hint:SoftCombatTarget;rank:number}>();
      for(const source of members.slice(0,3)){
        if(stopped())break;
        const p=profile(state,source);if(!p)continue;
        const sourceTargets=targets.slice().sort((a,b)=>baseDistance(source,a)-baseDistance(source,b)||compareKey(a.id,b.id)).slice(0,2);
        for(const target of sourceTargets){
          if(stopped())break;
          const tp=profile(state,target),distance=baseDistance(source,target);
          for(const [weapon,w] of (p.weapons??[]).entries()){
            if(!w.count)continue;
            const kind=w.range===null?'charge':'ranged';
            if(kind==='charge'?!supportsAutomaticMelee(w)||hasKeyword(target.keywords,'AIRCRAFT')&&!members.some(m=>hasKeyword(m.keywords,'FLY')):!supportsAutomaticShooting(w))continue;
            const limit=w.range??12;
            const gap=kind==='charge'?chargeDistance([source],[target]):distance;
            const currentPermission=kind==='charge'?!noCurrentCharge:
              !inCombat&&!timedShootingBan(state,u.unit)&&state.lastRangedAttackTurn?.[u.unit]!==cpTurn(state)&&
              (!hasFallenBack||canShootAfterRetreat(state,source))&&
              (!advance||contains(w.keywords,'assault')||canShootAfterRetreat(state,source));
            let feasibility:CombatIntentFeasibility='unavailable';
            if(currentPermission&&kind==='charge'&&currentTargets.has(targetUnit))feasibility='charge-target-lower-bound';
            else if(currentPermission&&kind==='ranged'&&gap<=limit+1e-7&&visibleToShooter(state,source,target))feasibility='observed-range-los';
            else if(currentPermission&&move>0&&gap<=limit+move+1e-7)feasibility='own-move-lower-bound';
            else if(state.round<5&&move>0&&gap<=limit+move+normal+1e-7)feasibility='later-own-move-lower-bound';
            // Print-profile effectiveness and public target priority only
            // choose which *proposals to attempt*, not how to rank an action.
            const strength=expectedWeapon(w,tp?.toughness??4,tp?.save??5,tp?.invulnerable,target.maxWounds);
            if(!(strength>0)||!feasibilityRank[feasibility])continue;
            const rank=2*feasibilityRank[feasibility]+Math.min(4,strength)-
              (orders.get(targetUnit)??0)*.35+(assignment?.targetUnit===targetUnit ? .25 : 0);
            const hint:SoftCombatTarget={targetUnit,sourceModel:source.id,targetModel:target.id,weapon,kind,
              printedRange:w.range,feasibility};
            const prior=bestMode.get(kind);
            if(!prior||rank>prior.rank)bestMode.set(kind,{hint,rank});
          }
        }
      }
      possible.push(...bestMode.values());
    }
    possible.sort((a,b)=>b.rank-a.rank||compareKey(a.hint.targetUnit,b.hint.targetUnit)||
      compareKey(a.hint.kind,b.hint.kind)||compareKey(a.hint.sourceModel,b.hint.sourceModel)||a.hint.weapon-b.hint.weapon);
    // Sample a different target or combat mode when available, not two
    // alternative weapon profiles from the same source/target/mode.
    return {unit:u.unit,assignedTask:assignment?.task,assignedObjective:assignment?.objective,
      ...(assignment?{deadline:{...assignment.deadline}}:{}),suggestedReplacements:[...(assignment?.replacements??[])],
      heldObjectives,targets:possible.slice(0,SOFT_COMBAT_TARGETS_PER_UNIT).map(x=>x.hint)};
  });
}

export interface PositionFeatures { margin: number; objectives: number; resources: number; cp: number; threat: number; mission: number; staging: number; }
function positionFeaturePosture(state:Snapshot,margin:number):TurnPlan['posture']{
  return state.round>=4&&margin>=4?'protect-lead':state.round>=4&&margin<=-4?'recover-deficit':'contest';
}
export function positionFeatures(state: Snapshot, seat: Seat, style: StrategyStyle = 'balanced'): PositionFeatures {
  const own=analyzeArmy(state,seat), enemy=analyzeArmy(state,other(seat));
  const margin = totalVP(state,seat)-totalVP(state,other(seat));
  const goals=objectivePlans(state,seat,enemy,positionFeaturePosture(state,margin));
  return positionFeaturesFromAnalysis(state,seat,margin,own,enemy,goals);
}
/** Compute both from this one immutable public snapshot. These analysis
 * objects belong only to the newly built plan and are read, never changed.
 * A plan whose tactical posture differs from feature posture cannot reuse
 * its objectives; retain the full existing feature computation in that case.
 * Caller-supplied plans are deliberately not accepted by this function. */
export function buildTurnPlanAndPositionFeatures(state:Snapshot,seat:Seat,style:StrategyStyle,allocation:RoleAllocationMode='legacy'){
  const plan=buildTurnPlan(state,seat,undefined,style,allocation);
  const features=plan.posture===positionFeaturePosture(state,plan.score.margin)
    ? positionFeaturesFromAnalysis(state,seat,plan.score.margin,plan.own,plan.enemy,plan.objectives)
    : positionFeatures(state,seat,style);
  return {plan,features};
}
function positionFeaturesFromAnalysis(state:Snapshot,seat:Seat,margin:number,own:UnitAnalysis[],enemy:UnitAnalysis[],goals:ObjectivePlan[]):PositionFeatures{
  const objectives=goals.reduce((sum,g)=>{
    const ours=g.projectedControl===seat?1:g.projectedControl===other(seat)?-1:0;
    const excess=clamp((g.ours-g.theirs)/Math.max(2,g.ours+g.theirs),-1,1);
    return sum+g.priority*(ours*.8+excess*.2);
  },0);
  const resources=(own.reduce((s,u)=>s+u.value,0)-enemy.reduce((s,u)=>s+u.value,0))/100;
  const cp=(state.scores?.[seat]?.cp??0)-(state.scores?.[other(seat)]?.cp??0);
  const threat = own.reduce((s,u)=>s+(u.board ? Math.min(u.wounds,replyThreat(u.centre,enemy)) * Math.min(2,u.value/Math.max(1,u.wounds)/15) : 0),0)
    - enemy.reduce((s,u)=>s+(u.board?Math.min(u.wounds,replyThreat(u.centre,own))*Math.min(2,u.value/Math.max(1,u.wounds)/15):0),0);
  const tokens=(state.missionObjectiveTokens??[]).reduce((s,t)=>s+(t.owner===seat?1:-1),0);
  const actions=(state.primaryObjectiveActions??[]).reduce((s,a)=>s+(a.owner===seat?1:-1)*(a.completed?1:.25),0);
  const pendingMissions=goals.reduce((s,g)=>s+(g.action&&g.projectedControl===seat?.5:0),0);
  // Staging is rewarded only for a finite, meaningful objective in reach;
  // current holder gets little bonus for moving away from its own task.
  const stage=(army: UnitAnalysis[],opp: Seat)=>army.filter(u=>u.centre&&u.oc>0).reduce((sum,u)=>{
    const close=goals.filter(g=>g.projectedControl!==opp).map(g=>clamp(1-dist(u.centre,g.point)/Math.max(6,u.movement*2),0,1));
    return sum+Math.max(0,...close)*Math.min(2,u.oc*.3);
  },0);
  return {margin,objectives,resources,cp,threat,mission:tokens+actions+pendingMissions,staging:stage(own,seat)-stage(enemy,other(seat))};
}
export function scorePosition(state: Snapshot, seat: Seat, style: StrategyStyle = 'balanced') {
  return scoreFromFeatures(state,positionFeatures(state,seat,style),style);
}
export function scoreFromFeatures(state: Snapshot, f: PositionFeatures, style: StrategyStyle='balanced') {
  // The game outcome dominates, not remaining army points. Only finish
  // status from the engine is authoritative.
  if (state.finished) return (f.margin>0?10000:f.margin<0?-10000:0)+f.margin;
  const late=state.round>=4;
  const protect=late&&f.margin>=4||style==='defensive';
  const missionWeight=style==='missions'?1.8:late?1.5:1.1;
  const resourceWeight=style==='aggressive'||style==='assault'||style==='shooting'?1.6:late?.5:.95;
  return f.margin*7+f.objectives*missionWeight+f.resources*resourceWeight+f.cp*(late?.28:style==='defensive'?1:.7)-
    f.threat*(protect?.22:style==='aggressive'?.055:.12)+f.mission*(late?3:1.8)+f.staging*.45;
}
function predictedShot(before:Snapshot, action:Action, seat:Seat, plan?:TurnPlan) {
  if (action.type!=='proposeShot' && action.type!=='rollMeleeAttacks') return 0;
  const attacker=before.models?.find(m=>m.id===action.attacker&&m.owner===seat);
  const target=before.models?.find(m=>(m.id===action.target||unitKey(m.id)===action.target)&&m.owner!==seat&&m.wounds>0);
  if (!attacker || !target) return 0;
  const a=profile(before,attacker), t=profile(before,target), weapon=a?.weapons?.[action.weapon];
  if (!weapon) return 0;
  const targetMembers=before.models?.filter(m=>unitKey(m.id)===unitKey(target.id)&&m.owner!==seat&&m.wounds>0)??[];
  const hp=targetMembers.reduce((sum,m)=>sum+m.wounds,0);
  const damage=Math.min(hp,expectedWeapon(weapon,t?.toughness??4,t?.save??5,t?.invulnerable,target.maxWounds,
    action.type==='proposeShot'?action.weaponCount:undefined));
  const activeCard = before.missions?.players?.[seat]?.active??[];
  const focus=plan?.focusTargets?.indexOf(unitKey(target.id))??-1;
  const targetOnGoal=before.layout?.objectives.some(o=>distanceToObjective(target,o)<=3)??false;
  return damage * (.55 + (targetOnGoal?.5:0) + (focus===0?.25:focus===1?.1:0)) +
    (targetOnGoal&&damage>=hp*.7?1.5:0)+(activeCard.includes('assassination')&&hasKeyword(target.keywords,'CHARACTER')?.75*damage:0);
}

function visibleExposure(state: Snapshot, unit: UnitAnalysis, enemy: UnitAnalysis[]) {
  // Only sample the closest three observed firing units and first two
  // visible models of each. Exact current LOS, not predicted hidden geometry.
  if (!state.layout?.terrain.length || !unit.centre) return 0;
  const targets=(state.models??[]).filter(m=>unitKey(m.id)===unit.unit&&m.position&&m.wounds>0).slice(0,3);
  if (!targets.length) return 0;
  const nearby=enemy.filter(e=>e.board&&e.rangedPower>0&&dist(e.centre,unit.centre)<e.range+5)
    .sort((a,b)=>dist(a.centre,unit.centre)-dist(b.centre,unit.centre)||compareKey(a.unit,b.unit)).slice(0,3);
  return nearby.reduce((sum,e)=>{
    const shooters=(state.models??[]).filter(m=>unitKey(m.id)===e.unit&&m.position&&m.wounds>0).slice(0,2);
    const visible=shooters.some(shooter=>targets.some(target=>dist(shooter.position!,target.position!) <= e.range+3 &&
      visibleToShooter(state,shooter,target)));
    return sum+(visible?e.rangedPower:0);
  },0);
}
/** Positional attack opportunity: printed profile, actual observed proximity
 * and firing lanes. This is a desirability estimate, never a legal attack or
 * predicted future dice. Prioritise a combat unit while protecting holders. */
function attackOpportunity(state:Snapshot,seat:Seat,key:string) {
  const friends=(state.models??[]).filter(m=>m.owner===seat&&unitKey(m.id)===key&&m.position&&m.wounds>0).slice(0,3);
  const enemies=(state.models??[]).filter(m=>m.owner!==seat&&m.position&&m.wounds>0);
  if(!friends.length||!enemies.length)return {value:0,distance:Infinity};
  let value=0,distance=Infinity;
  // The models and state are immutable during this estimate. Compute each
  // exact pair distance once instead of re-running polygon geometry inside
  // the sort comparator (and again for the shortlisted targets).
  const targetProfiles=new Map<BoardModel,ModelProfile|undefined>();
  for(const f of friends){
    const p=profile(state,f);if(!p)continue;
    const targets=enemies.map(t=>({t,d:baseDistance(f,t)})).sort((a,b)=>a.d-b.d).slice(0,3);
    let best=0;
    for(const {t,d} of targets){
      distance=Math.min(distance,d);
      if(!targetProfiles.has(t))targetProfiles.set(t,profile(state,t));
      const tp=targetProfiles.get(t);
      for(const w of p.weapons??[]){
        const strength=expectedWeapon(w,tp?.toughness??4,tp?.save??5,tp?.invulnerable,t.maxWounds);
        if(w.range===null){
          // 2D6 charge probability, with 2-inch engagement allowance.
          const need=Math.max(2,Math.ceil(d-2));const hits=Array.from({length:36},(_,i)=>Math.floor(i/6)+i%6+2).filter(n=>n>=need).length;
          best=Math.max(best,strength*hits/36*.7);
        }else if(typeof w.range==='number'&&d<=w.range+1e-6&&visibleToShooter(state,f,t)){
          best=Math.max(best,strength);
        }
      }
    }
    value+=best;
  }
  return {value,distance};
}
export function scoreCandidate(before: Snapshot, after: Snapshot, seat: Seat, action?: Action, plan?: TurnPlan, style: StrategyStyle = 'balanced',
  features?: {before:PositionFeatures;after:PositionFeatures}, options?: {legacyCompletedTerrainTrap?:true}) {
  const base=features?scoreFromFeatures(before,features.before,style):scorePosition(before,seat,style);
  const next=features?scoreFromFeatures(after,features.after,style):scorePosition(after,seat,style);
  let score=next-base;
  let completedTrapCredit=0;
  const reasons=[`position delta ${(next-base).toFixed(2)}`];
  const current=plan??buildTurnPlan(before,seat,undefined,style);
  if (action) {
    if(action.type==='declareFormation'){
      const credit=dedicatedTransportFormationCredit(before,after,seat,action.formation);
      if(credit){score+=credit;reasons.push('legal source transport retention / delivery '+credit.toFixed(2));}
    }
    const id='id' in action&&typeof action.id==='string'?action.id:
      'unit' in action&&typeof action.unit==='string'?action.unit:
      'attacker' in action&&typeof action.attacker==='string'?action.attacker:undefined;
    const assigned=id?current.assignments.find(a=>a.unit===unitKey(id)):undefined;
    const obj=assigned&&assigned.objective!==undefined?current.objectives[assigned.objective]:undefined;
    if (id&&assigned?.target&&['moveUnit','reformUnit','placeModel','deployGrid','arriveUnit','positionSelection','scoutMove','finishFallBack','finishProximityMove'].includes(action.type)) {
      const start=centre((before.models??[]).filter(m=>unitKey(m.id)===assigned.unit&&m.wounds>0));
      const end=centre((after.models??[]).filter(m=>unitKey(m.id)===assigned.unit&&m.wounds>0));
      if (end) {
        let bonus=start?clamp(dist(start,assigned.target)-dist(end,assigned.target),-12,12)*.36:clamp(3-dist(end,assigned.target)*.2,-4,3);
        if (obj&&assigned.task==='hold'&&start&&dist(start,obj.point)<5&&dist(end,obj.point)>6) bonus-=4;
        if(obj&&assigned.coverageEssential&&objectiveControlForState(before)[obj.objective]?.controller===seat&&
          objectiveControlForState(after)[obj.objective]?.controller!==seat){bonus-=Math.min(7,2+obj.priority*.3);reasons.push('essential observed coverage lost');}
        // Before a shot/charge, avoid giving a decisive counterattack
        // solely to win a small amount of immediate board space.
        const risk=Math.max(0,replyThreat(end,current.enemy)-replyThreat(start,current.enemy));
        bonus-=risk*(current.posture==='protect-lead'?.35:.12);
        const original=current.own.find(u=>u.unit===assigned.unit);
        if(original&&before.layout?.terrain.length) {
          const afterUnit={...original,centre:end};
          const exposure=visibleExposure(after,afterUnit,current.enemy)-visibleExposure(before,original,current.enemy);
          bonus-=exposure*(current.posture==='protect-lead'?.35:.18);
          if (exposure) reasons.push(`observed firing lanes ${exposure.toFixed(2)}`);
        }
        score+=bonus;reasons.push(`${assigned.task} ${assigned.unit}: ${bonus.toFixed(2)}`);
      }
    }
    if (action.type==='rollAdvance'&&assigned) {
      const unit=current.own.find(u=>u.unit===assigned.unit);
      if(unit?.centre){
        const toTask=dist(unit.centre,assigned.target),engage=unit.role==='assault'||assigned.task==='engage'||unit.role==='fire-support';
        const normalReaches=toTask<=unit.movement+2.5;
        const canFight=unit.rangedPower+unit.meleePower>.5;
        // Advance has an opportunity cost (normally sacrifices shooting or
        // charging). Reserve it for movement tasks outside normal reach.
        const extraDistance=toTask>unit.movement+2.5&&toTask<=unit.movement+7;
        const cost=(canFight?(engage?1.6:.8):.25)+(normalReaches?.65:0);
        const adjustment=(extraDistance&&['capture','deny','mission','deliver'].includes(assigned.task)?1.3:0)-cost;
        score+=adjustment;reasons.push('Advance attack opportunity cost '+adjustment.toFixed(2));
      }
    }
    if(id&&assigned&&['reformUnit','moveUnit','placeModel','deployGrid','positionSelection','scoutMove','arriveUnit'].includes(action.type)){
      const role=assigned.role,task=assigned.task;
      if(role==='assault'||role==='fire-support'||task==='engage'){
        const pre=attackOpportunity(before,seat,assigned.unit),post=attackOpportunity(after,seat,assigned.unit);
        const near=Number.isFinite(pre.distance)&&Number.isFinite(post.distance)?clamp(pre.distance-post.distance,-8,8):0;
        const factor=style==='aggressive'||style==='assault'?1.4:style==='defensive'?.6:1;
        const penalty=assigned.task==='hold'?0.25:1;
        const bonus=penalty*factor*(.60*(post.value-pre.value)+.15*near);
        score+=bonus;reasons.push('attack staging '+bonus.toFixed(2));
      }
      if(before.phase===3&&action.type==='reformUnit'){score+=2;reasons.push('execute already declared charge');}
    }
    if (action.type==='finishCharge') {score-=1.5;reasons.push('forgo declared charge');}
    if (action.type==='rollCharge') {
      const attacker=current.own.find(u=>u.unit===unitKey(action.id));
      if(attacker) {
        const target=current.enemy.find(u=>[action.target,...action.targets??[]].some(x=>x&&unitKey(x)===u.unit));
        const risk=target?Math.max(0,target.meleePower-attacker.meleePower):0;
        const estimate=attacker.meleePower*.25-(risk*.35)+(assigned?.task==='engage'?.8:0);
        score+=estimate*(style==='assault'?1.6:style==='shooting'?.65:1);reasons.push(`estimated game melee ${estimate.toFixed(2)}`);
      }
    }
    const shot=predictedShot(before,action,seat,current);
    if(shot) {score+=shot*(style==='shooting'?1.35:style==='aggressive'?1.2:1);reasons.push(`printed-profile expected damage utility ${shot.toFixed(2)}`);}
    const missionActions=['beginCleanse','beginPlunder','designateBeacon','assignBurdenGuards','beginPrimaryObjectiveAction','beginVanguardOperation','setUnitAction'];
    if(missionActions.includes(action.type)) {
      const performer=assigned&&current.own.find(u=>u.unit===assigned.unit);
      const opportunity=performer&&action.type!=='assignBurdenGuards' ? Math.min(1.4,(performer.rangedPower+performer.meleePower)*.13) : 0;
      score+=(style==='missions'?2.8:2)-opportunity;reasons.push('mission action window, discounted by lost attack opportunity');
    }
    // A committed terrain Booby Trap is represented only in deathTraps,
    // unlike the standalone objective token/completed action included in
    // position features. Reward the same existing mission-action opportunity
    // only for the exact authoritative successor, not for Leash payment, a
    // desired action, a stale/duplicate record, or a hypothetical failure.
    if(options?.legacyCompletedTerrainTrap&&action.type==='beginDeathTrap'&&
       before.phase===2&&after.phase===2&&before.active===seat&&after.active===seat&&before.round===after.round&&
       before.missions?.players?.[seat]?.primary==='Death Trap'&&after.missions?.players?.[seat]?.primary==='Death Trap'){
      const unit=unitKey(action.unit),turn=cpTurn(before),old=before.deathTraps??[],fresh=after.deathTraps??[];
      const entry=fresh.at(-1);
      if(unit.startsWith(seat+'-')&&cpTurn(after)===turn&&before.unitActions?.[unit]!==turn&&after.unitActions?.[unit]===turn&&
         !old.some(t=>t.owner===seat&&t.area===action.area)&&fresh.length===old.length+1&&
         old.every((t,i)=>{const n=fresh[i];return t.owner===n.owner&&t.unit===n.unit&&t.area===n.area&&t.turn===n.turn;})&&
         entry?.owner===seat&&entry.unit===unit&&entry.area===action.area&&entry.turn===turn&&deathTrapOptions(before,seat,unit).includes(action.area)){
        const performer=assigned&&current.own.find(u=>u.unit===assigned.unit);
        const opportunity=performer?Math.min(1.4,(performer.rangedPower+performer.meleePower)*.13):0;
        completedTrapCredit=(style==='missions'?2.8:2)-opportunity;
        reasons.push('completed terrain Booby Trap, discounted by lost attack opportunity');
      }
    }
    if (action.type==='request' && score<.1) {score-=.15; reasons.push('prefer productive action before passing');}
    if (action.type==='passPreBattle') score-=.05;
  }
  // Keep the calibrated score available so the existing feature vector
  // and model prior never acquire the default-only direct-action credit.
  return completedTrapCredit?{score:score+completedTrapCredit,reasons,calibratedScore:score}:{score,reasons};
}
