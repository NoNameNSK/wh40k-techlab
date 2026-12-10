import { useState } from 'react';
import { canSelectChivalricTyrant, currentChivalricChoices, hasKeyword, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { DecisionPrompt } from './decision-prompt';

type SelectOath = Extract<Command['action'], { type: 'selectChivalricOath' }>;
type Props = { snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void };

export function ChivalricOath({ snapshot, me, connected, act }: Props) {
  const choices = currentChivalricChoices(snapshot, me);
  const [deed, setDeed] = useState<SelectOath['deed']>(choices.deeds.includes('realm') ? 'realm' : choices.deeds[0]);
  const [quality, setQuality] = useState<SelectOath['quality']>(choices.qualities.includes('legacy') ? 'legacy' : choices.qualities[0]);
  return <DecisionPrompt title="Клятва Code Chivalric" active={connected}>
    <form className="roster-form" onSubmit={event => {
      event.preventDefault();
      act({ type: 'selectChivalricOath', deed, quality });
    }}>
      <label>Подвиг <select value={deed} onChange={event => setDeed(event.currentTarget.value as SelectOath['deed'])}>
        {choices.deeds.includes('realm') && <option value="realm">Удержать больше целей в конце хода соперника</option>}
        {choices.deeds.includes('tyrant') && <option value="tyrant">Уничтожить выбранную модель CHARACTER</option>}
        {choices.deeds.includes('tally') && <option value="tally">Уничтожить больше отрядов, чем номер раунда</option>}
        <option value="random">Определить броском D6</option>
      </select></label>
      <label>Качество <select value={quality} onChange={event => setQuality(event.currentTarget.value as SelectOath['quality'])}>
        {choices.qualities.includes('legacy') && <option value="legacy">Наследие · +2 OC и улучшение Leadership</option>}
        {choices.qualities.includes('challenge') && <option value="challenge">Вызов · +2″ к движению, +1 к Advance и Charge</option>}
        {choices.qualities.includes('valour') && <option value="valour">Доблесть · по одному перебросу Hit и Wound</option>}
        <option value="random">Определить броском D6</option>
      </select></label>
      <button disabled={!connected}>Подтвердить клятву</button>
    </form>
  </DecisionPrompt>;
}

export function ChivalricTarget({ snapshot, me, connected, act }: Props) {
  if (!canSelectChivalricTyrant(snapshot, me)) return null;
  const targets = (snapshot.models ?? []).filter(model => model.owner !== me && model.wounds > 0 &&
    hasKeyword(model.keywords, 'CHARACTER'));
  return <DecisionPrompt title="Цель клятвы Code Chivalric" active={connected}>
    <label>Модель противника <select value="" disabled={!connected} onChange={event => {
      if (event.currentTarget.value) act({ type: 'selectChivalricTyrant', target: event.currentTarget.value });
    }}>
      <option value="">Выберите вражескую модель</option>
      {targets.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
    </select></label>
  </DecisionPrompt>;
}
