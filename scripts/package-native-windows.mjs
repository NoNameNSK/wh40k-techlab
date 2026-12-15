import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Build the Windows x64 archive on Windows x64.');
const root = fileURLToPath(new URL('../', import.meta.url));
const output = resolve(process.argv[2] ?? 'release/NadvalCyberFly-windows-x64.zip');
const postgres = process.env.TECHLAB_PG_HOME ?? join(process.env.ProgramFiles, 'PostgreSQL', '17');
await mkdir(dirname(output), { recursive: true });
const stage = await mkdtemp(join(dirname(output), '.native-stage-'));

function run(executable, args, env = process.env) {
  const result = spawnSync(executable, args, { cwd: root, stdio: 'inherit', windowsHide: true, env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(`${executable} exited with code ${result.status}`);
}

const pendingZip = stage + '.zip';
try {
  const core = join(stage, 'source.tar.gz');
  run(process.execPath, ['scripts/package-portable.mjs', core]);
  run('tar.exe', ['-xzf', core, '-C', stage]);
  await rm(core);
  run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', 'apps/web', '--configLoader', 'native',
    '--outDir', join(stage, 'apps/web/dist')]);

  for (const name of ['Start-Techlab-Native.cmd', 'start-techlab-native.ps1']) await cp(join(root, name), join(stage, name));
  await mkdir(join(stage, 'runtime', 'postgres'), { recursive: true });
  await cp(process.execPath, join(stage, 'runtime/node.exe'));
  for (const folder of ['bin', 'share', 'lib']) {
    await cp(join(postgres, folder), join(stage, 'runtime/postgres', folder), { recursive: true });
  }
  for (const file of ['server_license.txt', 'commandlinetools_3rd_party_licenses.txt']) {
    await cp(join(postgres, file), join(stage, 'runtime/postgres', file));
  }

  const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
  for (const [path, info] of Object.entries(lock.packages)) {
    if (!/^node_modules\/(?:@[^/]+\/)?[^/]+$/.test(path) || info.link || info.dev) continue;
    try { await cp(join(root, path), join(stage, path), { recursive: true }); }
    catch (error) { if (error.code !== 'ENOENT' || !info.optional) throw error; }
  }
  run('powershell.exe', ['-NoProfile', '-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:TECHLAB_PACKAGE_STAGE,$env:TECHLAB_PACKAGE_ZIP,[IO.Compression.CompressionLevel]::Fastest,$false)"],
  { ...process.env, TECHLAB_PACKAGE_STAGE: stage, TECHLAB_PACKAGE_ZIP: pendingZip });
  await rename(pendingZip, output);
  console.log(output);
} finally {
  await rm(stage, { recursive: true, force: true });
  await rm(pendingZip, { force: true });
}
