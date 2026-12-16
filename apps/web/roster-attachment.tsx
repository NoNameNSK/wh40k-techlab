import { attachmentAllowed } from './imported-leaders';
import { hasKeyword, hasModelRule, permanentRosterJoin, type Roster } from '@techlab/protocol';

export function RosterAttachment({ roster, index, onChange }: {
  roster: Roster; index: number; onChange: (roster: Roster) => void;
}) {
  const unit = roster[index];
  const permanent = permanentRosterJoin(unit);
  if (unit.attachedTo === undefined && !permanent && !unit.models.some(model =>
    hasKeyword(model.keywords, 'CHARACTER') || hasModelRule(model, 'Leader') || hasModelRule(model, 'Support'))) return null;

  return <label>Присоединить {unit.name} к отряду
    <select aria-label={'Присоединить ' + unit.name + ' к отряду'} value={unit.attachedTo ?? ''}
      onChange={event => {
        const attachedTo = event.target.value === '' ? undefined : Number(event.target.value);
        onChange(roster.map((entry, i) => i === index ? { ...entry, attachedTo } : entry));
      }}>
      <option value="">{permanent === 'Loyal Protector' ? 'Выбрать Command Squad' : 'Самостоятельный отряд'}</option>
      {roster.map((target, i) => attachmentAllowed(roster, index, i) &&
        <option key={i} value={i}>{target.name} · №{i + 1}</option>)}
    </select>
  </label>;
}
