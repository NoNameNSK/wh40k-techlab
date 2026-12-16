import { Brand } from './brand';
import { GameGuide } from './game-guide';
import { CyberFly } from './cyber-fly';
import { LobbyIcon } from './lobby-icon';
import { LocalCodexSetup } from './local-codex-setup';
import { replayPointSwings } from './battle-hud';
import { MissionName } from './mission-name';
import { factionWarlordOptions, officialPhaseNames, roundCpWarlordRule } from '@techlab/protocol';
import type { AttackPair } from './attack-arrows';
import { isRedoEvent, isRollbackEvent } from '@techlab/protocol';
import { ReplayFormations } from './replay-formations';
import type { MovementPreview, TemplateAction, TemplateToken } from '@techlab/protocol';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { canSelectHyperAdaptation, bloodTitheBlessings, bloodTitheOptions, bloodTitheStratagemOptions, canWarCry, combatDoctrineOptions, doctrinaImperatives, imperativeWindow, kindredSorceryOptions, khorneBlessingOptions, khorneBlessingWindow, khorneIdolOptions, matchesMissionPair, phases, primaryPair, rebornInBloodOptions, replay, resultLabel, totalPoints, rosterStratagemPayments, type Command, type Layout, type MissionPack, type Room, type Seat, type Snapshot } from '@techlab/protocol';
import { dreadAbilities, dreadChoiceWindow, forcedMoraleDecision, miracleOptions, moraleAbilityOptions, unitInSynapseRange } from '@techlab/protocol';
import { adamantineAvalancheWindow, worldEatersEnhancementOptions } from '@techlab/protocol';
import { coherenceCasualtyUnits, commanderModeOptions, currentFightMovement, fightOrder, khorneBlessingRerollOptions, minimumCoherenceLosses, smokescreenOptions, temptingTargetChoices } from '@techlab/protocol';
import { z } from 'zod';
import './style.css';
import './lobby.css';
import './strategy.css';
import { Battlefield, Board, ObjectiveStatus } from './battlefield';
import { MatchFinishControls, Scoreboard } from './scoring';
import { MatchJournal } from './match-journal';
import { ArmyAbilitySetup, ArmyPanel } from './army-panel';
import { PlayerFactions, playerLabel, roundHalfLabel } from './player-label';
import { DetachmentSetup, useDetachmentSetup } from './detachment-setup';
import { ModelDatasheet } from './model-datasheet';
import { Missions } from './missions';
import { type SecondaryAreaSelection } from './secondary-areas';
import { Deployment, DeploymentSummary } from './deployment';
import { Simulator } from './simulator';
import { CombatCalculator, Shooting, ShotResult } from './combat';
import { LatestAttackReport } from './attack-dice';
import { BattleShockStep } from './battle-shock';
import { mortalWoundTargets, scoutRange, scoutReserveOption } from '@techlab/protocol';
import { Approval, SigilRetarget } from './approval';
import { BotGame, DecisionError, DecisionPrompt, DecisionQueue, usePlayerDecision } from './decision-prompt';
import { GameErrors, useGameError, useReportGameError } from './game-errors';
import { TableDrawer } from './table-drawer';
import { SelfPlaySetup, SelfPlaySpectator } from './self-play-spectator';

type Session = { code: string; seat: Seat; recovery?: string };
type Replay = z.infer<typeof replay>;

function PhaseAnnouncement({ snapshot, me }: { snapshot: Snapshot; me?: Seat }) {
  const { round, active, phase, firstPlayer, preBattle, finalScoring, finished } = snapshot;
  const phaseKey = firstPlayer && !preBattle && !finalScoring && !finished ? [round, active, phase].join(':') : '';
  const previous = useRef<string>(undefined);
  const [announced, setAnnounced] = useState('');
  useEffect(() => {
    const last = previous.current;
    previous.current = phaseKey;
    if (last === undefined || last === phaseKey || !phaseKey) return;
    setAnnounced(phaseKey);
    const dismiss = () => {
      setAnnounced('');
      window.removeEventListener('pointerdown', onBoardPress, true);
    };
    const onBoardPress = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('.strategy-table .battlefield')) dismiss();
    };
    const timer = window.setTimeout(dismiss, 2800);
    window.addEventListener('pointerdown', onBoardPress, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onBoardPress, true);
    };
  }, [phaseKey]);
  if (!phaseKey || announced !== phaseKey) return null;
  return createPortal(<div className="phase-announcement" role="status">
    <span>Раунд {round}{roundHalfLabel(snapshot)} · {me === active ? 'Мой ход' : me ? 'Ход оппонента' : playerLabel(active, me)}</span>
    <strong>{phases[phase]}</strong>
    <span lang="en">{officialPhaseNames[phase]}</span>
  </div>, document.body);
}

function OpponentThinking({ waiting, provider, pause }: { waiting: boolean; provider: string; pause?: string }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!waiting) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 250);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  const decision = usePlayerDecision();
  const thinking = waiting && visible && !decision && !pause;
  const reason = !decision && pause;
  useEffect(() => {
    if (!reason) return;
    const original = document.title;
    document.title = 'Ход приостановлен · ' + reason;
    return () => { document.title = original; };
  }, [reason]);
  return createPortal(<>
    <CyberFly thinking={thinking} />
    {reason && <aside className="map-decision" role="alert">
      <strong className="decision-notice">Бот приостановил ход</strong>
      <span>{reason}</span>
    </aside>}
    {thinking && <div className="opponent-thinking" role="status">
      <span className="opponent-thinking-spinner" aria-hidden="true" />
      <strong>{provider} думает…</strong>
    </div>}
  </>, document.body);
}

function ReplayTurningPoints({ record, onJump }: { record: Replay; onJump: (frame: number) => void }) {
  const swings = useMemo(() => replayPointSwings(record.initial, record.events), [record]);
  if (!swings.length) return null;
  return <details className="replay-board-details">
    <summary>Ключевые начисления VP</summary>
    <p>До трёх событий, сильнее всего изменивших разницу в счёте. Только фактические очки.</p>
    <ol>{swings.map(point => <li key={point.version}>
      <button type="button" onClick={() => onJump(point.frame)}>К событию №{point.version}</button>
      <span> · Игрок 1 +{point.deltas[0]} · Игрок 2 +{point.deltas[1]} · {point.label}</span>
    </li>)}</ol>
  </details>;
}

function ReplayScoring({ snapshot, record, frame, onJump }: {
  snapshot: Snapshot; record: Replay; frame: number; onJump: (frame: number) => void;
}) {
  const missions = snapshot.missions;
  const categories = ['primary', 'secondary', 'battleReady'] as const;
  const scores = record.events.slice(0, frame).flatMap((entry, index) => {
    if (entry.voided) return [];
    const previous = index ? record.events[index - 1].after : record.initial;
    const changed = categories.some(category => ([1, 2] as const).some(player =>
      (entry.after.scores?.[player]?.[category] ?? 0) !== (previous.scores?.[player]?.[category] ?? 0)));
    return changed ? [{ entry, index }] : [];
  }).reverse();

  return <div className="replay-scoring" aria-label="Миссии и VP в повторе">
    <Scoreboard snapshot={snapshot} />
    {snapshot.finished && <p className="replay-result">{resultLabel(snapshot)}</p>}
    <div className="replay-details">{missions?.players && <div className="replay-missions">{([1, 2] as const).map(player => {
      const mission = missions.players?.[player];
      if (!mission) return null;
      const cards = [...new Set([...mission.active, ...mission.spent, ...Object.keys(mission.earned)])];
      return <div key={player}>
        <h3>Игрок {player} · <MissionName name={mission.primary} kind="primary" version={missions.pack.source?.version} /></h3>
        {snapshot.firstPlayer && !snapshot.finished && <small>{snapshot.active === player ? 'Текущий ход' : 'Ход соперника'}</small>}
        <p>Вторичные · {mission.mode === 'fixed' ? 'Fixed' : 'Tactical'}</p>
        {cards.length ? <ul>{cards.map(id => {
          const card = missions.pack.secondary.find(entry => entry.id === id);
          const name = card?.name ?? id;
          return <li key={id}><MissionName name={name} url={card?.url} kind="secondary" version={missions.pack.source?.version} />
            {' · '}{mission.active.includes(id) ? 'активна' : 'выбыла'} · {mission.earned[id] ?? 0} VP</li>;
        })}</ul> : <p>{mission.mode === 'tactical' ? 'Активных карт пока нет' : 'Карты ещё не выбраны'}</p>}
      </div>;
    })}</div>}
    {!!scores.length && <details><summary>Начисления VP ({scores.length})</summary>
      <ol>{scores.map(({ entry, index }) => <li key={entry.version}>
        <button onClick={() => onJump(index + 1)}>Раунд {entry.after.round} · событие {index + 1}</button>
        {' '}{entry.label}
      </li>)}</ol>
    </details>}</div>
  </div>;
}


function KhorneRerollButtons({ snapshot, me, connected, act, dice }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void; dice: number[];
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const options = khorneBlessingRerollOptions(snapshot, me);
  if (!options.length) return null;
  const available = options[0].indices;
  const selectedIndices = selected.filter(index => available.includes(index));
  const max = Math.max(...options.map(option => option.limit));
  return <div className="actions" aria-label={options.length === 1 ? options[0].source : 'Переброс Blessings of Khorne'}>
    {dice.map((die, index) => <button type="button" key={index} aria-label={'Куб ' + (index + 1) + ' · ' + die}
      aria-pressed={selectedIndices.includes(index)}
      disabled={!connected || !available.includes(index) || selectedIndices.length >= max && !selectedIndices.includes(index)}
      onClick={() => setSelected(selectedIndices.includes(index) ? selectedIndices.filter(value => value !== index) : [...selectedIndices, index])}>{die}</button>)}
    {options.map(({ source, limit }) => <button type="button" key={source}
      disabled={!connected || !selectedIndices.length || selectedIndices.length > limit}
      onClick={() => { act({ type: 'rerollKhorneBlessings', source, indices: selectedIndices }); setSelected([]); }}>
      {source} · перебросить выбранные кубы
    </button>)}
  </div>;
}

