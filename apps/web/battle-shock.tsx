import { useEffect, useRef, useState } from 'react';
import { activeHagiomnifex, canUseInsaneBravery, commandBattleShockTests, miracleOptions, movementPhaseKey, stratagemDiscounts,
  type Command, type Room, type Seat } from '@techlab/protocol';
import { AttackDice } from './attack-dice';
import { DecisionPrompt } from './decision-prompt';

export function BattleShockStep({ room, me, connected, act }: {
  room: Room; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const state = room.snapshot;
  const history = state.battleShockResults ?? [];
  const [readThrough, setReadThrough] = useState(() => history.at(-1)?.sequence ?? 0);
  const result = history.find(entry => entry.sequence > readThrough);
  const open = state.commandBattleShockStep === movementPhaseKey(state) && !state.pending &&
    !state.commanderBattleShock && !state.forcedMoraleWindow && !state.stratagemTaxWindow && !state.yieldCommand;
  const test = open ? commandBattleShockTests(state, me)[0] : undefined;
  const id = test?.id;
  const sermon = id && activeHagiomnifex(state, id) === 'Sermon of Intolerance';
  const bravery = id && !sermon ? [[undefined, undefined] as const, ...stratagemDiscounts(state, me, id, 'insaneBravery')]
    .filter(([discount]) => canUseInsaneBravery(state, me, id, discount)) : [];
  const miracles = test && !sermon ? miracleOptions(state, me, test.unit) : [];
  const automatic = connected && !result && id && !bravery.length && !miracles.length ? id : undefined;
  const sent = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!automatic) return;
    const key = room.version + ':' + automatic;
    if (sent.current === key) return;
    sent.current = key;
    act({ type: 'rollBattleShock', id: automatic });
  }, [automatic, room.version, act]);

  if (result) {
    const total = result.dice.reduce((sum, die) => sum + die, 0) - result.penalty;
    return <DecisionPrompt title="Результат Battle-shock" detail={result.name + ' · ' +
      (result.owner === me ? 'Я' : 'Оппонент') + ' · Ld ' + result.leadership + '+'}
      priority={2} collapsedPriority={0}>
      {result.rule && <p>{result.rule}</p>}
      {result.previous && <div><p>Первый бросок</p><AttackDice rolls={result.previous} /></div>}
      {result.dice.length > 0 && <div>
        <p>{result.previous ? 'Переброс' : result.external ? 'Внешний бросок' : 'Бросок'} · {result.dice.length}D6
          {result.miracle !== undefined ? ' · Miracle Die ' + result.miracle : ''}</p>
        <AttackDice rolls={result.dice} />
        <p>{result.dice.join(' + ')}{result.penalty > 0 ? ' − ' + result.penalty :
          result.penalty < 0 ? ' + ' + -result.penalty : ''} = <strong>{total}</strong></p>
      </div>}
      <p role="status">{result.passed ? (result.dice.length ? 'Проверка пройдена' : 'Проверка пройдена автоматически') : 'Проверка провалена'}</p>
      <button type="button" onClick={() => setReadThrough(result.sequence)}>Продолжить</button>
    </DecisionPrompt>;
  }
  if (!test || !id) return null;
  const causes = [test.requiredByFear && 'Fear of the Unseen', test.requiredByDismay && 'Dismay',
    test.requiredByPall && 'Pall of Despair', ...test.auras.map(aura => aura.name)].filter(Boolean);
  return <DecisionPrompt key={id} title="Проверка Battle-shock" detail={test.members[0].unit + ' · Ld ' +
    test.leadership + '+ · ' + test.dice + 'D6' + (causes.length ? ' · ' + causes.join(', ') : '')}>
    <div className="actions">
      {bravery.map(([discount, source]) => <button key={discount ?? 'standard'} disabled={!connected}
        onClick={() => act({ type: 'useInsaneBravery', id, discount })}>
        Insane Bravery · {source ? '0 CP · ' + source.name : '1 CP'}</button>)}
      {miracles.map(die => <button key={die.id} disabled={!connected}
        onClick={() => act({ type: 'rollBattleShock', id, miracle: die.id })}>Miracle Die · {die.value}</button>)}
      <button disabled={!connected} onClick={() => act({ type: 'rollBattleShock', id })}>Бросить {test.dice}D6</button>
    </div>
  </DecisionPrompt>;
}
