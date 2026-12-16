import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext } from '@playwright/test';
import WebSocket from 'ws';
import { type Command, type Room } from '@techlab/protocol';

export async function connect(api: APIRequestContext, origin: string, code: string) {
  const cookies = (await api.storageState()).cookies.map(cookie => cookie.name + '=' + cookie.value).join('; ');
  const socket = new WebSocket(origin.replace(/^http/, 'ws') + '/api/rooms/' + code + '/live', { origin, headers: { cookie: cookies } });
  let room: Room;
  const inbox: { type: string; id?: string; error?: string }[] = [];
  socket.on('message', raw => {
    const message = JSON.parse(raw.toString());
    if (message.type === 'state') room = message.room;
    else inbox.push(message);
  });
  await expect.poll(() => room?.code, { intervals: [10, 20, 50] }).toBe(code);
  return {
    current: () => room,
    close: () => socket.close(),
    async send(action: Command['action'], version: number, error?: RegExp) {
      const id = randomUUID();
      const start = inbox.length;
      socket.send(JSON.stringify({ id, version, action }));
      await expect.poll(() => inbox.slice(start).some(message => message.id === id || message.type === 'error'), { intervals: [10, 20, 50] }).toBeTruthy();
      const reply = inbox.slice(start).find(message => message.id === id || message.type === 'error');
      if (error) expect(reply?.error).toMatch(error);
      else expect(reply?.type, action.type + ' · ' + (reply?.error ?? 'нет подтверждения')).toBe('ack');
    },
  };
}

