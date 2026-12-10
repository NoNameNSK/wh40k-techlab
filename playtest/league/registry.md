# Реестр зачётных партий ListHammer

Завершено **50/50**. [Итоги и тактические выводы](./final-report.md) · [Независимая сверка файлов](./final-audit.json) · [Статистика по тактике, первому ходу и стороне](./statistics.json).

Поля записи — номер и код комнаты, идентификаторы обоих ростеров, правила и очки, раскладка и первый ход, итог по первичным и вторичным, контрольные моменты, предотвращённые очки, CP и их эффект, потери по стоимости, допущения и проверяемая поправка для следующей партии.

## Партия 001 · F5374CF773

- Источник обоих составов — One Thicc Grand Tournament, 28 ноября 2026, Warhammer 40,000 App Data v995. Stephen Less Tyranids `d2537efeae366d59b7` и Mario Rodriguez Imperial Knights `7a64cb97dbe0b1e660`, по 2000 очков. Armageddon A, стр. 21. Первый ход Tyranids.
- Tyranids: Take and Hold / Inescapable Dominion. Imperial Knights: Priority Assets / Secure Asset. Fixed Engage on All Fronts и Bring it Down у обеих сторон.
- Гипотеза Tyranids — ранний контроль трёх целей приносит +4 за ход, а монстры с высоким OC могут пережить ответный огонь, если не вынуждены открывать весь фронт.
- Гипотеза Knights — распределение орудий по носителям OC даёт больше влияния на Secure Asset и удержание второй цели, чем добивание первой удобной цели.
- Выбран Knight Oath до карты, затем запись появилась в предбоевой фазе. Доигровые выборы Norn Singular Purpose зафиксированы в журнале.
- R1, 4–10. Tyranids заняли №1/4/6, Knights выполнили Secure Asset на №2, уничтожили Maleceptor на №1 и взяли Bring it Down.
- R2, 13–24. Tyranids вернули №1, Knights выиграли по командным VP за три цели и уничтожили Biovores на центральной цели, не выбив Winged Hive Tyrant.
- R3, 26–42. Shadow in the Warp позволил Tyranids получить +9 в командную фазу. Рискованный чардж Lictor стоил 60 pts и дал 4 W по Knight Errant, практически без влияния на VP. Knights отбили центр, уничтожили Winged Hive Tyrant и снова выполнили Asset.
- Рабочая гипотеза на матч 002 — не перегружать безопасную цель №6 и не менять Lictor на некритичные раны. Отдать второй ходовой ресурс борьбе за центр и удержать Lictor для следующей смены контроля или четверти. Оценивать по тому, остаётся ли №1 под угрозой второго отряда после первой потери и изменились ли VP R2–R3.
- R4, 31–53. Knights выполнили Secure Asset и дошли до потолка 45 первичных VP. №1 осталась без надёжного второго эшелона Tyranids.
- R5, 40–55. Tyranids заняли №1, №4 и №6 к своему концу хода. Knights сняли Zoanthropes, добили The Red Terror в бою и закончили с контролем №1, №2 и №3. +2 VP за Engage on All Fronts в трёх четвертях.
- Итог **Imperial Knights 55 (45+10) — Tyranids 40 (40+0)**. 715 событий, подтверждённый финал после пяти раундов, два браузерных скачивания совпали. [Разбор](./001-F5374CF773.md).

## Партия 002 · 80DBD1799C

- Те же два опубликованных ростера по 2000 и Armageddon A, стр. 21. Первыми играли Imperial Knights. К концу раундов, Tyranids — Knights: 4–4, 13–20, 22–38, 29–54, **38–57**.
- Центральный второй эшелон помог встретить R2 с №1. После потери Maleceptor в R3 Emissary и Biovores отобрали №1 с OC 11 против 10 и сняли 12 W с Errant за ход. Knights убрали Emissary в R4. Tyranids набрали +9 первичных в R2 и +9 в R3 против +9 и +13 в 001. Изменились первый ход и результат Shadow in the Warp.
- Lictor дожил до +2 VP за Engage в R4 и погиб от Armiger в R5. Проверка для 003 — выйти в третью четверть до R4, удержав раннюю первичку на уровне 18+ за R2–R3. [Разбор](./002-80DBD1799C.md) · [Метрики](./002-result.json).

## Партия 003 · E0B83DCAB5