function KhorneBlessingChoice({ snapshot, me, connected, act }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const selection = snapshot.khorneBlessings?.[me];
  const rolled = selection?.round === snapshot.round ? selection : undefined;
  const chooseAngron = snapshot.models?.some(model => commanderModeOptions(snapshot, me, model.id)?.config.rule === 'Wrathful Presence');
  return <div className="actions" aria-label="Blessings of Khorne">
    {!rolled && <button type="button" disabled={!connected || chooseAngron} onClick={() => act({ type: 'rollKhorneBlessings' })}>
      Бросок Blessings of Khorne
    </button>}
    {rolled && <>
      <span>Кубы · {rolled.dice.join(', ') || 'нет'}</span>
      <KhorneRerollButtons snapshot={snapshot} me={me} connected={connected} act={act} dice={rolled.dice} />
      {!!rolled.active.length && <span>Активно · {rolled.active.join(', ')}</span>}
      {khorneBlessingOptions(rolled.dice, rolled.active).map(choice =>
        <button type="button" key={choice.name + ':' + choice.count + ':' + choice.value} disabled={!connected}
          onClick={() => act({ type: 'chooseKhorneBlessing', choice })}>
          {choice.name} · {choice.count}×{choice.value}
        </button>)}
      {rebornInBloodOptions(snapshot, me).map(model => <button type="button" key={model.id} disabled={!connected}
        onClick={() => act({ type: 'rebornInBlood', id: model.id })}>Reborn in Blood · {model.unit} · 3×6</button>)}
    </>}
    <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseKhorneBlessing' })}>
      {rolled ? 'Завершить выбор' : 'Пропустить Blessings of Khorne'}
    </button>
  </div>;
}

function savedSession(): Session | null {
  try { return JSON.parse(localStorage.getItem('techlab-session') ?? 'null'); }
  catch { return null; }
}

function StratagemTaxNotice({ room, me, connected, act }: {
  room: Room; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const tax = room.snapshot.stratagemTaxWindow;
  if (!tax) return null;
  const target = room.snapshot.models?.find(model => model.id.startsWith(tax.target + '-'))?.unit ?? tax.target;
  return <DecisionPrompt title="Надбавка к стратагеме" active={connected && tax.owner === me}><aside className="approval-notice" aria-label="Надбавка к стратагеме">
    <div role="status"><strong>{tax.stratagem}</strong><span>{target} · {tax.cost} CP · {playerLabel(tax.owner, me)}</span></div>
    {tax.owner === me && <div className="actions">
      {tax.sources.map(source => <button type="button" key={source.id} disabled={!connected}
        onClick={() => act({ type: 'resolveStratagemTax', source: source.id })}>{source.name} · +1 CP</button>)}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveStratagemTax' })}>Пропустить</button>
    </div>}
  </aside></DecisionPrompt>;
}

function ForcedMoraleNotice({ snapshot, me, connected, act }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const choice = forcedMoraleDecision(snapshot);
  if (!choice) return null;
  const { unit, penalty } = choice.tests[0];
  const name = snapshot.models?.find(model => model.id.startsWith(unit + '-') && model.wounds > 0)?.unit ?? unit;
  const test = choice.leadershipTest ? 'Leadership' : 'Battle-shock';
  const dice = choice.owner === me && !choice.leadershipTest ? miracleOptions(snapshot, me, unit) : [];
  return <DecisionPrompt key={unit} title={choice.rule + ' · ' + test} active={connected && choice.owner === me}><div className="actions" role="status">
    <strong>{choice.rule} · {name} · {test} · Ld {choice.leadership}+{penalty ? ' · штраф ' + penalty : ''}</strong>
    {choice.reroll && <span>{choice.reroll.source} · {choice.reroll.dice.join(' + ')}</span>}
    {choice.owner === me ? choice.reroll ? <>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveForcedMorale', reroll: true })}>Перебросить {test}</button>
      {dice.map(die => <button key={die.id} type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveForcedMorale', reroll: true, miracle: die.id })}>Перебросить Battle-shock · Miracle Die {die.value}</button>)}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveForcedMorale' })}>Принять {test}</button>
    </> : <>
      {dice.map(die => <button key={die.id} type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveForcedMorale', miracle: die.id })}>Miracle Die · {die.value}</button>)}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveForcedMorale' })}>{choice.external ? 'Бросить в игре' : 'Бросить без Miracle Die'}</button>
    </> : <span>{choice.reroll ? 'Соперник решает, перебрасывать ли ' + test : choice.external ? 'Соперник выбирает способ броска' : 'Соперник выбирает Miracle Die'}</span>}
    {choice.external && choice.owner === me && <ForcedMoraleDice key={unit + ':' + Boolean(choice.reroll)} connected={connected}
      count={unitInSynapseRange(snapshot, me, unit) ? 3 : 2} reroll={choice.reroll ? true : undefined} act={act} />}
  </div></DecisionPrompt>;
}

function ForcedMoraleDice({ count, reroll, connected, act }: {
  count: number; reroll?: true; connected: boolean; act: (action: Command['action']) => void;
}) {
  const [values, setValues] = useState<number[]>();
  if (!values) return <button type="button" disabled={!connected} onClick={() => setValues(Array<number>(count).fill(0))}>
    {reroll ? 'Перебросить внешними кубами' : 'Внешние кубы'}
  </button>;
  return <>
    {values.map((value, index) => <label key={index}>Внешний D6 {index + 1} <select value={value}
      onChange={event => setValues(values.map((die, slot) => slot === index ? Number(event.target.value) : die))}>
      <option value={0}>—</option>
      {[1, 2, 3, 4, 5, 6].map(die => <option key={die} value={die}>{die}</option>)}
    </select></label>)}
    <button type="button" disabled={!connected || values.includes(0)} onClick={() => {
      act({ type: 'resolveForcedMorale', dice: values, reroll });
      setValues(undefined);
    }}>Записать бросок</button>
    <button type="button" onClick={() => setValues(undefined)}>Отмена</button>
  </>;
}

function YieldChoices({ snapshot, me, connected, act }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  if (snapshot.pending?.type === 'rollback') return null;
  const command = snapshot.yieldCommand;
  const reward = snapshot.yieldRewards?.[0];
  if (!command && !reward) return null;
  return <div className="deployment-toolbar">
    {command && <DecisionPrompt title="Computational Mastermind" active={connected && command.owner === me}><section aria-label="Computational Mastermind">
      <p role="status">Computational Mastermind · {playerLabel(command.owner, me)}</p>
      {command.owner === me && command.objectives.map(objective => <div className="actions" key={objective}>
        <span>{snapshot.layout?.objectives[objective]?.name}</span>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveYieldCommand', objective, change: 1 })}>+1 YP</button>
        <button type="button" disabled={!connected || !(snapshot.yieldPoints?.[me] ?? 0)}
          onClick={() => act({ type: 'resolveYieldCommand', objective, change: -1 })}>−1 YP</button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveYieldCommand', objective, change: 0 })}>Пропустить</button>
      </div>)}
    </section></DecisionPrompt>}
    {reward && <DecisionPrompt title={reward.rule} active={connected && reward.owner === me}><section aria-label={reward.rule}>
      <p role="status">{reward.rule} · {playerLabel(reward.owner, me)}</p>
      {reward.owner === me && <div className="actions">
        {Array.from({ length: reward.max }, (_, index) => index + 1).map(amount => <button type="button" key={amount}
          disabled={!connected} onClick={() => act({ type: 'resolveYieldReward', amount })}>+{amount} YP</button>)}
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveYieldReward', amount: 0 })}>Пропустить</button>
      </div>}
    </section></DecisionPrompt>}
  </div>;
}

function parseRoomCode(value: string) {
  const trimmed = value.trim();
  if (/^[a-f0-9]*$/i.test(trimmed)) return trimmed.toUpperCase();
  try {
    const url = new URL(trimmed);
    const join = new URLSearchParams(url.hash.slice(1)).get('join');
    if (/^https?:$/.test(url.protocol) && join && /^[a-f0-9]{10}$/i.test(join)) return join.toUpperCase();
  } catch { /* Incomplete input */ }
  return trimmed;
}

function InvitePanel({ code }: { code: string }) {
  const [status, setStatus] = useState('');
  const link = new URL('/#join=' + code, location.origin).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setStatus('Ссылка скопирована');
    } catch {
      (document.getElementById('invite-link') as HTMLInputElement)?.select();
      setStatus('Скопируйте выделенную ссылку вручную');
    }
  }
  return <div className="invite-panel">
    <strong>Ожидаем второго игрока</strong>
    <label htmlFor="invite-link">Ссылка для второго игрока</label>
    <div><input id="invite-link" className="room-invite" readOnly value={link}
      onFocus={event => event.target.select()} />
      <button type="button" onClick={copy}>Копировать ссылку</button>
    </div>
    <small role="status">{status || 'Отправьте приглашение сопернику. Ссылку восстановления оставьте себе.'}</small>
  </div>;
}

