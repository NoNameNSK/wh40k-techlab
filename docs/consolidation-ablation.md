# Изолированный эксперимент: консолидация и ближайшее начисление VP

После общего теста по 20 роликам этот прогон оставляет только оценку ближайшего окна VP при консолидации. Активный по умолчанию профиль не менялся. Кандидат `data/ai-aow-consolidation.json`: флаг `aowConsolidation` включает только эту оценку, не включает перестройку первого эшелона, удержание тыла, резервы, стрельбу или порядок атак. Существующий `aowPositioning` по-прежнему работает как в предыдущей экспериментальной сборке, если новый флаг не передан.

Сравнение фиксирует две политики в одном движке. Четыре пары на новых картах v1.4 p14, p17, p33, p45; seeds 14917–14920; ростеры закреплены за сторонами, а политики меняются местами. Общая стратегия обоих — territory, дополнительный поиск выключен. Небольшой диагностический прогон не заменяет полноценный независимый тест.

До вывода об улучшении: 8 завершённых игр; выигрыш по VP в трёх из четырёх пар; среднее ≥ +1 VP/матч, ни одной пары хуже контрольной более чем на 10 VP. Отдельно оценивается задержка. Если порог не пройден, результат сохраняется, флаг по умолчанию не включается.

```sh
node --disable-warning=ExperimentalWarning --test tests/{aow20-tactics,verified-charge,ai-mission-trade}.test.ts
node scripts/consolidation-ablation.mjs --out ../consolidation-check --baseline data/ai-aow20-baseline.json --candidate data/ai-aow-consolidation.json --freeze
node scripts/consolidation-ablation.mjs --out ../consolidation-check --baseline data/ai-aow20-baseline.json --candidate data/ai-aow-consolidation.json --jobs 4 --resume
```

`scripts/inspect-consolidation.mjs BASELINE.json CANDIDATE.json REPLAY.json.gz ...` сравнивает первые команды на одинаковых состояниях из реплеев. Зафиксированное отличие вскрывает конкретный сценарий, но не измеряет финальную пользу. `endAwardsIfSettledNow` считает очки движком с гипотезой, что состояние сразу переходит к начислению, без следующих действий и реакций.
