import { spawn } from 'node:child_process';

const child = spawn(process.execPath, [
  '--env-file=data/armageddon.env', '--env-file-if-exists=.env', '--disable-warning=ExperimentalWarning', 'apps/server/main.ts',
], { stdio:'inherit', env:{...process.env, TECHLAB_LOCAL_CODEX:'1', HOST:'127.0.0.1'} });
for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => { if (!child.killed) child.kill(signal); });
child.on('error', error => { console.error(error.message); process.exitCode=1; });
child.on('exit', (code, signal) => { process.exitCode=code ?? (signal === 'SIGINT' ? 130 : 1); });
