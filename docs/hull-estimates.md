# Как читать размеры Hull

При импорте YellowScribe размеры из файла и однозначные размеры из карточки имеют приоритет. Если их нет, игра предлагает редактируемый прямоугольник из [справочника](../apps/server/hulls.ts). Ссылка `footprintSource` отмечает приблизительное значение. После ручной правки ссылка снимается. Если размеры неизвестны, у модели с пометкой Hull остаётся подсказка для ручного ввода.

[Инвентарь](../data/hull-inventory.json) включает 105 профилей из выборки GDC и два варианта из orks.json без явного размера Hull, Battlewagon и Gunwagon. Проверка `npm run check:hulls` сверяет имена, поля размера и формат ссылок. Для проверки точности следует сравнить прямоугольник с конкретной сборкой.

## Дополнения от 15 декабря 2026 года

Все значения приведены в миллиметрах. Для пересчёта использовано 25,4 мм на дюйм с округлением до целого миллиметра.

| Профиль | Длина × ширина | Как получена оценка |
| --- | --- | --- |
| Aegis Defence Line | 185 × 115 | [Платформа 115 мм и одна прямая секция 70 мм](https://www.reddit.com/r/astramilitarum/comments/14cgqds/). Если конфигурация другая, размеры нужно задать вручную. |
| Commissar Graves | 121 × 57 | [Вариант на Centaur RSV](https://assets.warhammer-community.com/eng_06-05_wh40k_faction_pack_astra_militarum-kxlmmwpxfk-kauuyhnusx.pdf#page=15). [Замер Centaur в комментариях](https://www.reddit.com/r/TheAstraMilitarum/comments/1syvmpk/removed/) составляет 4,75 × 2,25″. |
| Hippogriff AFV | 102 × 64 | [Замер корпуса в тех же комментариях](https://www.reddit.com/r/TheAstraMilitarum/comments/1syvmpk/removed/) составляет 4 × 2,5″. |
| Falchion | 232 × 124 | За основу взят [родственный Fellblade](https://www.reddit.com/r/Warhammer30k/comments/1m4flrb/). [Размер по гусеницам 58 × 31 мм в Legions Imperialis](https://www.reddit.com/r/LegionsImperialis/comments/1qkjmmd/fellbladeglaive_size/) увеличен в четыре раза. |
| Kratos | 192 × 108 | [Оценка 48 × 27 мм в Legions Imperialis](https://www.reddit.com/r/LegionsImperialis/comments/189fdxe/) увеличена в четыре раза. Обе оценки по уменьшенным моделям требуют сверки с полноразмерной миниатюрой. |
| Battlewagon, Gunwagon, Lifta Wagon | 165 × 76 | Использован ориентир по [шасси Battlewagon](https://www.reddit.com/r/orks/comments/18gcu3q/guide_ork_and_kitbash_vehicle_size/), в том числе для [варианта Lifta](https://mightyminiatures.wordpress.com/2011/05/). |
| Relic Razorback | 129 × 85 | Принят [цифровой контур Razorback](https://github.com/wn-mitch/40kdc-data/blob/e6ddb480dad8daeed99db255979ab078ad689b96/data/core/hull-shapes.json). |
| Rapier Carrier, Tarantula Air Defence Battery, Tarantula Sentry Battery | 60 × 60 | Прямоугольник вокруг подставки одной модели по аналогии с [Rapier](https://www.reddit.com/r/Warhammer30k/comments/1x4v2pf/can_you_deploy_rapiers_without_base/) и [Tarantula](https://miniswap.gg/no/category/games-workshop/the-horus-heresy/legiones-astartes/products/tarantula-sentry-guns-2025). |
| Reaver Titan, Warbringer Nemesis Titan | 305 × 305 | [Пример подставки 12″](https://www.reddit.com/r/Titan40k/comments/1pq0db0/this_base_is_too_small_right/). Для всех титанов площадь зависит от позы. |
| Warhound Titan | 260 × 130 | Две [опоры по 130 мм](https://www.reddit.com/r/adeptustitanicus/comments/1laotfk/) рядом без зазора. |
| Warlord Titan | 375 × 275 | Середина [предложенного диапазона размеров подставки](https://www.reddit.com/r/PrintedWarhammer/comments/1egelad/) 350–400 × 250–300 мм. |