- Tyranids ходили первыми. Итог **Imperial Knights 57 (45+12) — Tyranids 44 (40+4)**. Счёт Tyranids — Knights по раундам: 4–4, 15–26, 24–44, 33–56, 44–57.
- Первый Engage +2 в R2 вместо R4, повторное +2 в R5, +18 по ранней первичке сохранились. Emissary удержал №1 к R3 после гибели Maleceptor и Winged Hive Tyrant. Errant уничтожил Emissary в R3, Knights вышли на +12 первичных в R4 и довели итог до потолка 45. На 004 сохраняем центральную и фланговую поправки и проверяем перенос Shadow in the Warp на R4. [Разбор](./003-E0B83DCAB5.md) · [Метрики](./003-result.json).

## Партия 004 · D6A604B4E2

- Knights ходили первыми. Итог **Imperial Knights 57 (45+12) — Tyranids 44 (40+4)**. Счёт Tyranids — Knights по раундам: 4–4, 13–16, 22–34, 39–46, 44–57. У Tyranids впервые уничтожена единица Knights — Armiger Warglaive за 140 pts.
- Shadow выключил трёх носителей OC в R4 и принёс Tyranids 9 командных VP. Knights уже набрали 12 первичных в этом раунде и дошли до 45 в R5. 19 положительных начислений с причинами, 819 событий, два экспорта совпали. [Разбор](./004-D6A604B4E2.md) · [Метрики](./004-result.json).

## Партия 005 · E5C20C4A2C

- Те же составы и карта, Knights защитники и ходили первыми. Итог **Imperial Knights 57 (45+12) — Tyranids 32 (28+4)**. Счёт Tyranids — Knights по раундам: 4–4, 15–22, 20–44, 27–57, 32–57. 708 событий, 18 положительных начислений с причинами.
- Фланговый Armiger повернул к Lictor, но результат Engage составил +4 и впервые появился в R2. Knights достигли 45 в R4, раньше, чем в сопоставимой 004. Tyranids потеряли №1 и взяли только 14 первичных за R2–R3. [Разбор](./005-E5C20C4A2C.md) · [Метрики](./005-result.json).

## Партия 006 · 54D471326C

- Knights опять защитники и ходили первыми. Итог **Imperial Knights 65 (45+20) — Tyranids 38 (32+6)**. Счёт Tyranids — Knights по раундам: 4–4, 15–16, 26–32, 33–54, 38–65. 836 событий, 21 положительное начисление с причиной.
- Центральный резерв вернул первичные R2–R3 с 14 до 18. Knights уничтожили Lictor в R4, но Tyranids успели получить +6 Engage за R2, R3 и R4. В конце Tyranids потеряли 1280 pts, Knights 0 pts. [Разбор](./006-54D471326C.md) · [Метрики](./006-result.json).

## Партия 007 · E7A3DABB45

- Knights защищались и ходили первыми. Итог **Imperial Knights 61 (45+16) — Tyranids 35 (31+4)**. Счёт Tyranids — Knights по раундам: 4–4, 15–22, 22–44, 35–60, 35–61. 788 событий и 19 повышений VP с причинами.
- При совместном повторе планов 005 Armiger снова нанёс 16 W Emissary в R3, а Tyranids заработали +4 Engage. Late Shadow дал +9 в командной фазе R4. Knights сохранили поздний контроль №1. [Разбор](./007-E7A3DABB45.md) · [Метрики](./007-result.json).

## Партия 008 · 73889349EE

- Защищались Tyranids, Knights по-прежнему ходили первыми. Итог **Tyranids 63 (45+18) — Imperial Knights 40 (36+4)**. Счёт Tyranids — Knights по раундам: 6–4, 13–16, 30–32, 49–32, 63–40. 906 событий и 20 повышений VP с причинами.
- Emissary связали Castellan и Armiger, два Armiger и Inquisitor уничтожены. Battleshock и отсутствие носителей OC на целях оставили Knights без прибавки в R4. У Tyranids +10 Engage и +8 Bring it Down. [Разбор](./008-73889349EE.md) · [Метрики](./008-result.json).

## Партия 009 · 714C3430E9

- Повтор 008 с теми же ролями и порядком. Итог **Tyranids 63 (45+18) — Imperial Knights 44 (36+8)**. Раунды: 6–8, 21–20, 38–32, 47–40, 63–44. 825 событий и 24 повышения VP с причинами.
- Tyranids уничтожили Castellan, двух Armiger и Inquisitor. Knight-перехват сократил Engage с 10 до 6, но Tyranids заменили его дополнительными 4 за Bring it Down. В группе двух игр с Tyranids-защитниками и первым ходом Knights медиана разницы Tyranids +21 VP. [Разбор](./009-714C3430E9.md) · [Метрики](./009-result.json).

## Партия 010 · 7ECD5FB60A

