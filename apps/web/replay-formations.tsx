import { boardModelProfile, hasKeyword, type Snapshot } from '@techlab/protocol';
import { unitTitle } from './unit-title';

type Models = NonNullable<Snapshot['models']>;

function ModelGroups({ models, snapshot }: { models: Models; snapshot: Snapshot }) {
  const groups = new Map<number, Models>();
  for (const model of models) {
    const index = Number(model.id.split('-')[1]);
    groups.set(index, [...(groups.get(index) ?? []), model]);
  }
  return <ul>{[...groups].map(([index, members]) => {
    const [first] = members;
    const roster = snapshot.armies?.[first.owner]?.[index];
    const names = new Map<string, number>();
    for (const model of members) names.set(model.name, (names.get(model.name) ?? 0) + 1);
    return <li key={index}>
      <b>{roster ? unitTitle(roster) : first.unit}</b> · {members.length}
      {(names.size > 1 || first.name !== first.unit) && <small>
        {[...names].map(([name, count]) => name + ' ×' + count).join(' · ')}
      </small>}
    </li>;
  })}</ul>;
}

export function ReplayFormations({ snapshot }: { snapshot: Snapshot }) {
  if (!snapshot.models?.length) return null;
  return <section className="replay-formations" aria-label="Развёртывание и резервы">
    {([1, 2] as const).map(player => {
      const models = snapshot.models!.filter(model => model.owner === player && model.wounds > 0);
      if (!models.length) return null;
      const formation = snapshot.setup?.formations?.[player] ?? snapshot.setup?.privateFormations?.[player];
      const indexOf = (id: string) => Number(id.split('-')[1]);
      const offBoard = models.filter(model => !model.position);
      const assignments = (formation?.passengers ?? []).filter(({ unit }) => !snapshot.arrivals?.[player + '-' + unit]);
      const transported = new Set(assignments.map(entry => entry.unit));
      const deep = new Set(formation?.deepStrike);
      const reserve = new Set(formation?.reserves);
      const independent = offBoard.filter(model => !transported.has(indexOf(model.id)));
      const zones = [
        { name: snapshot.firstPlayer ? 'Вне поля' : 'К деплою', models: independent.filter(model =>
          !reserve.has(indexOf(model.id)) && !deep.has(indexOf(model.id))) },
        { name: 'Резерв', models: independent.filter(model => reserve.has(indexOf(model.id)) && !deep.has(indexOf(model.id))) },
        { name: 'Deep Strike', models: independent.filter(model => deep.has(indexOf(model.id))) },
      ];
      const carriers = snapshot.models!.filter(model => model.owner === player && (assignments.some(entry => entry.transport === model.id) ||
        model.wounds > 0 && (!!boardModelProfile(snapshot, model)?.transport || hasKeyword(model.keywords, 'TRANSPORT', 'DEDICATED TRANSPORT'))));
      return <div key={player} className={'replay-formation-player side-' + player}>
        <h3>{snapshot.armyFactions?.[player] ?? 'Игрок ' + player}</h3>
        {zones.filter(zone => zone.models.length).map(zone => <section key={zone.name}>
          <h4>{zone.name} · {zone.models.length}</h4>
          <ModelGroups models={zone.models} snapshot={snapshot} />
        </section>)}
        {carriers.length > 0 && <section>
          <h4>Транспорты</h4>
          {carriers.map(carrier => {
            const indexes = new Set(assignments.filter(entry => entry.transport === carrier.id).map(entry => entry.unit));
            const cargo = offBoard.filter(model => indexes.has(indexOf(model.id)));
            return <div key={carrier.id}>
              <b>{carrier.name}</b> <small>· {carrier.id.split('-').slice(1).join('·')} · {carrier.wounds <= 0
                ? 'уничтожен' : carrier.position ? 'на поле' : deep.has(indexOf(carrier.id)) ? 'Deep Strike' :
                  reserve.has(indexOf(carrier.id)) ? 'резерв' : 'вне поля'}</small>
              {cargo.length ? <ModelGroups models={cargo} snapshot={snapshot} /> : <small> · пусто</small>}
            </div>;
          })}
        </section>}
        {!offBoard.length && !carriers.length && <small>Все живые модели на поле</small>}
      </div>;
    })}
  </section>;
}