function App() {
  const [session, setSession] = useState(savedSession);
  const [room, setRoom] = useState<Room>();
  const [botPause, setBotPause] = useState<{ code: string; version: number; reason: string }>();
  const [templates, setTemplates] = useState<TemplateToken[]>([]);
  const [movementPreviews, setMovementPreviews] = useState<Partial<Record<Seat, MovementPreview>>>({});
  const previewQueue = useRef<{ timer?: number; queued?: string; sent?: string }>({});
  const [unitRequest, setUnitRequest] = useState<{ code: string; id: string; locate?: boolean }>();
  const [mapAttackRequest, setMapAttackRequest] = useState<{ code: string; turn: string; attacker: string; target: string; firingDeck?: boolean }>();
  const [overwatchRequest, setOverwatchRequest] = useState<{ scope: string; id: string; attacker: string; option: string }>();
  const [attackDraft, setAttackDraft] = useState<AttackPair[]>([]);
  const [patronDraft, setPatronDraft] = useState<{ key: string; unit: string }>();
  const [profileTargets, setProfileTargets] = useState<Partial<Record<Seat, { code: string; id: string; request?: number }>>>({});
  const profileRequest = useRef(0);
  const [focusedModel, setFocusedModel] = useState<{ code: string; id: string }>();
  const [configuration, setConfiguration] = useState<{ code: string; layouts: Pick<Layout, 'id' | 'name' | 'missionPair' | 'variant'>[];
    pack: MissionPack | null }>();
  const [configurationError, setConfigurationError] = useGameError();
  const [code, setCode] = useState(() => new URLSearchParams(location.hash.slice(1)).get('join') ?? '');
  const [error, setError] = useGameError();
  const reportGameError = useReportGameError();
  const [movementError, setMovementError] = useState<{ modelId: string; message: string }>();
  const [loadingBot, setLoadingBot] = useState(false);
  const [coherenceDraft, setCoherenceDraft] = useState<{ key: string; ids: string[] }>();
  const phaseCommands = useRef(new Set<string>());
  const movementCommands = useRef(new Set<string>());
  const [connected, setConnected] = useState(false);
  const [record, setRecord] = useState<Replay>();
  const [secondaryArea, setSecondaryArea] = useState<SecondaryAreaSelection & { code: string }>();
  const [replayZoom, setReplayZoom] = useState(100);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    if (!record) return;
    function stepReplay(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
          event.target instanceof HTMLElement && event.target.closest('textarea,select,[contenteditable=true],input:not([type=range])')) return;
      const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
      if (!direction) return;
      event.preventDefault();
      setFrame(current => Math.max(0, Math.min(record!.events.length, current + direction)));
    }
    window.addEventListener('keydown', stepReplay);
    return () => window.removeEventListener('keydown', stepReplay);
  }, [record]);
  const [hash, setHash] = useState(location.hash);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    const update = () => {
      setHash(location.hash);
      const invite = new URLSearchParams(location.hash.slice(1)).get('join');
      if (invite) setCode(invite);
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  async function enter(path: string, body: object) {
    setError('');
    try {
      const listhammer = path === 'create' && ('practice' in body && body.practice === 'listhammer' ||
        'opponent' in body && !!body.opponent && typeof body.opponent === 'object' && 'source' in body.opponent && body.opponent.source === 'random');
      let recentRosterIds: string[] = [];
      let lastRosterFaction: string | undefined;
      if (listhammer) {
        let saved;
        try { saved = JSON.parse(localStorage.getItem('techlab-listhammer-history') ?? 'null'); }
        catch { saved = undefined; }
        if (Array.isArray(saved?.ids)) recentRosterIds = saved.ids.filter((id: unknown) => typeof id === 'string').slice(0, 12);
        if (typeof saved?.faction === 'string') lastRosterFaction = saved.faction;
      }
      const response = await fetch('/api/' + path, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(listhammer ? { ...body, recentRosterIds, lastRosterFaction } : body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error);
      if (listhammer && payload.rosterSource) {
        const { id, faction } = payload.rosterSource;
        localStorage.setItem('techlab-listhammer-history', JSON.stringify({
          ids: [id, ...recentRosterIds.filter(previous => previous !== id)].slice(0, 12), faction,
        }));
      }
      localStorage.setItem('techlab-session', JSON.stringify(payload));
      setRoom(undefined);
      setSession(payload);
      if (path === 'recover' || path === 'join' && hash.startsWith('#join=')) {
        history.replaceState(null, '', location.pathname);
        setHash('');
      }
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Ошибка подключения');
      return false;
    }
  }

  const recovery = new URLSearchParams(hash.slice(1)).get('recover');
  const resumeRoom = new URLSearchParams(hash.slice(1)).get('resume');
  const resumeSeat = new URLSearchParams(hash.slice(1)).get('seat');
  useEffect(() => {
    if (!resumeRoom || !/^[A-F0-9]{10}$/i.test(resumeRoom) || (resumeSeat !== '1' && resumeSeat !== '2')) return;
    const code = resumeRoom.toUpperCase();
    const seat = resumeSeat === '1' ? 1 : 2;
    const controller = new AbortController();
    const clearResume = () => {
      history.replaceState(null, '', location.pathname);
      setHash('');
    };
    if (session?.code === code && session.seat === seat) {
      clearResume();
      return;
    }
    setError('');
    void fetch('/api/rooms/' + code + '/layouts', { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('В этом браузере не найдена действующая сессия комнаты. Откройте личную ссылку восстановления.');
      const restored: Session = { code, seat };
      localStorage.setItem('techlab-session', JSON.stringify(restored));
      setRoom(undefined);
      setSession(restored);
      clearResume();
    }).catch(reason => {
      if (controller.signal.aborted) return;
      setError(reason instanceof Error ? reason.message : 'Не удалось восстановить подключение');
      clearResume();
    });
    return () => controller.abort();
  }, [resumeRoom, resumeSeat, session?.code, session?.seat]);
  const invitation = new URLSearchParams(hash.slice(1)).get('join');
  const simulation = hash === '#simulate';
  const combat = hash === '#combat';

  const roomCode = room?.code;
  useEffect(() => {
    if (!roomCode) return;
    const controller = new AbortController();
    setConfigurationError('');
    const get = async (suffix: string) => {
      const response = await fetch('/api/rooms/' + roomCode + suffix, { signal: controller.signal });
      if (!response.ok) throw new Error('Настройки партии недоступны');
      return response.json();
    };
    Promise.all([get('/layouts'), get('/mission-pack')]).then(([layouts, { pack }]) =>
      setConfiguration({ code: roomCode, layouts, pack }))
      .catch(() => { if (!controller.signal.aborted) setConfigurationError('Не удалось загрузить настройки партии'); });
    return () => controller.abort();
  }, [roomCode, setConfigurationError]);

  useEffect(() => {
    if (!session || recovery) return;
    const movementErrorKey = 'techlab-movement-error:' + session.code;
    try {
      const saved = JSON.parse(sessionStorage.getItem(movementErrorKey) ?? 'null');
      setMovementError(typeof saved?.modelId === 'string' && typeof saved.message === 'string' ? saved : undefined);
    } catch {
      setMovementError(undefined);
    }
    setBotPause(undefined);
    setTemplates([]);
    setMovementPreviews({});
    let disposed = false;
    let retry: number;
    let ws: WebSocket;
    let disconnectReported = false;
    function connect() {
      const url = new URL('/api/rooms/' + session!.code + '/live', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(url);
      socket.current = ws;
      ws.onmessage = message => {
        if (disposed) return;
        let payload;
        try {
          payload = JSON.parse(message.data);
          if (!payload || typeof payload.type !== 'string') throw new Error();
        } catch {
          reportGameError({ message: 'Не удалось прочитать ответ игрового сервера.' });
          return;
        }
        if (payload.type === 'practice-pause' && typeof payload.reason === 'string') {
          setBotPause(previous => previous?.code === session!.code && previous.version > payload.version
            ? previous : { code: session!.code, version: payload.version, reason: payload.reason });
        }
        if (payload.type === 'templates') setTemplates(payload.tokens);
        if (payload.type === 'codex-status' && payload.status === 'error') {
          reportGameError({ title: 'Ошибка соперника', message: 'Codex не смог выполнить игровое действие.' });
        }
        if (payload.type === 'movementPreview' && (payload.actor === 1 || payload.actor === 2)) {
          setMovementPreviews(previous => ({ ...previous, [payload.actor]: payload }));
        }
        if (payload.type === 'ack') {
          const phase = phaseCommands.current.delete(payload.id);
          if (movementCommands.current.delete(payload.id) || phase) {
            setMovementError(undefined);
            sessionStorage.removeItem(movementErrorKey);
          }
        }
        if (payload.type === 'error') {
          movementCommands.current.delete(payload.id);
          const phase = phaseCommands.current.delete(payload.id);
          const message = typeof payload.error === 'string' && payload.error ? payload.error : 'Игровой сервер отклонил действие.';
          if (typeof payload.modelId === 'string') {
            const failure = { modelId: payload.modelId, message };
            setMovementError(failure);
            sessionStorage.setItem(movementErrorKey, JSON.stringify(failure));
            reportGameError({ message, title: phase ? 'Фазу нельзя завершить' : 'Ошибка перемещения',
              locate: () => setUnitRequest({ code: session!.code, id: failure.modelId, locate: true }) });
          } else if (phase) reportGameError({ message, title: 'Фазу нельзя завершить' });
          else setError(message);
        }
        if (payload.type === 'state') {
          disconnectReported = false;
          setConnected(true);
          setRoom(previous => previous && previous.code === payload.room.code && previous.version > payload.room.version ? previous : payload.room);
        }
      };
      ws.onclose = () => {
        if (disposed) return;
        if (!disconnectReported) {
          disconnectReported = true;
          reportGameError({ title: 'Потеряно соединение', message: 'Связь с игровой комнатой прервана. NadvalCyberFly пытается подключиться снова.' });
        }
        phaseCommands.current.clear();
        movementCommands.current.clear();
        setConnected(false);
        setMovementPreviews({});
        previewQueue.current.sent = undefined;
        retry = window.setTimeout(connect, 800);
      };
    }
    connect();
    return () => {
      disposed = true;
      window.clearTimeout(retry);
      window.clearTimeout(previewQueue.current.timer);
      previewQueue.current = {};
      ws.close();
    };
  }, [session, recovery, reportGameError, setError]);

  useEffect(() => {
    function preventBrowserWheelZoom(event: WheelEvent) {
      if (event.ctrlKey) event.preventDefault();
    }
    window.addEventListener('wheel', preventBrowserWheelZoom, { capture: true, passive: false });
    return () => window.removeEventListener('wheel', preventBrowserWheelZoom, { capture: true });
  }, []);

  function act(action: Command['action']) {
    if (!room || socket.current?.readyState !== WebSocket.OPEN) {
      reportGameError({ title: 'Нет соединения', message: 'Действие не отправлено. Дождитесь подключения к комнате и повторите.' });
      return;
    }
    setError('');
    const id = crypto.randomUUID();
    if (['placeModel', 'moveUnit', 'positionSelection', 'reformUnit', 'finishFallBack', 'finishProximityMove', 'scoutMove'].includes(action.type)) {
      movementCommands.current.add(id);
    }
    if (action.type === 'request' || action.type === 'approve' && room.snapshot.pending?.type === 'transition') {
      phaseCommands.current.add(id);
    }
    socket.current.send(JSON.stringify({ action, id, version: room.version }));
  }

  function continueAfterAttack(review: number) {
    if (room?.attackReview !== review || socket.current?.readyState !== WebSocket.OPEN) return;
    socket.current.send(JSON.stringify({ type: 'acknowledgeAttackReview', review }));
  }

  function actOnTemplates(action: TemplateAction) {
    if (!room || socket.current?.readyState !== WebSocket.OPEN) return;
    const state = room.snapshot;
    const phase = [state.round, state.active, state.phase, !!state.firstPlayer, !!state.preBattle, !!state.finished].join(':');
    socket.current.send(JSON.stringify({ type: 'templates', phase, action }));
  }

  function shareMovement(moves: MovementPreview['moves']) {
    const ws = socket.current;
    if (!room || ws?.readyState !== WebSocket.OPEN) return;
    const queue = previewQueue.current;
    queue.queued = JSON.stringify({ type: 'movementPreview', version: room.version, moves });
    if (queue.timer !== undefined || queue.queued === queue.sent) return;
    queue.timer = window.setTimeout(() => {
      queue.timer = undefined;
      if (socket.current !== ws || ws.readyState !== WebSocket.OPEN || !queue.queued || queue.queued === queue.sent) return;
      if (ws.bufferedAmount < 262144) {
        ws.send(queue.queued);
        queue.sent = queue.queued;
      }
    }, 40);
  }

  function targetProfile(id: string, operation?: 'toggle') {
    const model = room?.snapshot.models?.find(entry => entry.id === id);
    if (!room || !model) return;
    const code = room.code;
    const request = operation ? ++profileRequest.current : undefined;
    setProfileTargets(previous => {
      const target = previous[model.owner];
      if (!operation && target?.code === code && target.id === id) return previous;
      return { ...previous, [model.owner]: { code, id, request } };
    });
  }

  async function openReplay(file: File) {
    setError('');
    let contents: string;
    try {
      const magic = new Uint8Array(await file.slice(0, 2).arrayBuffer());
      contents = magic[0] === 0x1f && magic[1] === 0x8b
        ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text()
        : await file.text();
    } catch {
      setError('Не удалось прочитать файл повтора. Скачайте его заново.');
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(contents);
    } catch {
      setError('Выберите файл повтора .json или .json.gz.');
      return;
    }
    const parsed = replay.safeParse(data);
    if (!parsed.success) {
      setError('Этот JSON не соответствует формату повтора. Выберите файл, сохранённый через «Скачать повтор».');
      return;
    }
    setRecord(parsed.data);
    setFrame(0);
    setReplayZoom(100);
  }

  const current = record && (frame ? record.events[frame - 1].after : record.initial);
  const pending = room?.snapshot.pending;
  const patronDraftKey = room && [room.code, room.snapshot.round, room.snapshot.active, room.snapshot.phase].join(':');
  const plannedOverwatch = overwatchRequest?.scope === patronDraftKey ? overwatchRequest : undefined;
  const patronSelection = patronDraft && patronDraft.key === patronDraftKey ? patronDraft.unit : undefined;
  function selectPatrons(unit?: string) {
    setPatronDraft(unit && patronDraftKey ? { key: patronDraftKey, unit } : undefined);
  }
  const latestEvents = room && [...room.events].reverse();
  const historyChange = (label: string) => isRollbackEvent(label) || isRedoEvent(label);
  const lastAction = latestEvents?.find(event => !event.voided && !historyChange(event.label));
  const latestRollback = latestEvents?.find(event => !event.voided && historyChange(event.label))?.version;
  const lastEvent = latestEvents?.[0];
  const redoAvailable = !!(connected && lastEvent && !lastEvent.voided && isRollbackEvent(lastEvent.label));
  const me = session?.seat;
  const factionWarlords = room && me ? factionWarlordOptions(room.snapshot, me) : [];
  const temptingChoices = room && me ? temptingTargetChoices(room.snapshot, me) : [];
  const scouts = new Map<string, NonNullable<Snapshot['models']>>();
  if (room && me && room.snapshot.preBattle?.next === me) {
    for (const model of room.snapshot.models ?? []) {
      if (model.owner !== me || model.wounds <= 0) continue;
      const unit = model.id.split('-').slice(0, 2).join('-');
      const members = scouts.get(unit) ?? [];
      members.push(model);
      scouts.set(unit, members);
    }
  }
  const active = room?.snapshot.active === me;
  const [strategy, setStrategy] = useState(true);
  const battleStarted = !!room?.snapshot.firstPlayer;
  const adaptationRequired = room && ([1, 2] as const).find(owner => canSelectHyperAdaptation(room.snapshot, owner));
  const transitionIssue = !connected ? 'Нет связи с сервером' : adaptationRequired
    ? (adaptationRequired === me ? 'Выберите Hyper-adaptation' : 'Соперник выбирает Hyper-adaptation') : undefined;
  const mySmokescreen = (room?.practice || room?.codexOpponent) && me === 1 && room.snapshot.active === 2 && room.snapshot.phaseOpening && !pending
    ? room.snapshot.models?.find(model => model.owner === me && smokescreenOptions(room.snapshot, me, model.id))
    : undefined;
  const demiseDamage = room?.snapshot.deadlyDemiseDamage?.[0];
  const coherenceSnapshot = room?.snapshot;
  const openingMorale = useMemo(() => {
    const state = coherenceSnapshot;
    if (!state || !me || ![2, 4].includes(state.phase) || !state.phaseOpening || state.pending || state.floatingDeathDamage ||
        state.deadlyDemise?.length || state.deadlyDemiseDamage?.length || state.forcedMoraleWindow) return [];
    return [...new Map((state.models ?? []).flatMap(model => model.owner === me ?
      moraleAbilityOptions(state, me, model.id).filter(option => !option.recovery && (state.phase === 4 || option.rule === 'Nethershriek Mind-Eater')).map(option =>
        [option.key, { model, option }] as const) : [])).values()];
  }, [coherenceSnapshot, me]);
  const coherenceLosses = useMemo(() => {
    const state = coherenceSnapshot;
    if (!state || !me || state.deadlyDemise?.length || state.deadlyDemiseDamage?.length ||
        state.floatingDeathDamage || state.floatingDeath?.length || state.postShotChoice?.length) return [];
    return coherenceCasualtyUnits(state).filter(group => group[0].owner === me)
      .map(group => ({ group, count: minimumCoherenceLosses(group) }));
  }, [coherenceSnapshot, me]);
  const coherenceKey = room ? [room.code, room.snapshot.round, room.snapshot.active, room.snapshot.phase,
    ...coherenceLosses.flatMap(({ group }) => group.map(model => model.id))].join(':') : '';
  const markedLosses = coherenceDraft?.key === coherenceKey ? coherenceDraft.ids : [];
  const eligibleLosses = new Set(coherenceLosses.flatMap(({ group }) => group.map(model => model.id)));
  const requiredLosses = coherenceLosses.reduce((sum, entry) => sum + entry.count, 0);
  function markLosses(ids: string[]) {
    const eligible = ids.filter(id => eligibleLosses.has(id));
    if (!eligible.length) return;
    setCoherenceDraft(previous => {
      const marked = new Set(previous?.key === coherenceKey ? previous.ids : []);
      const unmark = eligible.every(id => marked.has(id));
      for (const id of eligible) {
        if (unmark) marked.delete(id);
        else marked.add(id);
      }
      return { key: coherenceKey, ids: [...marked] };
    });
  }
  const finishLosses = <button type="button" disabled={!connected || !markedLosses.length}
    onClick={() => act({ type: 'finishCoherenceCasualties', ids: markedLosses })}>Завершить</button>;
  const myDeadlyDemise = !!(room && me && (room.snapshot.emergencyDisembarkDamage
    ? room.snapshot.emergencyDisembarkDamage.owner === me
    : demiseDamage ? mortalWoundTargets(room.snapshot, demiseDamage.target)[0]?.owner === me
    : room.snapshot.deadlyDemise?.[0]?.startsWith(me + '-')));
  const botDeployment = !battleStarted && (room?.snapshot.setup?.redeployment?.next ?? room?.snapshot.setup?.deployment?.next) === 2;
  const opponentThinking = !!(connected && room?.practice && me === 1 && (battleStarted || botDeployment) && !pending &&
    room.attackReview === undefined && !room.snapshot.finished && !room.snapshot.finalScoring && !mySmokescreen && !myDeadlyDemise &&
    !coherenceLosses.length && !openingMorale.length && room.snapshot.attackRollWindow?.owner !== me &&
    (botDeployment || (room.snapshot.preBattle?.next ?? room.snapshot.active) === 2) &&
    (room.snapshot.phase !== 4 || (currentFightMovement(room.snapshot)?.next ?? fightOrder(room.snapshot)?.next) !== me));
  const detachmentSetup = useDetachmentSetup(room?.snapshot.armies?.[me ?? 1] ? room : undefined);
  const selectedModel = focusedModel?.code === room?.code
    ? room?.snapshot.models?.find(model => model.id === focusedModel?.id) : undefined;
  const config = configuration?.code === roomCode ? configuration : undefined;
  const pack = room?.snapshot.missions?.pack ?? config?.pack;
  const pair = primaryPair(room?.snapshot.missions);
  const availableLayouts = config?.layouts.filter(layout => matchesMissionPair(layout.missionPair, pair)) ?? [];
  const waitingDisposition = pack?.stagedSelection && !room?.snapshot.missions?.dispositions;
  const waitingMissions = !!pack && !pack.stagedSelection && !room?.snapshot.missions?.players;
  const canChooseLayout = config && !waitingDisposition && !waitingMissions;
  const recoveryLink = session?.recovery ? new URL('/#recover=' + session.recovery, location.origin).href : '';
  function join(event: FormEvent) {
    event.preventDefault();
    void enter('join', { code });
  }

  const settingsBelowMap = !!(room?.seats === 2 && me && room.snapshot.models?.length && (room.snapshot.layout || battleStarted));
  const lobby = !simulation && !combat && !record && !recovery && (!session || !!invitation && invitation !== session.code);
  const compactHeader = strategy && battleStarted && !lobby && !record && !recovery && !simulation && !combat;
  const identity = session && (
      <div className="room-identity">
        {battleStarted && <button type="button" aria-pressed={strategy} onClick={() => setStrategy(!strategy)}>Интерфейс · {strategy ? 'Strategy' : 'Классика'}</button>}
        <h1>Комната {session.code}</h1>
        <span className="room-connection" data-connected={connected}>{connected ? 'На связи' : 'Подключение…'}</span>
      {recoveryLink && <details><summary>Личная ссылка восстановления</summary>
        <input aria-label="Личная ссылка" readOnly value={recoveryLink} onFocus={event => event.target.select()} />
      </details>}
      <button onClick={() => { localStorage.removeItem('techlab-session'); setSession(null); setRoom(undefined); setConnected(false); }}>К выбору комнаты</button>
      </div>
  );
  const replayPicker = <label className="file">{lobby && <LobbyIcon icon="replay" />}Открыть файл повтора <input type="file" accept=".json,.json.gz,.gz,application/json,application/gzip"
    onChange={event => { const file = event.target.files?.[0]; if (file) void openReplay(file); event.target.value = ''; }} /></label>;
  return <BotGame.Provider value={!!(room && (room.practice || room.codexOpponent) && me === 1 && !lobby && !record)}>
    <DecisionError.Provider value={error || undefined}><PlayerFactions room={record ? undefined : room}><main className={lobby ? 'game-lobby' : session && !record && !recovery && !simulation && !combat ? 'match-shell' : record && !simulation && !combat ? 'replay-shell' : undefined}>
    <header><Brand />
      {compactHeader && identity}
      <nav aria-label="Режим игры">
        <a href="./" aria-current={lobby ? 'page' : undefined}>Сетевая партия</a>
      </nav>
      <GameGuide />
    </header>
    {simulation ? <Simulator /> : combat ? <CombatCalculator /> : <>
    {error && <p role="alert">{error}</p>}
    {!record && room && movementError && <div className="actions movement-rejection" role="alert">
      <span>{movementError.message}</span>
      <button type="button" onClick={() => setUnitRequest({ code: room.code, id: movementError.modelId, locate: true })}>
        Показать модель на поле
      </button>
    </div>}
    {record && current ? <section className="replay-workspace">
      <div className="replay-layout">
        <div className="replay-map">
          {!!current.models?.length && <div className={replayZoom > 100 ? 'board-scroll is-zoomed' : 'board-scroll'}
            role="region" aria-label="Область стола" tabIndex={replayZoom > 100 ? 0 : undefined}>
            <Board snapshot={current} models={current.models} layout={current.layout} zoom={replayZoom} onZoom={setReplayZoom} />
          </div>}
        </div>
        <aside className="replay-sidebar" aria-label="Управление повтором">
          <div className="replay-controls">
            <h1>Повтор партии</h1>
            <div className="replay-bookends">
              <button type="button" disabled={!frame} onClick={() => setFrame(0)}>К началу</button>
              <button type="button" disabled={frame === record.events.length} onClick={() => setFrame(record.events.length)}>К итогу</button>
            </div>
            <p>{frame} / {record.events.length} · Раунд {current.round}{roundHalfLabel(current)} · <span title={officialPhaseNames[current.phase]}>{phases[current.phase]}</span></p>
            <p className="replay-event">{frame ? record.events[frame - 1].label + (record.events[frame - 1].voided ? ' · отменено' : '') : 'Начало партии'}</p>
            <label>Событие повтора <input type="range" min="0" max={record.events.length} value={frame}
              onChange={event => setFrame(Number(event.target.value))} /></label>
            <div className="actions">
              <button disabled={!frame} onClick={() => setFrame(frame - 1)}>Назад</button>
              <button disabled={frame === record.events.length} onClick={() => setFrame(frame + 1)}>Далее</button>
              <button onClick={() => setRecord(undefined)}>Закрыть повтор</button>
            </div>
          </div>
          <ReplayFormations snapshot={current} />
          <ReplayScoring snapshot={current} record={record} frame={frame} onJump={setFrame} />
          <ReplayTurningPoints record={record} onJump={setFrame} />
          <details className="replay-board-details"><summary>Цели и последний выстрел</summary>
            <ObjectiveStatus snapshot={current} />
            {current.lastShot && <ShotResult shot={current.lastShot} />}
          </details>
        </aside>
      </div>
    </section> : recovery ? <section>
      <h1>Возврат в партию</h1>
      <button onClick={() => void enter('recover', { recovery })}>Восстановить место</button>
    </section> : !session || lobby ? <section className="lobby-menu">
      <div className="lobby-edition">Warhammer 40,000</div>
      <h1>Комната партии</h1>
      <div className="lobby-modes">
        <button type="button" className="lobby-primary" disabled={loadingBot} onClick={() => {
          setLoadingBot(true);
          void enter('create', { practice: 'listhammer' }).finally(() => setLoadingBot(false));
        }}><LobbyIcon icon="fly" />{loadingBot ? 'Подбираем ростер…' : 'Играть против бота'}</button>
        <button onClick={() => void enter('create', {})}><LobbyIcon icon="duel" />Играть против человека</button>
        <LocalCodexSetup create={body => enter('create', body)} />
        <button type="button" onClick={() => { location.hash = 'watch=new'; }}><LobbyIcon icon="watch" />Смотреть матч двух ботов</button>
      </div>
      <form className="lobby-join" onSubmit={join}><label htmlFor="join-code">Код комнаты</label>
        <input id="join-code" placeholder="Код или ссылка" value={code} onChange={event => setCode(parseRoomCode(event.target.value))} required pattern="[a-fA-F0-9]{10}" title="Введите 10 символов кода или вставьте приглашение" />
        <button disabled={!code}>Присоединиться</button></form>
      {replayPicker}
    </section> : <section className="match-room">
      {!compactHeader && identity}
      {room?.practice && !room.codexOpponent && <OpponentThinking provider="Бот" waiting={opponentThinking}
        pause={connected && botPause?.code === room.code && botPause.version === room.version ? botPause.reason : undefined} />}
      {room?.codexOpponent && <OpponentThinking provider="Codex" waiting={connected && me === 1 && room.codexWaiting === true} />}
      {room?.codexOpponent && <div className="room-codex">
        <strong>Соперник: локальный Codex</strong>
        <p>Откройте Codex в корне проекта и отправьте в одной сессии: <code>$techlab-game {session.code}</code></p>
      </div>}
      {(room?.practice === 'listhammer' || room?.codexOpponent) && room.snapshot.botRosterSource && <p>Ростер соперника · {room.snapshot.botRosterSource.faction}
        {' · '}{room.snapshot.rosterDetachments?.[2]?.join(', ')}{' · '}
        <a href={room.snapshot.botRosterSource.event} target="_blank" rel="noreferrer">Listhammer · {room.snapshot.botRosterSource.date}</a>
      </p>}
      {room?.practice && room.practice !== 'listhammer' && <p>Противник под управлением ИИ · {{ tyranids: 'Tyranids', knights: 'Imperial Knights',
        'tyranids-incursion': 'Tyranids · Incursion', 'emperors-children': 'Emperor’s Children · Incursion' }[room.practice]}</p>}
      {room && room.seats < 2 && <InvitePanel key={session.code} code={session.code} />}
      {room && <>
        <PhaseAnnouncement key={room.code} snapshot={room.snapshot} me={me} />
        {room.snapshot.preBattle && <div>
          <p>Предбоевые действия · очередь — {playerLabel(room.snapshot.preBattle.next, me)}</p>
          {room.snapshot.preBattle.next === me && <DecisionPrompt title="Предбоевые действия" active={connected && !pending}>{viewMap => <div className="prebattle-options">
            {[...scouts].flatMap(([unit, members]) => {
              const model = members[0];
              const range = scoutRange(room.snapshot, me, members);
              const reserves = !range && scoutReserveOption(room.snapshot, me, model.id);
              if (!range && !reserves) return [];
              return [<button key={unit} type="button" disabled={!connected || !!pending} onClick={() => {
                setUnitRequest({ code: room.code, id: model.id });
                viewMap();
              }}><span>Scouts · {model.unit}</span> <strong>· {range ? range + '″' : 'из резерва'}</strong></button>];
            })}
            <button type="button" disabled={!connected || !!pending} onClick={() => act({ type: 'passPreBattle' })}>
              Пропустить предбоевое действие
            </button>
            <details><summary>Записать другое предбоевое действие</summary><form onSubmit={event => {
            event.preventDefault();
            const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
            if (note) act({ type: 'preBattleAction', note });
          }}>
            <label>Выполненное действие <input name="note" required maxLength={200} /></label>
            <button disabled={!connected || !!pending}>Записать и передать очередь</button>
          </form></details></div>}</DecisionPrompt>}
        </div>}
        {me && <ArmyAbilitySetup snapshot={room.snapshot} me={me} connected={connected} act={act} />}
        {room.seats === 2 && me && !battleStarted && room.snapshot.armies?.[me] &&
          <DetachmentSetup setup={detachmentSetup} me={me} connected={connected} act={act} />}
        {!battleStarted && <aside className="setup-brief" aria-label="Готовность к партии">
          {([1, 2] as const).map(seat => {
            const army = room.snapshot.armies?.[seat];
            const points = army?.reduce((sum, unit) => sum + (unit.points ?? 0), 0);
            return <div key={seat}>
              <strong>{seat === 2 && (room.practice || room.codexOpponent) ? room.codexOpponent ? 'Codex' : 'Бот' : playerLabel(seat, me)}</strong>
              <span>{army?.length ? army.length + ' отр. · ' + (army.every(unit => unit.points !== undefined)
                ? points + ' очков' : 'очки указаны не у всех отрядов') : 'Ростер не подтверждён'}</span>
            </div>;
          })}
          <div><strong>Условия матча</strong><span>{waitingDisposition ? 'Ожидается Force Disposition обеих сторон'
            : waitingMissions ? 'Ожидается выбор миссий'
              : room.snapshot.layout?.name ?? (config?.layouts.length ? 'Выберите раскладку' : 'Без заданной раскладки')}</span></div>
        </aside>}
        {detachmentSetup.ready && room.seats === 2 && me && !room.snapshot.missions?.players && !battleStarted &&
          (!pack?.stagedSelection || !room.snapshot.missions?.dispositions) &&
          <Missions room={room} me={me} connected={connected} act={act} />}
        {(battleStarted || detachmentSetup.ready) && room.snapshot.armies?.[1] && room.snapshot.armies?.[2] && !room.snapshot.finished && <div className={battleStarted ? 'actions' : 'preparation-step'}>
          {!room.snapshot.setup && room.snapshot.round === 1 && room.snapshot.phase === 0 && room.snapshot.active === 1 && <>
            {configurationError && <p role="alert">{configurationError}</p>}
            {waitingDisposition && <p>Дождитесь подтверждения Force Disposition обоими игроками.</p>}
            {canChooseLayout && <DecisionPrompt key={room.snapshot.layout?.id ? 'roll-sides' : 'choose-map'}
              title={!room.snapshot.layout && config.layouts.length ? 'Выберите раскладку' : 'Бросьте кубики за стороны'}
              active={connected && !pending && (availableLayouts.length > 0 || config.layouts.length === 0)}>
            <div className="match-choices">
            {pair && <div className="mission-pair">
              {([1, 2] as const).map(side => <div key={side}>
                <small>{playerLabel(side, me)} · Основная миссия</small>
                <strong>{pair[side - 1]}</strong>
              </div>)}
            </div>}
            {!!config.layouts.length ? <>
              {availableLayouts.length ? <label>Раскладка <select disabled={!connected || !!pending}
                value={room.snapshot.layout?.id ?? ''} onChange={event => {
                  if (event.target.value) act({ type: 'chooseLayout', id: event.target.value });
                }}>
                <option value="">Выберите карту</option><option value=":random:">Случайная раскладка</option>
                {availableLayouts.map(layout => <option key={layout.id} value={layout.id}>
                  {layout.variant ? layout.variant + ' · ' : ''}{layout.name}
                </option>)}
              </select></label> : <p>Для этой пары первичных миссий в загруженном паке нет раскладки.</p>}
            </> : <p>Раскладка не задана. Победитель броска выберет сторону.</p>}
            {(room.snapshot.layout || config.layouts.length === 0) &&
              <button disabled={!connected || !!pending} onClick={() => act({ type: 'rollSides' })}>Ролл-офф за стороны</button>}
            </div>
            </DecisionPrompt>}
          </>}
          {room.snapshot.setup && !room.snapshot.setup.defender && <>
            <span>Выбор стороны · {playerLabel(room.snapshot.setup.sideWinner, me)}</span>
            {room.snapshot.setup.sideWinner === me && <DecisionPrompt title="Выберите сторону"
              detail="Вы выиграли ролл-офф. Выберите атакующего или защитника." active={connected && !pending}>
              <div className="mission-pair">
              <button disabled={!connected || !!pending} onClick={() => act({ type: 'chooseRole', role: 'attacker' })}>Выбрать атакующего</button>
              <button disabled={!connected || !!pending} onClick={() => act({ type: 'chooseRole', role: 'defender' })}>Выбрать защитника</button>
              </div>
            </DecisionPrompt>}
          </>}
          {room.snapshot.setup?.defender && <span>Защитник · {playerLabel(room.snapshot.setup.defender, me)}</span>}
          {room.snapshot.setup?.defender && !room.snapshot.firstPlayer && !factionWarlords.length &&
            !room.snapshot.setup.redeployment?.next &&
            (!room.snapshot.missions?.pack.stagedSelection || room.snapshot.setup.redeployment?.next === null) &&
            ((!room.snapshot.layout?.zones && !room.snapshot.missions && !room.snapshot.setup.deployment) || room.snapshot.setup.deployment?.next === null) &&
            <DecisionPrompt title="Подтвердите расстановку" detail="После подтверждения обоих игроков сервер бросит за первый ход."
              active={connected && !pending && !room.snapshot.setup.ready.includes(me!)}>
              {me && <DeploymentSummary room={room} me={me} />}
              <button disabled={!connected || !!pending || room.snapshot.setup.ready.includes(me!)}
                onClick={() => act({ type: 'readyForFirstTurn' })}>Подтвердить расстановку</button>
            </DecisionPrompt>}
          {room.snapshot.firstPlayer && <span>Первый ход · {playerLabel(room.snapshot.firstPlayer, me)}</span>}
        </div>}
        {detachmentSetup.ready && room.seats === 2 && factionWarlords.length > 0 && <DecisionPrompt title="Выберите Warlord"
          detail={factionWarlords.some(model => roundCpWarlordRule(room.snapshot, model)) ?
            'Warlord с Da Boss или Transhuman Strategist приносит 1 дополнительный CP в начале боевого раунда.' : undefined}>
          <div className="actions">
            {factionWarlords.map(model => {
              const rule = roundCpWarlordRule(room.snapshot, model);
              return <button type="button" key={model.id} disabled={!connected}
              onClick={() => act({ type: 'selectFactionWarlord', id: model.id })}>
              {model.name} · {model.id.split('-').slice(0, 2).join('-')}{rule && ' · ' + rule}
              </button>;
            })}
          </div>
        </DecisionPrompt>}
        {detachmentSetup.ready && room.seats === 2 && me && !battleStarted && <>
          {pack?.stagedSelection && room.snapshot.missions?.dispositions && room.snapshot.setup?.defender &&
            !room.snapshot.missions.players && <Missions room={room} me={me} connected={connected} act={act} />}
          <Deployment room={room} me={me} connected={connected} act={act} />
        </>}
        {strategy && battleStarted && room.seats === 2 && me && <div className="match-score-panel">
          <Scoreboard snapshot={room.snapshot} events={room.events} controls={{ me, connected, act }} compact />
        </div>}
        {battleStarted && me && room.snapshot.finalScoring && !room.snapshot.finished &&
          <div className="final-review">
            <MatchFinishControls room={room} me={me} connected={connected} act={act} />
          </div>}
        {battleStarted && room.snapshot.finished && <div className="match-outcome" role="status">
          <strong>{resultLabel(room.snapshot)}</strong>
          {me && <span className="outcome-score">Я · {totalPoints(room.snapshot.scores?.[me])} VP
            {' / '}Оппонент · {totalPoints(room.snapshot.scores?.[me === 1 ? 2 : 1])} VP</span>}
          <span>Партия завершена · {room.snapshot.finished}</span>
          <a href={'/api/rooms/' + room.code + '/replay'} download>Сохранить повтор</a>
        </div>}
        {battleStarted && !room.snapshot.finished && !room.snapshot.finalScoring && <div className="turn-panel room-turn-panel">
          {battleStarted && <>
            {strategy && !room.snapshot.preBattle && <ol className="strategy-phases" aria-label="Фазы хода">
              {phases.map((name, index) => <li key={name} aria-current={room.snapshot.phase === index ? 'step' : undefined}>{name}</li>)}
            </ol>}
            <h2 title={room.snapshot.preBattle ? undefined : officialPhaseNames[room.snapshot.phase]}>
              {room.snapshot.preBattle ? 'Предбоевые действия' : phases[room.snapshot.phase]}
            </h2>
            {!room.snapshot.preBattle && <p>Раунд {room.snapshot.round}{roundHalfLabel(room.snapshot)} · {room.snapshot.active === me ? 'Мой ход' : 'Ход оппонента'}</p>}
            {mySmokescreen && <span role="status">Твоё решение · Smokescreen · {mySmokescreen.unit}</span>}
          </>}
          <div className="actions">
            {me && canWarCry(room.snapshot, me) && <DecisionPrompt title="War Cry" active={connected}>
              <button type="button" disabled={!connected} onClick={() => act({ type: 'warCry', use: true })}>Waaagh! · War Cry</button>
              <button type="button" disabled={!connected} onClick={() => act({ type: 'warCry', use: false })}>Пропустить War Cry</button>
            </DecisionPrompt>}
            {me && active && canWarCry(room.snapshot, me === 1 ? 2 : 1) && <p role="status">Соперник решает, применять ли War Cry</p>}
            {me && khorneBlessingWindow(room.snapshot, me) && <DecisionPrompt title="Blessings of Khorne" active={connected}>
              <KhorneBlessingChoice snapshot={room.snapshot} me={me} connected={connected} act={act} />
            </DecisionPrompt>}
            {me && adamantineAvalancheWindow(room.snapshot, me) && (() => {
              const roll = room.snapshot.adamantineAvalanche?.[me];
              const current = roll?.phase === room.snapshot.phaseOpening ? roll : undefined;
              const army = room.snapshot.khorneBlessings?.[me];
              const options = current ? khorneBlessingOptions(current.dice, army?.round === room.snapshot.round ? army.active : []) : [];
              return <DecisionPrompt title="Adamantine Avalanche" detail="Дополнительное благословение для Terminator Squad до конца фазы боя." active={connected}>
                <div className="actions">
                  {current && <span>Кубы · {current.dice.join(', ')}</span>}
                  {options.map(choice => <button type="button" key={choice.name + ':' + choice.count + ':' + choice.value} disabled={!connected}
                    onClick={() => act({ type: 'resolveAdamantineAvalanche', choice })}>{choice.name} · {choice.count}×{choice.value}</button>)}
                  {(!current || !options.length) && <button type="button" disabled={!connected}
                    onClick={() => act({ type: 'resolveAdamantineAvalanche' })}>{current ? 'Продолжить' : 'Бросить 8D6'}</button>}
                </div>
              </DecisionPrompt>;
            })()}
            {me && (room.snapshot.models ?? []).flatMap(source => worldEatersEnhancementOptions(room.snapshot, me, source.id)
              .map(option => <DecisionPrompt key={source.id + ':' + option.rule} title={option.rule} detail={source.name} active={connected}>
                <div className="actions">{option.targets ? option.targets.map(target => <button type="button" key={target.id} disabled={!connected}
                  onClick={() => act({ type: 'useWorldEatersEnhancement', id: source.id, rule: option.rule, target: target.id })}>{target.name}</button>) :
                  <button type="button" disabled={!connected}
                    onClick={() => act({ type: 'useWorldEatersEnhancement', id: source.id, rule: option.rule })}>Применить</button>}
                </div>
              </DecisionPrompt>))}
            {room.snapshot.skullThroneBlessing?.owner === me && me && (() => {
              const offer = room.snapshot.skullThroneBlessing!;
              const rule = 'Skulls for the Skull Throne!';
              const selected = room.snapshot.khorneBlessings?.[me];
              const active = selected?.round === room.snapshot.round ? selected.active : [];
              return <DecisionPrompt title={rule} active={connected}>
                <div className="actions">
                  {offer.dice ? <>
                    <span>Кубы · {offer.dice.join(', ')}</span>
                    <KhorneRerollButtons snapshot={room.snapshot} me={me} connected={connected} act={act} dice={offer.dice} />
                    {khorneBlessingOptions(offer.dice, active).map(choice => <button type="button"
                      key={choice.name + ':' + choice.count + ':' + choice.value} disabled={!connected}
                      onClick={() => act({ type: 'chooseKhorneBlessing', choice })}>
                      {choice.name} · {choice.count}×{choice.value}
                    </button>)}
                  </> : rosterStratagemPayments(room.snapshot, me, [offer.unit], rule).map(payment => <button type="button"
                    key={payment.discount ?? 'cp'} disabled={!connected}
                    onClick={() => act({ type: 'useRosterStratagem', rule, units: [offer.unit], discount: payment.discount })}>
                    Бросок Blessings of Khorne · {payment.label}
                  </button>)}
                  <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseKhorneBlessing' })}>Пропустить</button>
                </div>
              </DecisionPrompt>;
            })()}
            {me && active && khorneBlessingWindow(room.snapshot, me === 1 ? 2 : 1) && <p role="status">Соперник разыгрывает Blessings of Khorne</p>}
            {me && khorneIdolOptions(room.snapshot, me).length > 0 && <DecisionPrompt title="Idols of Khorne" active={connected}>
              <div className="actions">
                {khorneIdolOptions(room.snapshot, me).map(idol => <button type="button" key={idol} disabled={!connected}
                  onClick={() => act({ type: 'selectKhorneIdol', idol })}>{idol}</button>)}
                <button type="button" disabled={!connected} onClick={() => act({ type: 'selectKhorneIdol' })}>Пропустить</button>
              </div>
            </DecisionPrompt>}
            {me && (() => {
              const skull = room.snapshot.worthySkullOffer?.owner === me ? room.snapshot.worthySkullOffer : undefined;
              const blessings = bloodTitheOptions(room.snapshot, me);
              if ((!skull && !blessings.length) || room.snapshot.deadlyDemise?.length || room.snapshot.deadlyDemiseDamage?.length) return null;
              return <DecisionPrompt title={skull ? 'A Worthy Skull' : 'Blood Tithe'} active={connected}>
                <div className="actions">
                  <span>{room.snapshot.bloodTithe?.[me]?.points ?? 0} BTP</span>
                  {skull && !skull.paid ? bloodTitheStratagemOptions(room.snapshot, me, 'A Worthy Skull')
                    .flatMap(option => option.payments.map(payment => <button type="button" key={payment.discount ?? 'cp'} disabled={!connected}
                      onClick={() => act({ type: 'useBloodTitheStratagem', rule: 'A Worthy Skull', source: option.source, discount: payment.discount })}>
                      {option.sourceName} · D3 BTP · {payment.label}
                    </button>)) : blessings.map(blessing => <button type="button" key={blessing} disabled={!connected}
                    onClick={() => act({ type: 'chooseBloodTithe', blessing })}>
                    {blessing} · {bloodTitheBlessings[blessing]} BTP
                  </button>)}
                  <button type="button" disabled={!connected} onClick={() => act({ type: 'chooseBloodTithe' })}>Пропустить</button>
                </div>
              </DecisionPrompt>;
            })()}
            {me && (['Daemonic Fury', 'Blessing of Burning Blood'] as const).map(rule => {
              const options = bloodTitheStratagemOptions(room.snapshot, me, rule);
              return options.length > 0 && <DecisionPrompt key={rule} title={rule} active={connected}>
                {options.flatMap(option => option.payments.map(payment => <button type="button" disabled={!connected}
                  key={[option.source, option.target, payment.discount ?? 'cp'].join(':')}
                  onClick={() => act({ type: 'useBloodTitheStratagem', rule, source: option.source, target: option.target, discount: payment.discount })}>
                  {option.sourceName} → {option.targetName} · {payment.label}
                </button>))}
              </DecisionPrompt>;
            })}
            {me && dreadChoiceWindow(room.snapshot, me) && <DecisionPrompt title={room.snapshot.harbingersOfDread?.[me]?.reroll ?
              'Malevolent Heraldry' : room.snapshot.harbingersOfDread?.[me]?.extra ? 'Paragons of Terror' : 'Harbingers of Dread'} active={connected}>
              <div className="actions" aria-label="Harbingers of Dread">
              {room.snapshot.harbingersOfDread?.[me]?.reroll ? <>
                {room.snapshot.harbingersOfDread[me].reroll!.map((die, index) => <button type="button" key={index} disabled={!connected}
                  onClick={() => act({ type: 'selectDread', reroll: [index as 0 | 1] })}>Перебросить {index + 1} • {die} ({dreadAbilities[die - 1]})</button>)}
                <button type="button" disabled={!connected} onClick={() => act({ type: 'selectDread', reroll: [0, 1] })}>Перебросить оба</button>
                <button type="button" disabled={!connected} onClick={() => act({ type: 'selectDread' })}>Оставить оба</button>
              </> : <>
              {dreadAbilities.filter(choice => !room.snapshot.harbingersOfDread?.[me]?.active.includes(choice)).map(choice =>
                <button type="button" key={choice} disabled={!connected} onClick={() => act({ type: 'selectDread', choice })}>{choice}</button>)}
              {!room.snapshot.harbingersOfDread?.[me]?.extra && <button type="button" disabled={!connected}
                onClick={() => act({ type: 'selectDread', choice: 'random' })}>Dread · бросить 2D6</button>}
              <button type="button" disabled={!connected} onClick={() => act({ type: 'selectDread' })}>Пропустить</button>
              </>}
            </div></DecisionPrompt>}
            {me && active && dreadChoiceWindow(room.snapshot, me === 1 ? 2 : 1) && <p role="status">Соперник разыгрывает Harbingers of Dread</p>}
            {me && imperativeWindow(room.snapshot, me) && <DecisionPrompt title="Doctrina Imperatives" active={connected}><div className="actions" aria-label="Doctrina Imperatives">
              {doctrinaImperatives.map(mode => <button key={mode} type="button" disabled={!connected}
                onClick={() => act({ type: 'selectImperative', mode })}>{mode === 'protector' ? 'Protector Imperative' : 'Conqueror Imperative'}</button>)}
              <button type="button" disabled={!connected} onClick={() => act({ type: 'selectImperative' })}>Пропустить Doctrina Imperatives</button>
            </div></DecisionPrompt>}
            {me && active && imperativeWindow(room.snapshot, me === 1 ? 2 : 1) && <p role="status">Соперник выбирает Doctrina Imperatives</p>}
            {me && (() => {
              const sorcery = kindredSorceryOptions(room.snapshot, me);
              if (sorcery.length) return <DecisionPrompt title="Kindred Sorcery" active={connected}>
                <div className="actions">{sorcery.map(mode => <button key={mode} type="button" disabled={!connected}
                  onClick={() => act({ type: 'selectKindredSorcery', mode })}>{mode}</button>)}
                  <button type="button" disabled={!connected} onClick={() => act({ type: 'selectKindredSorcery' })}>Пропустить</button>
                </div>
              </DecisionPrompt>;
              const modes = combatDoctrineOptions(room.snapshot, me);
              if (!modes.length) return;
              const mission = room.snapshot.rosterDetachments?.[me]?.includes('Ordo Xenos, Alien Hunters');
              const title = mission ? 'Deathwatch Mission Tactics' : 'Combat Doctrines';
              const tactics = { assault: 'Purgatus Tactics', devastator: 'Furor Tactics', tactical: 'Malleus Tactics' };
              return <DecisionPrompt title={title} active={connected}><div className="actions" aria-label={title}>
                {modes.map(mode => <button key={mode} type="button" disabled={!connected}
                  onClick={() => act({ type: 'selectCombatDoctrine', mode })}>
                  {mission ? tactics[mode] : mode[0].toUpperCase() + mode.slice(1) + ' Doctrine'}
                </button>)}
                <button type="button" disabled={!connected} onClick={() => act({ type: 'selectCombatDoctrine' })}>Пропустить</button>
              </div></DecisionPrompt>;
            })()}
            {!pending && active && !room.snapshot.finished && !room.snapshot.finalScoring && !room.snapshot.preBattle && (!room.snapshot.setup || room.snapshot.firstPlayer) &&
              <>
                {transitionIssue && <span role="status">{transitionIssue}</span>}
                <button disabled={!!transitionIssue} title={transitionIssue} onClick={() => act({ type: 'request' })}>Завершить фазу</button>
              </>}
          </div>
        </div>}
        {me && room.snapshot.stratagemTaxWindow && pending?.type !== 'rollback' && <StratagemTaxNotice room={room} me={me} connected={connected} act={act} />}
        {temptingChoices.length > 0 && <DecisionPrompt title="Выберите цель для A Tempting Target"
          detail="Соперник получит 5 VP, если будет контролировать эту цель в конце своего хода. Окно можно свернуть, чтобы свериться с картой."
          active={connected && !pending} priority={4}>
          <div className="actions">{temptingChoices.map(({ index, objective }) => <button type="button" key={index}
            disabled={!connected || !!pending} onClick={() => act({ type: 'selectTemptingTarget', objective: index })}>{objective.name}</button>)}</div>
        </DecisionPrompt>}
        {openingMorale.length > 0 && <DecisionPrompt title={room.snapshot.phase === 4 ? 'Способности в начале фазы боя' : 'Nethershriek Mind-Eater'} priority={6}
          detail={room.snapshot.phase === 4 ? 'Чтобы продолжить фазу, разыграйте обязательные проверки Battle-shock.' :
            'Выберите видимый отряд в 12″. За провал Battle-shock он получит 3 смертельные раны.'}
          active={connected}>
          {openingMorale.map(({ model, option }) => <fieldset key={option.key}>
            <legend>{option.rule} · {model.unit}</legend>
            {option.targets.map(target => {
              const action = { type: 'useMoraleAbility' as const, id: model.id, rule: option.rule, target: target.key,
                visible: option.visible ? true as const : undefined };
              return <div className="actions" key={target.key}>
                <button type="button" disabled={!connected} onClick={() => act(action)}>{target.name}</button>
                {!!target.units.length && <button type="button" disabled={!connected}
                  onClick={() => act({ ...action, external: true })}>Внешние кубы</button>}
              </div>;
            })}
          </fieldset>)}
        </DecisionPrompt>}
        {me && room.snapshot.forcedMoraleWindow && pending?.type !== 'rollback' &&
          <ForcedMoraleNotice snapshot={room.snapshot} me={me} connected={connected} act={act} />}
        {coherenceLosses.length > 0 && <DecisionPrompt title="Восстановите когеренцию"
          detail="Сверните окно, наведите курсор на подсвеченный токен и нажмите Del. Повторное нажатие снимает отметку. Нажмите «Завершить», чтобы проверить расстановку и снять потери."
          priority={5}>
          <ul>{coherenceLosses.map(({ group, count }) => <li key={group[0].id}>
            {group[0].unit} · отмечено {group.filter(model => markedLosses.includes(model.id)).length} из {count}
          </li>)}</ul>
          {finishLosses}
        </DecisionPrompt>}
        {me && <BattleShockStep key={room.code + ':' + (latestRollback ?? '')} room={room} me={me}
          connected={connected} act={act} />}
        {me && room.snapshot.darkPactTest && room.snapshot.darkPactTest.owner !== me && <p role="status">
          Dark Pacts · {room.snapshot.darkPactTest.dice.join(' + ')} · Ld {room.snapshot.darkPactTest.leadership}+
          {room.snapshot.darkPactTest.resolved
            ? room.snapshot.floatingDeathDamage ? ' · распределяются смертельные раны' : ' · соперник выбирает эффект'
            : ' · соперник решает, перебрасывать ли Leadership'}
        </p>}
        {me && <YieldChoices snapshot={room.snapshot} me={me} connected={connected} act={act} />}
        {me && room.snapshot.manualAttack?.sigilRetarget && <SigilRetarget plan={room.snapshot.manualAttack.sigilRetarget}
          own={room.snapshot.manualAttack.owner === me} connected={connected} error={error} act={act} />}
        {pending && me && ((!room.snapshot.stratagemTaxWindow && !room.snapshot.yieldCommand && !room.snapshot.forcedMoraleWindow &&
          !room.snapshot.proximityMove?.options.some(option => option.rule === 'Reactive Disembarkation')) || pending.type === 'rollback') && <Approval key={room.code + pending.type} room={room} pending={pending} me={me}
          connected={connected} error={error} act={act}
          missionScoring={pending.type === 'transition' && pending.endTurn && pending.missionsSettled && room.snapshot.missions?.players ? <>
            <Scoreboard snapshot={room.snapshot} events={room.events} controls={{ me, connected, act }} />
            <Missions room={room} me={me} connected={connected} act={act} compact endTurnScoring />
          </> : undefined} />}
        {room.seats === 2 && me && <div className={room.snapshot.layout || battleStarted ? 'match-workspace match-table' : 'match-setup'}>
          {!(strategy && battleStarted) && (room.snapshot.layout || room.snapshot.missions?.players || battleStarted) && <div className="match-score-panel">
            <Scoreboard snapshot={room.snapshot} events={room.events} controls={{ me, connected, act }} compact />
          </div>}
          <div className="match-field">
            <Battlefield room={room} me={me} packDispositions={pack?.dispositions}
              strategy={strategy && battleStarted ? {
                mission: pair?.[me - 1],
                select: id => setUnitRequest({ code: room.code, id, locate: true })
              } : undefined}
              templates={templates} actOnTemplates={actOnTemplates}
              movementError={movementError}
              attackDraft={attackDraft}
              coherenceRemoval={coherenceLosses.length ? {
                eligible: eligibleLosses, marked: new Set(markedLosses), onMark: markLosses,
                controls: <div className="actions coherence-removal-toolbar" role="status">
                  <strong>Потери за когеренцию · {markedLosses.length}/{requiredLosses}</strong>
                  {finishLosses}
                </div>,
              } : undefined}
              patronSelection={patronSelection} onPatronSelection={selectPatrons}
              secondaryArea={secondaryArea?.code === room.code ? secondaryArea : undefined}
              onClearSecondaryArea={() => setSecondaryArea(undefined)}
              shareMovement={shareMovement} remoteMovement={movementPreviews[me === 1 ? 2 : 1]}
              undoLast={lastAction ? { label: lastAction.label, enabled: connected && pending?.type !== 'rollback',
                run: () => act({ type: 'rollback', target: lastAction.version }) } : undefined}
              redoLast={redoAvailable ? () => act({ type: 'redoRollback' }) : undefined}
              unitRequest={unitRequest?.code === room.code ? unitRequest : undefined}
              onFocusUnit={id => {
                setFocusedModel(id ? { code: room.code, id } : undefined);
                targetProfile(id);
              }}
              onToggleProfile={id => targetProfile(id, 'toggle')}
              onPlanAttack={(attacker, target, firingDeck) => setMapAttackRequest({ code: room.code,
                turn: [room.snapshot.round, room.snapshot.active, room.snapshot.phase].join(':'), attacker, target, firingDeck })}
              onPlanOverwatch={(attacker, option) => {
                if (!patronDraftKey) return;
                setMapAttackRequest(undefined);
                setOverwatchRequest({ scope: patronDraftKey, id: crypto.randomUUID(), attacker, option });
              }}
              referenceControls={<>
                {room.snapshot.missions?.players && <TableDrawer label="Миссии" closeLabel="Закрыть миссии">
                  {close => <Missions room={room} me={me} connected={connected} act={act} compact
                    highlighted={secondaryArea?.code === room.code ? secondaryArea : undefined}
                    onToggleArea={selection => {
                      setSecondaryArea(previous => previous?.code === room.code && previous.player === selection.player &&
                        previous.card === selection.card ? undefined : { code: room.code, ...selection });
                      close();
                    }} />}
                </TableDrawer>}

                <LatestAttackReport key={room.code} roomCode={room.code} shot={room.snapshot.lastShot} models={room.snapshot.models}
                  rollback={latestRollback} review={me === 1 ? room.attackReview : undefined}
                  choosingModel={room.snapshot.attackRollWindow?.stage === 'casualty' && room.snapshot.attackRollWindow.owner === me}
                  connected={connected} onContinue={continueAfterAttack} />
                {([me, me === 1 ? 2 : 1] as Seat[]).map(player => <TableDrawer key={player}
                  label={playerLabel(player, me)} edge={player === me ? 'left' : 'right'}
                  independent closeLabel="Закрыть реестр">
                  {close => <ArmyPanel code={room.code} snapshot={room.snapshot} player={player} me={me} connected={connected}
                    act={act} focusedUnit={selectedModel?.id.split('-').slice(0, 2).join('-')}
                    onSelectUnit={id => {
                      setUnitRequest({ code: room.code, id });
                      close();
                    }} />}
                </TableDrawer>)}
              </>}
              profileControls={([me, me === 1 ? 2 : 1] as Seat[]).map(player => {
                  const target = profileTargets[player];
                  const model = target?.code === room.code ? room.snapshot.models?.find(entry => entry.id === target.id) : undefined;
                  return <TableDrawer key={'profile-' + player + '-' + (model?.id ?? '')}
                    label={player === me ? 'Показать профиль' : 'Показать профиль соперника'}
                    hideTrigger
                    disabled={!model} panelEdge={player === me ? 'left' : 'right'} independent toggleRequest={model ? target?.request : undefined}>
                    {close => model && <ModelDatasheet code={room.code} snapshot={room.snapshot}
                      id={model.id} me={me} onClose={close} />}
                  </TableDrawer>;
                })}
              otherSettings={<>
              {battleStarted && !room.snapshot.finished && <details>
                <summary>Кубы Battle-shock</summary>
                <label><input type="checkbox" checked={room.snapshot.externalForcedMorale?.[me] === true}
                  disabled={!connected || pending?.type === 'rollback'} onChange={event =>
                    act({ type: 'setForcedMoraleDice', external: event.target.checked })} /> Предлагать внешние кубы для моих принудительных проверок</label>
              </details>}
              {battleStarted && <Shooting key={plannedOverwatch?.id ?? room.code + ':' + room.snapshot.phase} snapshot={room.snapshot} me={me} connected={connected} act={act}
                onAttackDraft={setAttackDraft}
                overwatchRequest={plannedOverwatch}
                patronSelection={patronSelection} onPatronSelection={selectPatrons}
                mapAttackRequest={mapAttackRequest?.code === room.code &&
                  mapAttackRequest.turn === [room.snapshot.round, room.snapshot.active, room.snapshot.phase].join(':') ? mapAttackRequest : undefined} />}
              {battleStarted && !room.snapshot.finalScoring && !room.snapshot.finished && <MatchFinishControls room={room} me={me} connected={connected} act={act} />}
                <a href={'/api/rooms/' + session.code + '/replay'}>Скачать повтор</a>
                {settingsBelowMap && replayPicker}
              </>}
              layouts={config?.layouts} stagedSelection={pack?.stagedSelection ?? (config ? false : undefined)}
              connected={connected} act={act} />
          </div>

        </div>}
        {(room.seats !== 2 || !me) && <MatchJournal key={room.code} room={room} connected={connected} act={act} />}
        {!settingsBelowMap && <a href={'/api/rooms/' + session.code + '/replay'}>Скачать повтор</a>}
      </>}
    </section>}
    {!lobby && !record && !settingsBelowMap && replayPicker}
    </>}
  </main></PlayerFactions></DecisionError.Provider></BotGame.Provider>;
}

function Root() {
  const readWatchedGame = () => new URLSearchParams(location.hash.slice(1)).get('watch');
  const [watchedGame, setWatchedGame] = useState(readWatchedGame);
  useEffect(() => {
    const update = () => setWatchedGame(readWatchedGame());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  if (watchedGame === 'new') return <SelfPlaySetup />;
  return watchedGame ? <SelfPlaySpectator key={watchedGame} code={watchedGame} /> : <App />;
}

createRoot(document.getElementById('root')!).render(<DecisionQueue><GameErrors><Root /></GameErrors></DecisionQueue>);
