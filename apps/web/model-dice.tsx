import { Fragment, useState } from 'react';
import { canReroll, matchesDiceSelection, manualExtremeDiceOption, type ExtremeDiceMode, type Command, type PlayerDiceStats, type Seat, type Snapshot } from '@techlab/protocol';

type Selection = Extract<Command['action'], { type: 'rerollDice' }>['selection'];
type Dice = NonNullable<NonNullable<Snapshot['dicePools']>[Seat]>['dice'];
const faces = [1, 2, 3, 4, 5, 6];
const pipPositions = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
const presets = [1, 2, 3, 4, 5, 10, 15, 20];
const hitEffects = [
  { name: 'Сусы', sustained: true, lethal: false },
  { name: 'Леталы', sustained: false, lethal: true },
  { name: 'Сусы + леталы', sustained: true, lethal: true },
].flatMap(effect => ([6, 5] as const).map(threshold => ({ ...effect, threshold })));

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const signedNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1, signDisplay: 'exceptZero' });

function DiceEstimate({ label, stats }: { label: string; stats?: PlayerDiceStats }) {
  const d6 = stats?.d6?.count ?? 0, d3 = stats?.d3?.count ?? 0;
  const count = d6 + d3;
  if (!count) return <div><span>{label}</span><small>Пока нет бросков</small></div>;
  const sum = (stats?.d6?.sum ?? 0) + (stats?.d3?.sum ?? 0);
  const expected = d6 * 3.5 + d3 * 2;
  const delta = sum - expected;
  const deviations = delta / Math.sqrt((d6 * 35 + d3 * 8) / 12);
  const direction = delta > 0 ? 'выше ожидаемого' : delta < 0 ? 'ниже ожидаемого' : 'на уровне ожидаемого';
  return <div title={direction + ' · σ — стандартное отклонение суммы честных кубиков'}>
    <span>{label} · {count} куб.</span>
    <small>{number.format(sum)} / {number.format(expected)} ожид. · {signedNumber.format(deviations)}σ</small>
  </div>;
}

function DiceStatistics({ snapshot, player }: { snapshot: Snapshot; player: Seat }) {
  const last = snapshot.dicePools?.[player]?.lastRoll;
  return <div className="dice-statistics" role="group" aria-label="Статистика бросков">
    {last && <DiceEstimate label="Последний бросок" stats={{ d6: last }} />}
    <DiceEstimate label={snapshot.diceStatsPartial ? 'С начала учёта' : 'За партию'} stats={snapshot.diceStats?.[player]} />
  </div>;
}

function DiceBuckets({ dice, face, onSelect }: { dice: Dice; face?: number; onSelect?: (value: number) => void }) {
  return <div className="dice-buckets" role="group" aria-label="Корзины результатов" aria-live="polite">
    {faces.map(value => {
      const count = dice.filter(die => die.value === value).length;
      const contents = <>
        <span className="die">{value}</span><strong>×{count}</strong><small>Сумма {value * count}</small>
        {!!count && <span className="dice-bucket-faces" aria-hidden="true">
          {Array.from({ length: count }, (_, index) => <span className="dice-mini-face" key={index}>
            {pipPositions[value - 1].map(pip => <span key={pip} style={{
              gridRow: Math.floor((pip - 1) / 3) + 1, gridColumn: (pip - 1) % 3 + 1,
            }} />)}
          </span>)}
        </span>}
      </>;
      return onSelect
        ? <button className="dice-bucket" type="button" key={value} aria-label={'Значение ' + value + ' · кубиков ' + count + ' · сумма ' + value * count}
          aria-pressed={value === face} onClick={() => onSelect(value)}>{contents}</button>
        : <div className="dice-bucket" key={value}>{contents}</div>;
    })}
  </div>;
}

