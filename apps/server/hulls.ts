const source = 'https://www.reddit.com/r/TheAstraMilitarum/comments/1am6v7z/size_comparisons_for_some_tanks/';
const landRaiderSource = 'https://www.reddit.com/r/PrintedWarhammer/comments/176sdb8/';
const rhinoSource = 'https://www.danireon.com/en-us/blogs/news/what-scale-is-warhammer-40k';
const orkSource = 'https://www.reddit.com/r/orks/comments/18gcu3q/guide_ork_and_kitbash_vehicle_size/';
const goliathSource = 'https://www.reddit.com/r/genestealercult/comments/kyntxr/';
const digitalHullSource = 'https://github.com/wn-mitch/40kdc-data/blob/e6ddb480dad8daeed99db255979ab078ad689b96/data/core/hull-shapes.json';
const baneblade = { length: 232, width: 181, source };
const lemanRuss = { length: 119, width: 105, source };

// Approximate footprints in mm. Import exposes the source on every suggested size.
// See docs/hull-estimates.md for pose, scale and assembly assumptions.
export const hulls = new Map([
  ['aegis defence line', { length: 185, width: 115, source: 'https://www.reddit.com/r/astramilitarum/comments/14cgqds/' }],
  ['commissar graves', { length: 121, width: 57, source: 'https://www.reddit.com/r/TheAstraMilitarum/comments/1syvmpk/removed/' }],
  ['hippogriff afv', { length: 102, width: 64, source: 'https://www.reddit.com/r/TheAstraMilitarum/comments/1syvmpk/removed/' }],
  ['falchion', { length: 232, width: 124, source: 'https://www.reddit.com/r/LegionsImperialis/comments/1qkjmmd/fellbladeglaive_size/' }],
  ['kratos', { length: 192, width: 108, source: 'https://www.reddit.com/r/LegionsImperialis/comments/189fdxe/' }],
  ['rapier carrier', { length: 60, width: 60, source: 'https://www.reddit.com/r/Warhammer30k/comments/1x4v2pf/can_you_deploy_rapiers_without_base/' }],
  ...['tarantula air defence battery', 'tarantula sentry battery'].map(name => [name, { length: 60, width: 60,
    source: 'https://miniswap.gg/no/category/games-workshop/the-horus-heresy/legiones-astartes/products/tarantula-sentry-guns-2025' }] as const),
  ...['reaver titan', 'warbringer nemesis titan'].map(name => [name, { length: 305, width: 305,
    source: 'https://www.reddit.com/r/Titan40k/comments/1pq0db0/this_base_is_too_small_right/' }] as const),
  ['warhound titan', { length: 260, width: 130, source: 'https://www.reddit.com/r/adeptustitanicus/comments/1laotfk/' }],
  ['warlord titan', { length: 375, width: 275, source: 'https://www.reddit.com/r/PrintedWarhammer/comments/1egelad/' }],
  ['astraeus', { length: 300, width: 210, source: 'https://www.reddit.com/r/BloodAngels/comments/1bnr2r3/super_heavy_tank_astraeus/' }],
  ...['baneblade', 'banehammer', 'banesword', 'doomhammer', 'hellhammer', 'shadowsword', 'stormlord', 'stormsword']
    .map(name => [name, baneblade] as const),
  ['basilisk', { length: 135, width: 87, source: 'https://www.reddit.com/r/TheAstraMilitarum/comments/xp86wa/' }],
  ...['cerberus', 'typhon'].map(name => [name, { length: 190, width: 120,
    source: 'https://www.reddit.com/r/Warhammer30k/comments/vifh3c/anyone_have_the_dimensions_of_the_spartan_or_just/' }] as const),
  ['big trakk', { length: 159, width: 86, source: orkSource }],
  // Shared chassis without optional fittings.
  ...['battlewagon', 'gunwagon', 'lifta wagon'].map(name => [name, { length: 165, width: 76, source: orkSource }] as const),
  ...['chimera', 'inquisitorial chimera'].map(name => [name, { length: 116, width: 87, source }] as const),
  ['cyclops demolition vehicle', { length: 45, width: 29, source }],
  ['gargantuan squiggoth', { length: 330, width: 140, source: orkSource }],
  ['goliath rockgrinder', { length: 140, width: 76, source: goliathSource }],
  ['goliath truck', { length: 124, width: 76, source: goliathSource }],
  ['grot mega-tank', { length: 165, width: 76, source: orkSource }],
  ['grot tanks', { length: 76, width: 57, source: 'https://www.reddit.com/r/orks/comments/p6xx4h/what_is_the_size_of_the_official_grot_tanks/' }],
  ['hekaton land fortress', { length: 170, width: 105, source: 'https://www.reddit.com/r/LeaguesofVotann/comments/1nqwahb/' }],
  ['khorne lord of skulls', { length: 193, width: 119, source: 'https://www.reddit.com/r/WorldEaters40k/comments/1f06zsv/lord_of_skulls_quastion/' }],
  ['kill tank', { length: 229, width: 127, source: 'https://www.reddit.com/r/orks/comments/ne5ezj/' }],
  ['terrax-pattern termite', { length: 171, width: 89, source: 'https://bolterandchainsword.com/topic/376231-terrax-pattern-termite-question/#findComment-5875258' }],
  ['hammerfall bunker', { length: 127, width: 127, source: 'https://www.reddit.com/r/ImperialFists/comments/11g0kqg/' }],
  ['land raider', { length: 169, width: 96, source: landRaiderSource }],
  ['land raider excelsior', { length: 169, width: 96, source: 'https://ordinatus.fandom.com/wiki/Space_Marines%3A_HQ_Command_Tanks' }],
  ['venerable land raider', { length: 169, width: 96, source: 'https://www.plasticwargaming.com/en/warhammer-40k--space-marines-land-raider/' }],
  ['mastodon', { length: 280, width: 180, source: 'https://www.reddit.com/r/Salamanders40k/comments/s1t87d/mastodon_size/' }],
  ['plagueburst crawler', { length: 152, width: 122, source: 'https://www.reddit.com/r/deathguard40k/comments/jgkujh/' }],
  ...['predator annihilator', 'predator destructor'].map(name => [name,
    { length: 120, width: 80, source: 'https://lemmy.world/post/1328440' }] as const),
  ...['battle tank', 'commander', 'demolisher', 'eradicator', 'executioner', 'exterminator', 'punisher', 'vanquisher']
    .map(variant => ['leman russ ' + variant, lemanRuss] as const),
  ['rhino primaris', { length: 115, width: 75, source: 'https://ordinatus.fandom.com/wiki/Space_Marines%3A_HQ_Command_Tanks' }],
  ['whirlwind', { length: 115, width: 75, source: 'https://www.brueckenkopf-online.com/2010/review-space-marine-whirlwind/' }],
  ...['rhino', 'imperial rhino', 'sororitas rhino'].map(name => [name, { length: 115, width: 75, source: rhinoSource }] as const),
  ...['rogal dorn battle tank', 'rogal dorn commander'].map(name => [name, { length: 148, width: 127, source }] as const),
  ['sagitaur', { length: 121, width: 76, source: 'https://www.reddit.com/r/LeaguesofVotann/comments/1jpqwto/' }],
  ['sicaran', { length: 160, width: 130, source: 'https://www.reddit.com/r/Warhammer40k/comments/1588mgq/gladiator_reaper/' }],
  ...['skorpius disintegrator', 'skorpius dunerider'].map(name => [name,
    { length: 159, width: 89, source: 'https://www.reddit.com/r/AdeptusMechanicus/comments/fiesnm/' }] as const),
  ...['taurox', 'taurox prime'].map(name => [name, { length: 109, width: 69, source }] as const),
  // Bounding rectangles of 40kdc digital outlines, converted from inches and rounded to millimetres.
  ...['acastus knight asterius', 'acastus knight porphyrion', 'chaos acastus knight asterius', 'chaos acastus knight porphyrion']
    .map(name => [name, { length: 217, width: 187, source: digitalHullSource }] as const),
  ['baal predator', { length: 128, width: 111, source: digitalHullSource }],
  ['castigator', { length: 152, width: 115, source: digitalHullSource }],
  ['chaos land raider', { length: 176, width: 163, source: digitalHullSource }],
  ...['chaos predator annihilator', 'chaos predator destructor']
    .map(name => [name, { length: 128, width: 116, source: digitalHullSource }] as const),
  ['chaos rhino', { length: 126, width: 95, source: digitalHullSource }],
  ['chaos vindicator', { length: 152, width: 90, source: digitalHullSource }],
  ['convergence of dominion', { length: 77, width: 54, source: digitalHullSource }],
  ['deathstrike', { length: 131, width: 82, source: digitalHullSource }],
  ['exorcist', { length: 133, width: 88, source: digitalHullSource }],
  ['feculent gnarlmaw', { length: 111, width: 103, source: digitalHullSource }],
  ['hellhound', { length: 114, width: 77, source: digitalHullSource }],
  ['hierophant', { length: 241, width: 221, source: digitalHullSource }],
  ['hydra', { length: 122, width: 90, source: digitalHullSource }],
  ...['immolator', 'sisters of battle immolator'].map(name => [name, { length: 148, width: 88, source: digitalHullSource }] as const),
  ['land raider crusader', { length: 175, width: 162, source: digitalHullSource }],
  ['land raider redeemer', { length: 176, width: 150, source: digitalHullSource }],
  ['manticore', { length: 114, width: 88, source: digitalHullSource }],
  ['miasmic malignifier', { length: 144, width: 132, source: digitalHullSource }],
  ['noctilith crown', { length: 225, width: 101, source: digitalHullSource }],
  ['phantom titan', { length: 408, width: 240, source: digitalHullSource }],
  ...['razorback', 'relic razorback'].map(name => [name, { length: 129, width: 85, source: digitalHullSource }] as const),
  ['revenant titan', { length: 209, width: 184, source: digitalHullSource }],
  ['seraptek heavy construct', { length: 296, width: 227, source: digitalHullSource }],
  ['skull altar', { length: 137, width: 119, source: digitalHullSource }],
  ['sporocyst', { length: 150, width: 133, source: digitalHullSource }],
  ['tidewall gunrig', { length: 160, width: 148, source: 'https://www.reddit.com/r/Tau40K/comments/1izcmck/' }],
  ['tidewall droneport', { length: 160, width: 148, source: digitalHullSource }],
  ['tidewall shieldline', { length: 270, width: 76, source: digitalHullSource }],
  ['triarch stalker', { length: 118, width: 94, source: digitalHullSource }],
  ['vindicator', { length: 152, width: 90, source: digitalHullSource }],
  ['wyvern', { length: 122, width: 79, source: digitalHullSource }],
]);
