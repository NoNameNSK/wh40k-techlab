import { useState } from 'react';
import { useGameError } from './game-errors';
import { roster, type Roster } from '@techlab/protocol';
import { objectiveProfiles, simulateObjectives } from './simulation-engine';

type Army = { name: string; roster: Roster };
const sides = [0, 1] as const;
const sample = (name: string, movement: number, oc: number): Army => ({
  name,
  roster: Array.from({ length: 4 }, (_, index) => ({
    name: 'Отряд ' + (index + 1),
    models: [{ name, count: 5, movement, oc, wounds: 1, footprint: null, keywords: [] }],
  })),
});

export function Simulator() {
  const [armies, setArmies] = useState<[Army | null, Army | null]>([null, null]);
  const [runs, setRuns] = useState(200);
  const [seed, setSeed] = useState(42);
  const [error, setError] = useGameError();
  const [result, setResult] = useState<ReturnType<typeof simulateObjectives>>();
  async function load(file: File, side: 0 | 1) {
    setError('');
    try {
      if (file.size > 8_000_000) throw new Error('Размер файла превышает 8 МБ.');
      const data: unknown = JSON.parse(await file.text());
      const pair = Array.isArray(data) && data.length === 2 && data.every(Array.isArray);
      const parsed = (pair ? data : [data]).map((entry: unknown) => {
        const value = roster.safeParse(entry);
        if (!value.success) throw new Error('Нужен JSON одного нормализованного ростера или массив из двух таких ростеров.');
        objectiveProfiles(value.data);
        return value.data;
      });
      const name = file.name.replace(/\.json$/i, '');
      setArmies(previous => {
        const next: [Army | null, Army | null] = [...previous];
        if (pair) return [{ name: name + ' · 1', roster: parsed[0] }, { name: name + ' · 2', roster: parsed[1] }];
        next[side] = { name, roster: parsed[0] };
        return next;
      });
      setResult(undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось открыть ростер.');
    }
  }

  return <section className="simulator">
    <h1>Симулятор</h1>
    <p>Сравните два ростера в серии пятираундовых сценариев контроля. Отряды автоматически распределяются между тремя целями.
      За контроль каждой цели в конце раунда начисляется 5 VP.</p>
    <p className="sim-note">Расчёт использует движение и OC. Атаки, потери, способности и террейн в этом сценарии не моделируются.</p>
    <form onSubmit={event => {
      event.preventDefault();
      const [first, second] = armies;
      if (!first || !second) return;
      try {
        setError('');
        setResult(simulateObjectives([first.roster, second.roster], runs, seed));
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Не удалось запустить симуляцию.');
      }
    }}>
      <div className="sim-armies">
        {sides.map(side => <fieldset key={side}>
          <legend>Ростер {side + 1}</legend>
          <label>JSON ростера {side + 1} <input type="file" accept=".json,application/json" onChange={event => {
            const file = event.target.files?.[0];
            if (file) void load(file, side);
            event.target.value = '';
          }} /></label>
          {armies[side] && <p>{armies[side].name} · {armies[side].roster.length} отр.</p>}
        </fieldset>)}
      </div>
      <div className="actions">
        <button type="button" onClick={() => {
          setArmies([sample('Быстрые отряды', 9, 1), sample('Линейные отряды', 5, 2)]);
          setResult(undefined);
          setError('');
        }}>Загрузить пример</button>
        <label>Прогоны <input type="number" min="1" max="1000" required value={runs}
          onChange={event => { setRuns(Number(event.target.value)); setResult(undefined); }} /></label>
        <label>Зерно <input type="number" min="0" max="4294967295" required value={seed}
          onChange={event => { setSeed(Number(event.target.value)); setResult(undefined); }} /></label>
        <button disabled={!armies[0] || !armies[1]}>Запустить</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    {result && <div aria-live="polite">
      <h2>Результаты</h2>
      <p>{result.runs} прогонов · {result.draws} ничьих</p>
      <div className="scoreboard">{sides.map(side => <div key={side} className={'score-card side-' + (side + 1)}>
        <span>{armies[side]?.name}</span>
        <strong>{result.averages[side].toFixed(1)} <small>VP в среднем</small></strong>
        <span>{result.wins[side]} побед · {(100 * result.wins[side] / result.runs).toFixed(1)}%</span>
      </div>)}</div>
      <h3>Средние VP по раундам</h3>
      <ol className="sim-rounds">{result.rounds.map(([first, second], index) =>
        <li key={index}><span>Раунд {index + 1}</span><span>{first.toFixed(1)} : {second.toFixed(1)}</span></li>)}</ol>
    </div>}
  </section>;
}