function ExtremeDice({snapshot,owner,me,connected,act}:{snapshot:Snapshot;owner:Seat;me?:Seat;connected?:boolean;act?:(action:Command['action'])=>void}) {
  const [mode,setMode]=useState<ExtremeDiceMode>('highest');
  const pool=snapshot.dicePools?.[owner];
  const option=me!==undefined ? manualExtremeDiceOption(snapshot,me,owner) : undefined;
  if(!pool||(!pool.extremeChoice&&!option))return null;
  return <div className="actions" role="group" aria-label="Выбор крайнего кубика">
    {pool.extremeChoice && <output aria-live="polite" aria-label="Выбранный крайний кубик">
      {pool.extremeChoice.mode==='highest'?'Наибольший':'Наименьший'} · №{pool.extremeChoice.index+1} = {pool.extremeChoice.value}
    </output>}
    {option&&act&&<>
      <button type="button" disabled={!connected} aria-pressed={mode==='highest'} onClick={()=>setMode('highest')}>Наибольший</button>
      <button type="button" disabled={!connected} aria-pressed={mode==='lowest'} onClick={()=>setMode('lowest')}>Наименьший</button>
      {option[mode].map(index=><button key={index} type="button" disabled={!connected}
        aria-label={'Выбрать кубик №'+(index+1)+' · '+pool.dice[index].value}
        aria-pressed={pool.extremeChoice?.mode===mode&&pool.extremeChoice.index===index}
        onClick={()=>act({type:'selectExtremeDie',owner,model:pool.model,mode,index})}>
        №{index+1} · {pool.dice[index].value}
      </button>)}
    </>}
  </div>;
}
export function SharedDice({ snapshot, player, me, connected, act }: {
  snapshot: Snapshot; player: Seat; me?:Seat;connected?:boolean;act?:(action:Command['action'])=>void;
}) {
  const pool = snapshot.dicePools?.[player];
  if (!pool && !snapshot.diceStats?.[player]) return null;
  const name = snapshot.models?.find(model => model.id === pool?.model)?.name;
  return <section className="model-dice" aria-label="Кубики соперника">
    <h3>Бросок соперника{name && ' · ' + name}</h3>
    <DiceStatistics snapshot={snapshot} player={player} />
    {pool && <DiceBuckets dice={pool.dice} />}
    {pool && <ExtremeDice snapshot={snapshot} owner={player} me={me} connected={connected} act={act} />}
  </section>;
}

