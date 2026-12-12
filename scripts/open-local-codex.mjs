import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { codexEnvironment, codexExecutable } from '../apps/server/codex-opponent.ts';

const child = spawn(codexExecutable(), [
  '-c', 'features.enable_request_compression=false', ...process.argv.slice(2),
], {
  cwd: fileURLToPath(new URL('..', import.meta.url)),
  env: codexEnvironment(),
  stdio: 'inherit',
});

child.on('error', error => {
  console.error(`Не удалось запустить Codex (${error.code ?? 'ошибка запуска'}).`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1);
});
