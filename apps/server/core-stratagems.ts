import type { ReferenceCard } from '@techlab/protocol';

export const coreStratagemSource = 'https://wahapedia.ru/wh40k11ed/the-rules/core-rules/#Core-Stratagems';

// A Russian rules summary for the fields that are absent from the GDC core catalogue.
export const coreStratagemFallbacks: ReferenceCard[] = [
  {
    name: 'Command Re-roll', url: coreStratagemSource, cost: 1, turn: 'either',
    when: 'В любой фазе сразу после броска на Advance, Charge, Damage, Hazard, Hit, Save, Wound или число атак.',
    target: 'Свой отряд или модель, для которых сделан бросок.',
    effect: 'Перебросьте один кубик. При перебросе Charge перебросьте оба кубика.',
  },
  {
    name: 'Epic Challenge', url: coreStratagemSource, cost: 1, phases: ['fight'], turn: 'either',
    when: 'В фазу боя сразу после выбора своего отряда CHARACTER для боя.',
    target: 'Этот отряд CHARACTER.',
    effect: 'Выберите в отряде одну модель CHARACTER. Её оружие ближнего боя получает Precision до конца фазы.',
  },
  {
    name: 'Insane Bravery', url: coreStratagemSource, cost: 1, phases: ['command'], turn: 'your',
    when: 'На шаге Battle-shock вашей командной фазы непосредственно перед проверкой.',
    target: 'Свой отряд, которому предстоит проверка.',
    effect: 'Отряд автоматически проходит проверку Battle-shock.',
    restrictions: 'Один раз за партию.',
  },
  {
    name: 'Explosives', url: coreStratagemSource, cost: 1, phases: ['shooting'], turn: 'your',
    when: 'В вашу фазу стрельбы.',
    target: 'Свой отряд EXPLOSIVES или GRENADES, который может стрелять, не связан боем и в этот ход не делал Advance.',
    effect: 'Выберите модель EXPLOSIVES или GRENADES и видимый ей вражеский отряд в пределах 8″, не связанный боем. Бросьте 6D6. Каждое 4+ наносит цели одну смертельную рану.',
  },
  {
    name: 'Crushing Impact', url: coreStratagemSource, cost: 1, phases: ['charge'], turn: 'your',
    when: 'В вашу фазу чарджа сразу после того, как ваш отряд MONSTER или VEHICLE закончил движение чарджа.',
    target: 'Этот отряд MONSTER или VEHICLE.',
    effect: 'Выберите вражеский отряд в бою с вашим, затем свою модель в бою с выбранным врагом. Бросьте столько D6, сколько у модели Toughness. Каждая 1 наносит вашему отряду смертельную рану, каждое 5+ наносит смертельную рану врагу.',
    restrictions: 'Максимум шесть смертельных ран на каждый из двух отрядов.',
  },
  {
    name: 'Rapid Ingress', url: coreStratagemSource, cost: 1, phases: ['movement'], turn: 'opponents',
    when: 'В конце фазы движения соперника.',
    target: 'Свой отряд в Strategic Reserves, кроме AIRCRAFT.',
    effect: 'Отряд выходит по правилам Ingress Move.',
    restrictions: 'Недоступна в первом боевом раунде.',
  },
  {
    name: 'Fire Overwatch', url: coreStratagemSource, cost: 1, phases: ['movement'], turn: 'opponents',
    when: 'В конце фазы движения соперника.',
    target: 'Свой отряд, не связанный боем, кроме TITANIC.',
    effect: 'Отряд стреляет по правилам Snap Shooting. Выберите одну допустимую видимую цель в пределах 24″. Попадания только на немодифицированную 6, без критических попаданий и перебросов Hit. До конца фазы отряд не может начинать действие.',
  },
  {
    name: 'Smokescreen', url: coreStratagemSource, cost: 1, phases: ['shooting'], turn: 'opponents',
    when: 'В начале фазы стрельбы соперника.',
    target: 'Свой отряд SMOKE.',
    effect: 'До конца фазы SMOKE получает Benefit of Cover против атак по нему. Укрытие также получает цель, которую атакующая модель не полностью видит из-за моделей этого SMOKE.',
  },
  {
    name: 'Heroic Intervention', url: coreStratagemSource, cost: 1, phases: ['charge'], turn: 'opponents',
    when: 'В конце фазы чарджа соперника.',
    target: 'Свой отряд в пределах 12″ от врага, не связанный боем. Для VEHICLE нужен ключ CHARACTER или WALKER.',
    effect: 'Разыграйте чардж и до броска выберите режим. Leap to Defend за 1 CP позволяет чарджить только врагов, которые двигались чарджем в эту фазу и достижимы. Into the Fray за 2 CP позволяет выбрать любые достижимые вражеские отряды в пределах 6″, но результат броска после модификаторов ограничен 6″.',
  },
  {
    name: 'Counteroffensive', url: coreStratagemSource, cost: 2, phases: ['fight'], turn: 'opponents',
    when: 'На шаге Fight в фазу боя соперника сразу после атак вражеского отряда.',
    target: 'Свой отряд, который может быть выбран для боя.',
    effect: 'До конца фазы отряд получает Fights First. Он должен стать следующим отрядом, который вы выберете для боя.',
  },
];

export function fillCoreStratagems(cards: ReferenceCard[]) {
  const catalog = new Map(coreStratagemFallbacks.map(card => [card.name, card]));
  for (const card of cards) {
    const fallback = catalog.get(card.name);
    const supplied = Object.fromEntries(Object.entries(card).filter(([, value]) => value !== undefined));
    catalog.set(card.name, { ...fallback, ...supplied, name: card.name, url: card.url });
  }
  return [...catalog.values()];
}
