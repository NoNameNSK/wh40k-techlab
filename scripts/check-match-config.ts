import { loadConfiguration } from '../apps/server/configuration.ts';

const args = process.argv.slice(2);
const requireComplete = args.includes('--require-complete');
const requireArmageddon = args.includes('--require-armageddon');
const eventCompanions = new Map([
  ['1.3', 'https://assets.warhammer-community.com/eng_14-10_wh40k_event_companion-rdwnqprl4c-nj8oqogadv.pdf'],
  ['1.4', 'https://assets.warhammer-community.com/eng_09-12_warhammer40k_event_companion-nhuujbdwr1-bkjc4crzf4.pdf'],
]);
const [layoutFile = process.env.TECHLAB_LAYOUTS_FILE, missionFile = process.env.TECHLAB_MISSIONS_FILE] =
  args.filter(arg => arg !== '--require-complete' && arg !== '--require-armageddon');
if (!layoutFile && !missionFile) {
  console.error('Укажите путь к раскладкам и паку миссий или задайте TECHLAB_LAYOUTS_FILE / TECHLAB_MISSIONS_FILE.');
  process.exitCode = 1;
} else {
  try {
    const { report, layouts } = await loadConfiguration(layoutFile, missionFile);
    const complete = report.expectedVariants > 0 && !report.missingVariants.length &&
      !report.incompleteLayouts.length && !report.terrainMeasurements.length;
    const armageddon = requireArmageddon ? {
      expectedVariants: 45,
      missingCompanionReference: layouts.filter(({ source }) =>
        !source || source.url.split('#')[0] !== eventCompanions.get(source.version)).map(layout => layout.id),
    } : undefined;
    const armageddonCandidate = armageddon && complete && layouts.length === armageddon.expectedVariants &&
      report.taggedVariants === armageddon.expectedVariants && report.expectedVariants === armageddon.expectedVariants &&
      armageddon.missingCompanionReference.length === 0;
    console.log(JSON.stringify({ ...report, complete, armageddon: armageddon && { ...armageddon, candidate: armageddonCandidate } }, null, 2));
    if (requireComplete && !complete) process.exitCode = 1;
    if (requireArmageddon && !armageddonCandidate) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
