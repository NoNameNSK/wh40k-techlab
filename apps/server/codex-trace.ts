type TraceEvent = { type: string; [key: string]: unknown };
export type CodexTraceSink = (event: TraceEvent) => void;
type Record = { timestamp: string; version: number; event: TraceEvent };

const history = new Map<string, Record[]>();
const maxRooms = 12;
const maxEntries = 24;
const maxRoomBytes = 2_000_000;

export function redactCodexTrace(text: string) {
  return text
    .replace(/\b(https?:\/\/)[^\s/@'"]+:[^\s/@'"]+@/gi, '$1[redacted]@')
    .replace(/\b((?:proxy-)?authorization["']?\s*[:=]\s*["']?(?:bearer|basic)\s+)[^\s"',;]+/gi, '$1[redacted]')
    .replace(/\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token)["']?\s*[:=]\s*["']?)[^\s"',;]+/gi, '$1[redacted]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}/g, '[redacted]');
}

export function appendCodexTrace(code: string, version: number, event: TraceEvent) {
  const sanitized: TraceEvent = JSON.parse(JSON.stringify(event), (key, value) => {
    if (/^(?:authorization|proxy-authorization|password|token|api[_-]?key|access[_-]?token|refresh[_-]?token)$/i.test(key)) return '[redacted]';
    return typeof value === 'string' ? redactCodexTrace(value) : value;
  });
  const record = { timestamp: new Date().toISOString(), version,
    event: JSON.stringify(sanitized).length <= maxRoomBytes ? sanitized : { type: event.type, omitted: 'Слишком большой запрос для журнала' } };
  const records = history.get(code) ?? [];
  records.push(record);
  if (records.length > maxEntries) records.splice(0, records.length - maxEntries);
  while (records.length > 1 && JSON.stringify(records).length > maxRoomBytes) records.shift();
  history.delete(code);
  history.set(code, records);
  while (history.size > maxRooms) history.delete(history.keys().next().value!);
}

export function codexTraceForRoom(code: string) {
  return history.get(code) ?? [];
}