export function ModelDice({ snapshot, model, me, connected, act }: {
  snapshot: Snapshot; model?: NonNullable<Snapshot['models']>[number]; me: Seat; connected: boolean;
  act: (action: Command['action']) => void;
}) {
  const [count, setCount] = useState(0);
  const [face, setFace] = useState(1);
  const [effect, setEffect] = useState<(typeof hitEffects)[number]>();
  const [hitTarget, setHitTarget] = useState(3);
  const [sustained, setSustained] = useState(1);
  const modelId = model?.id ?? null;
  const pool = snapshot.dicePools?.[me];
  const dice = pool?.dice ?? [];
  const criticalHits = effect ? dice.filter(die => die.value >= effect.threshold).length : 0;
  const hits = effect ? dice.filter(die => die.value >= effect.threshold ||
    (die.value > 1 && die.value >= hitTarget)).length : 0;
  const bonusHits = effect?.sustained ? criticalHits * sustained : 0;
  const autoWounds = effect?.lethal ? criticalHits : 0;
  const woundRolls = hits + bonusHits - autoWounds;
  const previousModel = pool && pool.model !== modelId
    ? snapshot.models?.find(entry => entry.id === pool.model)?.name ?? 'стол'
    : undefined;
  const allowed = connected && !snapshot.finished && !snapshot.finalScoring;
  const choices: { title: string; selection: Selection }[] = [
    { title: 'все', selection: { mode: 'all' } },
    { title: 'только ' + face, selection: { mode: 'equal', value: face } },
    { title: face + ' и меньше', selection: { mode: 'below', value: face } },
    { title: face + ' и больше', selection: { mode: 'above', value: face } },
  ];
  return <section className="model-dice" aria-label={model ? 'Кубики выбранной модели' : 'Кубики на столе'}>
    <h3>Кубики{model && ' · ' + model.name}</h3>
    <div className="actions">
      {presets.map(value => <button type="button" key={value} disabled={count + value > 100}
        aria-label={'Добавить ' + value + ' D6'} onClick={() => setCount(previous => Math.min(100, previous + value))}>+{value}</button>)}
      <output aria-label="Кубиков к броску">{count} D6</output>
      <button type="button" disabled={dice.length ? !allowed : !count}
        onClick={() => {
          setCount(0);
          setFace(1);
          setEffect(undefined);
          if (pool) act({ type: 'clearDice', model: pool.model });
        }}>Очистить</button>
      <button type="button" className="model-dice-roll" disabled={!allowed || !count}
        onClick={() => {
          setEffect(undefined);
          act({ type: 'roll', count, model: modelId });
        }}>Бросить</button>
    </div>
    <DiceStatistics snapshot={snapshot} player={me} />
    {pool && !!dice.length && <>
      {previousModel && <small>Текущий бросок · {previousModel}</small>}
      <div className="dice-results-layout">
        <DiceBuckets dice={dice} face={face} onSelect={setFace} />
        <ExtremeDice snapshot={snapshot} owner={me} me={me} connected={allowed} act={act} />
        <div className="dice-hit-effects" role="group" aria-label="Эффекты критических попаданий">
          {hitEffects.map(option => <button type="button" key={option.name + option.threshold}
            aria-pressed={effect === option}
            onClick={() => setEffect(effect === option ? undefined : option)}>
            {option.name} {option.threshold}+
          </button>)}
        </div>
      </div>
      {effect && <div className="dice-hit-summary">
        <div className="actions">
          <label>Попадание на <select value={hitTarget} onChange={event => setHitTarget(Number(event.target.value))}>
            {[2, 3, 4, 5, 6, 7].map(value => <option key={value} value={value}>{value}+</option>)}
          </select></label>
          {effect.sustained && <label>Sustained Hits <select value={sustained}
            onChange={event => setSustained(Number(event.target.value))}>
            {faces.map(value => <option key={value} value={value}>{value}</option>)}
          </select></label>}
        </div>
        <output aria-live="polite">
          Криты: {criticalHits} · Доп. попадания: {bonusHits} · Автораны: {autoWounds} · Кубиков на ранение: {woundRolls}
        </output>
        <button type="button" disabled={!woundRolls || woundRolls > 100} onClick={() => setCount(woundRolls)}>
          Подготовить бросок на ранение
        </button>
      </div>}
      <div className="dice-selection-actions" role="group" aria-label="Действия с корзинами">
        <strong>Бросить</strong>
        <strong>Перебросить</strong>
        {choices.map(({ title, selection }) => {
        const selectedCount = dice.filter(die => matchesDiceSelection(die.value, selection)).length;
        const rerollCount = dice.filter(die => canReroll(die, selection)).length;
        const caption = title[0].toUpperCase() + title.slice(1);
        return <Fragment key={selection.mode}>
          <button type="button" disabled={!allowed || !selectedCount}
            aria-label={'Бросить ' + title + ' · ' + selectedCount}
            title="Заменить текущие результаты броском выбранных кубиков"
            onClick={() => {
              setEffect(undefined);
              act({ type: 'roll', count: selectedCount, model: pool.model });
            }}>{caption} · {selectedCount}</button>
          <button type="button" disabled={!allowed || !rerollCount}
            aria-label={'Перебросить ' + title + ' · ' + rerollCount}
            title="Перебросить выбранные кубики и сохранить остальные результаты"
            onClick={() => act({ type: 'rerollDice', model: pool.model, selection })}>{caption} · {rerollCount}</button>
        </Fragment>;
      })}
      </div>
    </>}
  </section>;
}
