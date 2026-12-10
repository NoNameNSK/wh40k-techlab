import { readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { auditAiRelease, type ReleaseMatch } from './ai-release-gate.ts';
import { verifyReleaseReplay, type RecordedReleaseMatch } from './ai-release-replay.ts';
import { transferScenario } from './ai-transfer.ts';

const { values } = parseArgs({ options: {
  training: { type: 'string', multiple: true },
  comparison: { type: 'string', multiple: true },
} });
if (!values.training?.length || !values.comparison?.length) {
  throw Error('Pass each evaluation summary with --training or --comparison');
}
async function rows<T>(paths: string[]) {
  const batches = await Promise.all(paths.map(async path => {
    const batch: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (!Array.isArray(batch)) throw Error('Expected an evaluation summary array: ' + path);
    return batch as T[];
  }));
  return batches.flat();
}
const training = await rows<{ scenario: ReturnType<typeof transferScenario> }>(values.training);
const comparison: ReleaseMatch[] = [];
for (const path of values.comparison) {
  const batch = await rows<RecordedReleaseMatch>([path]);
  for (const match of batch) {
    comparison.push(await verifyReleaseReplay(dirname(path), match));
  }
}
if ([...training, ...comparison].some(row => !row?.scenario)) {
  throw Error('Summary is missing scenario metadata. Regenerate it with the current evaluator.');
}
const result = auditAiRelease(comparison, training.map(row => row.scenario));
console.log(JSON.stringify(result, null, 2));
if (!result.passed) process.exitCode = 1;
