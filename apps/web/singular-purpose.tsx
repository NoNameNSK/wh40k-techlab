import { canSelectSingularPurpose, canUseProteanPurpose, type Command, type Seat, type Snapshot } from '@techlab/protocol';

export function SingularPurpose({ snapshot, me, connected, act }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const models = snapshot.models ?? [];
  const sources = models.flatMap(model => {
    if (canSelectSingularPurpose(snapshot, me, model.id)) return [{ model, rule: 'Singular Purpose' }];
    if (canUseProteanPurpose(snapshot, me, model.id)) return [{ model, rule: 'Protean Purpose' }];
    return [];
  });
  if (!sources.length) return null;
  const targets = new Map(models.filter(model => model.owner !== me && model.wounds > 0)
    .map(model => [model.id.split('-').slice(0, 2).join('-'), model.unit] as const));
  return <section className="deployment-toolbar" aria-label="Singular Purpose">
    <strong>Singular Purpose</strong>
    {sources.map(({ model, rule }) => <label key={model.id}>{rule} · {model.name}
      <select value="" disabled={!connected} onChange={event => {
        const [mode, value] = event.currentTarget.value.split(':');
        if (!value) return;
        act({ type: 'selectSingularPurpose', id: model.id,
          purpose: mode === 'objective' ? { objective: Number(value) } : { target: value } });
      }}>
        <option value="">Выберите цель</option>
        <optgroup label="Цели на поле">{snapshot.layout?.objectives.map(({ name }, objective) =>
          <option key={objective} value={'objective:' + objective}>{name}</option>)}</optgroup>
        <optgroup label="Вражеские отряды">{[...targets].map(([id, name]) =>
          <option key={id} value={'enemy:' + id}>{name} · {id}</option>)}</optgroup>
      </select>
    </label>)}
  </section>;
}