- Tyranids защищались, Knights ходили первыми. Итог **Tyranids 59 (45+14) — Imperial Knights 57 (45+12)**. Раунды: 6–8, 15–24, 28–32, 47–44, 59–57. 875 событий и 24 повышения VP с причинами.
- Late Shadow помог Tyranids получить +13 первичных в R4, но Knights достигли потолка в R5. Выигрыш обеспечила разница вторичных +2. [Разбор](./010-7ECD5FB60A.md) · [Метрики](./010-result.json).

## Партия 011 · D1CC57CB96

- Knights защищались и ходили первыми. Итог **Imperial Knights 57 (45+12) — Tyranids 40 (36+4)**. Раунды: 4–4, 15–26, 20–42, 35–54, 40–57. Проверены 784 события и причины 19 повышений VP.
- Late Shadow дал Tyranids +13 первичных R4, но они не вернули отставание R2–R3. Knights сохранили все отряды и добрали потолок первичных в R5. [Разбор](./011-D1CC57CB96.md) · [Метрики](./011-result.json).

## Партия 012 · 5F30CB3825

- Повтор 011 с теми же сторонами и первым ходом Knights. Итог **Imperial Knights 57 (45+12) — Tyranids 32 (28+4)**. Раунды: 4–4, 13–20, 18–38, 25–56, 32–57. 767 событий, 19 положительных начислений с причинами.
- Tyranids повторили +14 первичных R2–R3, но позднее получили только +5 первичных R4. Первый Engage пришёл в R4. Переход к центральному резерву в 013 проверяет, удастся ли улучшить ранний контроль. [Разбор](./012-5F30CB3825.md) · [Метрики](./012-result.json).

## Партия 013 · 3DF3AC5A0C

- Knights защищались и ходили первыми. Итог **Imperial Knights 61 (45+16) — Tyranids 42 (36+6)**. Раунды: 4–4, 15–16, 30–38, 37–54, 42–61. 778 событий, 22 повышения VP с причинами.
- Второй эшелон вернул 22 первичных R2–R3 вместо 14 в 012 при тех же стартовых условиях. Knights всё равно вышли на 45 и компенсировали ранний темп четырьмя уничтоженными целями Bring it Down. [Разбор](./013-3DF3AC5A0C.md) · [Метрики](./013-result.json).

## Партия 014 · 7A6EFAEAB2

- Knights защищались и ходили первыми. Итог **Imperial Knights 61 (45+16) — Tyranids 36 (32+4)**. Раунды: 4–4, 13–30, 18–44, 29–61, 36–61. 751 событие, 19 положительных начислений с причинами.
- Knights вышли на 45 в R4, а Tyranids впервые начислили Engage в R4. Сохранённые выводы проверяются в 015 при той же паре планов и независимом ролл-оффе. [Разбор](./014-7A6EFAEAB2.md) · [Метрики](./014-result.json).

## Партия 015 · 0385A58BF3

- Tyranids 40 — Imperial Knights 61. [Разбор](./015-0385A58BF3.md) · [Метрики](./015-result.json).

## Партия 016 · 287EFE66C0

- Tyranids 42 — Imperial Knights 53. [Разбор](./016-287EFE66C0.md) · [Метрики](./016-result.json).

## Партия 017 · 07E9F46C9D

- Tyranids 71 — Imperial Knights 24. [Разбор](./017-07E9F46C9D.md) · [Метрики](./017-result.json).

## Партия 018 · 975217610E

- Tyranids 50 — Imperial Knights 57. [Разбор](./018-975217610E.md) · [Метрики](./018-result.json).

## Партия 019 · DC2DF8B7E4

- Tyranids 46 — Imperial Knights 57. [Разбор](./019-DC2DF8B7E4.md) · [Метрики](./019-result.json).

## Партия 020 · E70B4A1BB0

- Tyranids 52 — Imperial Knights 57. [Разбор](./020-E70B4A1BB0.md) · [Метрики](./020-result.json).

## Партия 021 · 28061E7D20

- Tyranids 71 — Imperial Knights 26. [Разбор](./021-28061E7D20.md) · [Метрики](./021-result.json).

## Партия 022 · FA9A8C28FE

- Tyranids 59 — Imperial Knights 54. [Разбор](./022-FA9A8C28FE.md) · [Метрики](./022-result.json).

## Партия 023 · EA55A112B0

- Tyranids 42 — Imperial Knights 57. [Разбор](./023-EA55A112B0.md) · [Метрики](./023-result.json).

## Партия 024 · 5DD77D28EF

- Tyranids 53 — Imperial Knights 57. [Разбор](./024-5DD77D28EF.md) · [Метрики](./024-result.json).

## Партия 025 · 0299CE69B9

