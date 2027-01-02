import { roomApiPath } from './practice-path';
import {randomMovementForUnit, randomMovementRecord} from '@techlab/protocol';
import { useEffect, useState } from 'react';
import { isIconOfDespair, kustomForceFieldSave, isKustomForceField, phaseDefenceSave, activeHagiomnifex, activeRighteousUnits, boardModelProfile, crusherStampedeBearer, dreadAbilities, dreadAbilityApplies, hymnsOfBattleApplies, sacredChampionsBonus, unendingSwarmUnitEnhancement } from '@techlab/protocol';
import type { ArmyReference, Seat, Snapshot } from '@techlab/protocol';
import { automaticWeaponAbilities, combatDoctrineActive, combatDoctrines, cursedLegionMovementBonus, dirgeheartOfKharisApplies, empoweredEnginesBonus, hasKeyword, hasModelRule, immovableConquerors, standardOfTheEmperorAscendant, stormlanceMovementBonus, synapticImperativeActive, vanguardPrimeApplies, wolfTouchedUnit } from '@techlab/protocol';
import { ArmySubtitle, playerLabel } from './player-label';
import { useReportGameError } from './game-errors';

export function ModelDatasheet({ code, snapshot, id, me, onClose, armyReference }: {
  code: string; snapshot: Snapshot; id?: string; me: Seat; onClose: () => void; armyReference?: ArmyReference | null;
}) {
  const reportError = useReportGameError();
  const model = snapshot.models?.find(entry => entry.id === id);
  const [, unitIndex] = id?.split('-').map(Number) ?? [];
  const unit = model && snapshot.armies?.[model.owner]?.[unitIndex];
  const profile = model && boardModelProfile(snapshot, model);
  const owner = model?.owner;
  const referenceKey = owner && code + '/' + owner;
  const [reference, setReference] = useState<{ key: string; data: ArmyReference }>();
  useEffect(() => {
    if (armyReference !== undefined || !referenceKey || reference?.key === referenceKey) return;
    const request = new AbortController();
    fetch(roomApiPath(code) + '/army-reference/' + owner, { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error();
        if (!request.signal.aborted) {
          const data: ArmyReference = await response.json();
          if (!request.signal.aborted) setReference({ key: referenceKey, data });
        }
      }).catch(() => { if (!request.signal.aborted) reportError({ message: 'Не удалось загрузить справочник армии.' }); });
    return () => request.abort();
  }, [armyReference, code, owner, referenceKey, reference?.key, reportError]);
  if (!model) return null;
  const details = armyReference ?? (reference?.key === referenceKey ? reference?.data : undefined);
  const supplemental = details?.profiles.find(entry => entry.unit === unit?.name && entry.model === model.name);
  const suppressHunterOrganism = vanguardPrimeApplies(snapshot, model);
  const hiddenRule = (name: string) => suppressHunterOrganism && hasModelRule({ keywords: [name] }, 'Hunter Organism') || isIconOfDespair(name) && !profile?.iconOfDespair;
  const listed = (supplemental?.abilities ?? []).filter(rule => !hiddenRule(rule.name) && (!isKustomForceField(rule.name) || profile?.kustomForceField));
  const keywords = profile?.keywords.length ? profile.keywords : model.keywords ?? [];
  const rules = [...new Set([...(profile?.rules ?? []).filter(rule => !isIconOfDespair(rule) || profile?.iconOfDespair), ...(profile?.iconOfDespair ? ['Icon of Despair (Aura)'] : []), ...(supplemental?.rules ?? []).filter(rule => !hiddenRule(rule)), ...listed.map(rule => rule.name)])];
  const dread = dreadAbilities.filter(ability => dreadAbilityApplies(snapshot, model, ability));
  const doctrines = combatDoctrines.filter(doctrine => combatDoctrineActive(snapshot, model, doctrine));
  const save = (value?: number) => value === undefined ? '—' : value + '+';
  const baseInvulnerable = profile?.invulnerable ?? supplemental?.invulnerable;
  const invulnerable = synapticImperativeActive(snapshot, model.id, 'Synaptic Augmentation') ?
    Math.min(baseInvulnerable ?? 7, 5) : baseInvulnerable;
  const field = kustomForceFieldSave(snapshot,model,false);
  const rangedInvulnerable = field ? Math.min(field,invulnerable??7,phaseDefenceSave(snapshot,model.id,model)??7) : undefined;
  const righteous = activeRighteousUnits(snapshot, model.owner).includes(model.id.split('-').slice(0, 2).join('-'));
  const leadership = profile?.leadership ?? supplemental?.leadership;
  const rite = activeHagiomnifex(snapshot, model.id);
  const livingUnit = (snapshot.models ?? []).filter(member =>
    member.owner === model.owner && member.wounds > 0 && member.id.split('-')[1] === String(unitIndex));
  const hymns = hymnsOfBattleApplies(snapshot, livingUnit);
  const dirgeheart = dirgeheartOfKharisApplies(snapshot, livingUnit);
  const effectiveLeadership = leadership === undefined || !hymns && !dirgeheart ? leadership :
    Math.min(9, Math.max(2, leadership - Number(hymns)) + Number(dirgeheart));
  const baseMovement = hasKeyword(keywords, 'ORKS') ? profile?.movement ?? model.movement : model.movement;
  const randomExpression = randomMovementForUnit(snapshot,model.id);
  const randomRecord = randomMovementRecord(snapshot,model.id);
  const stats = [
    ['M', randomExpression ? randomExpression+'″'+(randomRecord?' → '+randomRecord.distance+'″':'') : (baseMovement + empoweredEnginesBonus(snapshot, model) + cursedLegionMovementBonus(snapshot, model) +
      stormlanceMovementBonus(snapshot, model) + 2 * Number(wolfTouchedUnit(snapshot, model)) +
      Number(sacredChampionsBonus(snapshot, model, 'movement')) + Number(righteous) +
      Number(rite === 'Catechism of Raging Fervour') + 2 * Number(unendingSwarmUnitEnhancement(snapshot, model, 'Relentless Hunger'))) + '″'],
    ['T', profile?.toughness ?? supplemental?.toughness ?? '—'],
    ['Sv', save(profile?.save ?? supplemental?.save)], ['W', model.wounds + '/' + model.maxWounds],
    ['Ld', save(effectiveLeadership)],
    ['OC', model.battleShocked ? 0 : model.oc + Number(sacredChampionsBonus(snapshot, model, 'control')) +
      Number(standardOfTheEmperorAscendant(snapshot, model)) + Number(immovableConquerors(snapshot, model)) +
      3 * Number(crusherStampedeBearer(snapshot, model, 'Ominous Presence'))],
    ...(invulnerable ? [['Inv', save(invulnerable)]] : []),
    ...(rangedInvulnerable ? [['Inv (стрельба)', save(rangedInvulnerable)]] : []),
  ];
  const parasiticAttacks = snapshot.parasiticBiomorphologyUnits?.includes(model.id.split('-').slice(0, 2).join('-'));
  const weapons = [
    ...(profile?.weapons ?? []).map(weapon => {
      const melee = weapon.range === null;
      const extraAttack = melee && parasiticAttacks && !automaticWeaponAbilities(weapon)?.extraAttacks;
      return { ...weapon, melee, range: melee ? undefined : weapon.range + '″', skill: save(weapon.hit ?? undefined),
        attacks: extraAttack ? typeof weapon.attacks === 'number' ? weapon.attacks + 1 : weapon.attacks + ' + 1' : weapon.attacks };
    }),
    ...(supplemental?.weaponProfiles ?? [])
      .filter(weapon => !profile?.weapons?.some(equipped => equipped.name.toLowerCase() === weapon.name.toLowerCase()))
      .map(weapon => ({ ...weapon, count: 1, rulesText: undefined })),
  ];
  const knownNames = new Set(weapons.map(weapon => weapon.name.toLowerCase()));
  const distances = [...(profile?.rangedWeaponDistances ?? []), ...(supplemental?.rangedWeaponDistances ?? [])];
  return <section className={'model-datasheet side-' + model.owner} aria-label="Профиль модели" key={model.id}>
    <header>
      <div><h2>{model.name}</h2><small>{playerLabel(model.owner, me)}{model.unit !== model.name && ' · ' + model.unit}</small>
        <ArmySubtitle snapshot={snapshot} player={model.owner} /></div>
      <button type="button" onClick={onClose} aria-label="Закрыть профиль">×</button>
    </header>
    <div className="datasheet-content" role="region" aria-label="Характеристики и правила" tabIndex={0}>
      <div className="unit-stat-profile"><dl>{stats.map(([label, value]) =>
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>
      {doctrines.map(doctrine => <p key={doctrine}>{doctrine[0].toUpperCase() + doctrine.slice(1)} Doctrine</p>)}
      {!!keywords.length && <p className="datasheet-keywords"><strong>Ключевые слова</strong><br />
        {keywords.join(' · ')}
      </p>}
      {model.battleShocked && <p>Боевой шок</p>}
      {([false, true] as const).map(melee => {
        const group = weapons.filter(weapon => weapon.melee === melee);
        if (!group.length) return null;
        return <section key={String(melee)}><h3>{melee ? 'Ближний бой' : 'Дальнобойное оружие'}</h3>
          {group.map((weapon, index) => <div className="datasheet-weapon" key={weapon.name + index}>
            <strong>{weapon.name}{weapon.count > 1 && ' ×' + weapon.count}</strong>
            <dl>{(melee ? [] : [['R', weapon.range]]).concat([
              ['A', String(weapon.attacks ?? '—')], [melee ? 'WS' : 'BS', weapon.skill],
              ['S', 'noStrength' in weapon && weapon.noStrength ? '— (S' +
                (Number(weapon.strength) + Number(rite === 'Psalm of Righteous Smiting')) + ')' :
                String(rite === 'Psalm of Righteous Smiting' && typeof weapon.strength === 'number'
                  ? weapon.strength + 1 : weapon.strength ?? '—')],
              ['AP', String(weapon.ap ?? '—')], ['D', String(weapon.damage ?? '—')],
            ]).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
            {!!weapon.keywords?.length && <small>{weapon.keywords.join(' · ')}</small>}
            {weapon.rulesText && <p>{weapon.rulesText}</p>}
          </div>)}
        </section>;
      })}
      {(profile?.unresolvedWeapons ?? []).filter(name => !knownNames.has(name.toLowerCase())).map(name => {
        const distance = distances.find(entry => entry.name.toLowerCase() === name.toLowerCase());
        return <p key={name}>{name}{distance && ' · ' + distance.range + '″'}</p>;
      })}
      {!!rules.length && <section><h3>Правила модели</h3>
        {!!dread.length && <p>Harbingers of Dread · {dread.map(ability =>
          ability === 'Dominion' ? 'Dominion (+3″ к дальности аур)' : ability).join(' · ')}</p>}
        <ul>{rules.map(name => {
          const description = listed.find(rule => rule.name === name)?.description;
          return <li key={name}><strong>{name}</strong>{description && <p>{description.replace(/\*\*/g, '')}</p>}</li>;
        })}</ul>
      </section>}
    </div>
  </section>;
}
