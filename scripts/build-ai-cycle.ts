import { readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { SelfPlayCycle, SelfPlayFinding } from './ai-plateau.ts';
import type { ReleaseMatch } from './ai-release-gate.ts';

const { values } = parseArgs({ options: {
  index: { type: 'string' }, expected: { type: 'string' }, output: { type: 'string' },
  summary: { type: 'string', multiple: true }, findings: { type: 'string' }, 'gain-summary': { type: 'string', multiple: true },
} });
const index = Number(values.index), expectedMatches = Number(values.expected);
if (!values.output || !values.summary?.length || !Number.isSafeInteger(index) || index < 1 ||
    !Number.isSafeInteger(expectedMatches) || expectedMatches < 1) {
  throw Error('Use --index N --expected N --summary FILE --output FILE [--findings FILE] [--gain-summary FILE]');
}

const reportDirectory = dirname(resolve(values.output));
const rebase = (source: string, path: string) => relative(reportDirectory, resolve(dirname(source), path));
async function recordedMatches(files: string[]) {
  const matches = [];
  for (const file of files) {
    const rows = JSON.parse(await readFile(file, 'utf8')) as (ReleaseMatch & { game: number })[];
    if (!Array.isArray(rows)) throw Error('Expected an evaluation summary array: ' + file);
    for (const row of rows) {
      if (!Number.isSafeInteger(row.game) || row.game < 1) throw Error('Invalid game number in ' + file);
      const name = String(row.game).padStart(2, '0') + '-replay.json.gz';
      matches.push({ ...row, replay: rebase(file, name) });
    }
  }
  return matches;
}
const matches = await recordedMatches(values.summary);
const findingsFile = values.findings;
const findings = findingsFile ? (JSON.parse(await readFile(findingsFile, 'utf8')) as SelfPlayFinding[])
  .map(finding => ({ ...finding, replay: finding.replay ? rebase(findingsFile, finding.replay) : '' })) : [];
const cycle = {
  index, expectedMatches, matches, findings,
  complete: matches.length === expectedMatches && matches.every(match => match.finished && !match.error),
  gainMatches: await recordedMatches(values['gain-summary'] ?? []),
} satisfies SelfPlayCycle;
await writeFile(values.output, JSON.stringify(cycle, null, 2) + '\n', { flag: 'wx' });