- Tyranids 71 — Imperial Knights 40. [Разбор](./025-0299CE69B9.md) · [Метрики](./025-result.json).

## Партия 026 · 4BFB993B68

- Tyranids 36 — Imperial Knights 57. [Разбор](./026-4BFB993B68.md) · [Метрики](./026-result.json).

## Партия 027 · 25366A6756

- Tyranids 50 — Imperial Knights 53. [Разбор](./027-25366A6756.md) · [Метрики](./027-result.json).

## Партия 028 · 74E2CAC307

- Tyranids 60 — Imperial Knights 53. [Разбор](./028-74E2CAC307.md) · [Метрики](./028-result.json).

## Партия 029 · EE7BF96E3C

- Tyranids 62 — Imperial Knights 50. [Разбор](./029-EE7BF96E3C.md) · [Метрики](./029-result.json).

## Партия 030 · 9B107850CC

- Tyranids 67 — Imperial Knights 55. [Разбор](./030-9B107850CC.md) · [Метрики](./030-result.json).

## Партия 031 · 1B7B0E20B1

- Tyranids 28 — Imperial Knights 57. [Разбор](./031-1B7B0E20B1.md) · [Метрики](./031-result.json).

## Партия 032 · 36862A127F

- Tyranids 56 — Imperial Knights 53. [Разбор](./032-36862A127F.md) · [Метрики](./032-result.json).

## Партия 033 · 1EE5714861

- Tyranids 34 — Imperial Knights 61. [Разбор](./033-1EE5714861.md) · [Метрики](./033-result.json).

## Партия 034 · 18C2E2B111

- Tyranids 50 — Imperial Knights 53. [Разбор](./034-18C2E2B111.md) · [Метрики](./034-result.json).

## Партия 035 · 453812F134

- Tyranids 52 — Imperial Knights 57. [Разбор](./035-453812F134.md) · [Метрики](./035-result.json).

## Партия 036 · 86DEF91460

- Tyranids 34 — Imperial Knights 57. [Разбор](./036-86DEF91460.md) · [Метрики](./036-result.json).

## Партия 037 · 9B7BC15DBA

- Tyranids 48 — Imperial Knights 59. [Разбор](./037-9B7BC15DBA.md) · [Метрики](./037-result.json).

## Партия 038 · A12F7AB249

- Tyranids 63 — Imperial Knights 48. [Разбор](./038-A12F7AB249.md) · [Метрики](./038-result.json).

## Партия 039 · CAF78FEE3A

- Tyranids 33 — Imperial Knights 67. [Разбор](./039-CAF78FEE3A.md) · [Метрики](./039-result.json).

## Партия 040 · F24F3238A1

- Tyranids 76 — Imperial Knights 40. [Разбор](./040-F24F3238A1.md) · [Метрики](./040-result.json).

## Партия 041 · 0499F51F3B

- Tyranids 44 — Imperial Knights 57. [Разбор](./041-0499F51F3B.md) · [Метрики](./041-result.json).

## Партия 042 · 84A0B98C91

- Tyranids 60 — Imperial Knights 53. [Разбор](./042-84A0B98C91.md) · [Метрики](./042-result.json).

## Партия 043 · DB448AF383

- Tyranids 59 — Imperial Knights 52. [Разбор](./043-DB448AF383.md) · [Метрики](./043-result.json).

## Партия 044 · 028F228D31

- Tyranids 62 — Imperial Knights 56. [Разбор](./044-028F228D31.md) · [Метрики](./044-result.json).

## Партия 045 · FD96B8BAD3

- Tyranids 42 — Imperial Knights 57. [Разбор](./045-FD96B8BAD3.md) · [Метрики](./045-result.json).

## Партия 046 · 992E73A0BA

- Tyranids 56 — Imperial Knights 50. [Разбор](./046-992E73A0BA.md) · [Метрики](./046-result.json).

## Партия 047 · 590B591C29

- Tyranids 65 — Imperial Knights 32. [Разбор](./047-590B591C29.md) · [Метрики](./047-result.json).

## Партия 048 · 37B308BDAE

- Tyranids 73 — Imperial Knights 24. [Разбор](./048-37B308BDAE.md) · [Метрики](./048-result.json).

## Партия 049 · B210C67371

- Tyranids 65 — Imperial Knights 26. [Разбор](./049-B210C67371.md) · [Метрики](./049-result.json).

## Партия 050 · D5624BA04C

- Tyranids 73 — Imperial Knights 28. [Разбор](./050-D5624BA04C.md) · [Метрики](./050-result.json).

[Общий план серии](./README.md) · [Пилот и его разбор](./pilot/README.md).
