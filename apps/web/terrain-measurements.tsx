import { needsTerrainHeight, type Command, type Layout } from '@techlab/protocol';

type Measurement = {
  index: number;
  name: string;
  height: number | null;
} & ({ platform: number } | { section: number; bottom: number } | { groupSize: number });

export function TerrainMeasurements({ layout, hasModelsOnBoard, disabled, editable, act }: {
  layout: Layout; hasModelsOnBoard: boolean; disabled: boolean; editable: boolean;
  act: (action: Command['action']) => void;
}) {
  const terrain = layout.terrain;
  const measurements = editable ? terrain.flatMap((feature, index): Measurement[] => [
    ...(needsTerrainHeight(feature) ? [{ index, name: feature.name, height: feature.height,
      groupSize: feature.measurementGroup ? terrain.filter(other =>
        other.measurementGroup === feature.measurementGroup && needsTerrainHeight(other)).length : 1 }] : []),
    ...feature.platforms.flatMap((platform, number) => platform.estimated
      ? [{ index, platform: number, name: feature.name + ' · площадка ' + (number + 1), height: platform.height }] : []),
    ...(feature.solids ?? []).flatMap((wall, section) => wall.estimated && !hasModelsOnBoard
      ? [{ index, section, name: feature.name + ' · стена ' + (section + 1), height: wall.top, bottom: wall.bottom }] : []),
  ]) : [];
  const walls = terrain.flatMap(feature => (feature.solids ?? []).flatMap((wall, section) =>
    wall.estimated ? [feature.name + ' · секция ' + (section + 1)] : []));
  const required = measurements.filter(entry => entry.height === null);
  const optional = measurements.filter(entry => entry.height !== null);
  const form = (entry: Measurement) => <form
    key={entry.index + ':' + ('section' in entry ? 'wall-' + entry.section : 'platform' in entry ? entry.platform : 'feature')}
    className="actions terrain-measurement" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const height = Number(fields.get('height'));
      if (height > 0 && height <= 24) act({
        type: 'proposeTerrainHeight', index: entry.index, height,
        sameType: fields.has('sameType') ? true : undefined,
        ...('section' in entry ? { section: entry.section, bottom: Number(fields.get('bottom')) }
          : 'platform' in entry ? { platform: entry.platform } : {}),
      });
    }}>
    {'section' in entry && <label>{entry.name} · нижняя отметка, ″
      <input name="bottom" type="number" min="0" max="24" step="any" defaultValue={entry.bottom} required /></label>}
    <label>{entry.name} · {entry.height !== null ? 'уточнить высоту, ″' : 'высота, ″'}
      <input name="height" type="number" min="0.01" max="24" step="any" defaultValue={entry.height ?? ''} required /></label>
    {'groupSize' in entry && entry.groupSize > 1 && <label>
      <input name="sameType" type="checkbox" /> Однотипные без замера ({entry.groupSize})
    </label>}
    <button disabled={disabled}>Предложить высоту</button>
  </form>;
  return <>
    {required.length > 0 && <section className="terrain-measurements-required" aria-label="Недостающие высоты">
      <strong>Не указана высота террейна</strong>
      {required.map(form)}
    </section>}
    {(optional.length > 0 || walls.length > 0) && <details className="terrain-measurements">
      <summary>Террейн и высоты</summary>
      {walls.length > 0 && <p>Проверка маршрута использует приблизительные высоты стен.<br />{walls.join(', ')}.</p>}
      {optional.map(form)}
    </details>}
  </>;
}
