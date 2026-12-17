import { readFileSync } from 'node:fs';
import { probeFailure } from './probe.ts';

const {saved,first,second}=JSON.parse(readFileSync('case.json','utf8'));
const result=probeFailure(saved,first,second,Number(process.argv[2]??1));
console.log(JSON.stringify(result));
if(!result.passed) process.exitCode=1;
