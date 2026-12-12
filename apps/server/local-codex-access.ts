import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const directory = new URL('../../.techlab-local-codex/', import.meta.url);
export const tokenPath = new URL('token', directory);

export function loopbackAddress(host: string) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(host);
}

export function localBrowserHost(host: string) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(host.toLowerCase());
}

export function isLocalCodexRequest(req: { ip: string; headers: { host?: string } }) {
  return loopbackAddress(req.ip) && localBrowserHost(req.headers.host ?? '');
}

export function validLocalCodexToken(header: string | undefined, token: string) {
  const presented = /^Bearer ([\w-]{43})$/.exec(header ?? '')?.[1];
  return !!presented && token.length === 43 && timingSafeEqual(Buffer.from(presented), Buffer.from(token));
}

export async function localCodexToken() {
  await mkdir(directory, { mode: 0o700, recursive: true });
  try { await writeFile(tokenPath, randomBytes(32).toString('base64url'), { flag: 'wx', mode: 0o600 }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  const token = (await readFile(fileURLToPath(tokenPath), 'utf8')).trim();
  if (!/^[\w-]{43}$/.test(token)) throw Error('Invalid local Codex token');
  return token;
}
