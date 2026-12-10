import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { replay } from '@techlab/protocol';
import { analyzeReplay, renderAnalysis } from './replay-analysis.ts';

const input = process.argv[2];
if (!input || !/\.json(?:\.gz)?$/i.test(input)) throw new Error('Укажите путь к повтору .json или .json.gz');
const stem = input.replace(/(?:-replay)?\.json(?:\.gz)?$/i, '');
const inputLog = process.argv[3] ?? stem + '-decisions.txt';
const buffer = await readFile(input);
const data = replay.parse(JSON.parse((/\.gz$/i.test(input) ? gunzipSync(buffer) : buffer).toString('utf8')));
const log = await readFile(inputLog, 'utf8').catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT' || process.argv[3]) throw error;
  return '';
});
const report = analyzeReplay(data.initial, data.events, log);
await writeFile(stem + '-review.md', renderAnalysis(report, basename(input)));
await writeFile(stem + '-review.json', JSON.stringify(report, null, 2) + '\n');
console.log(stem + '-review.md');
