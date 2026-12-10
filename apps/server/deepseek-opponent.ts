import { chooseModelDecision, CodexOpponentError, parseModelDecision } from './codex-opponent.ts';
import type { CodexTraceSink } from './codex-trace.ts';
import type { Room } from '@techlab/protocol';

const roomKeys = new Map<string, string>();

type DeepSeekUsage = {
  prompt_tokens?: number;
  prompt_cache_hit_tokens?: number;
  prompt_cache_miss_tokens?: number;
  completion_tokens?: number;
};

export function setDeepSeekRoomKey(code: string, key: string) {
  roomKeys.set(code, key);
}

export function forgetDeepSeekRoomKey(code: string) {
  roomKeys.delete(code);
}

export function deepSeekAvailable() {
  return !!process.env.DEEPSEEK_API_KEY?.trim();
}

export function chooseDeepSeekDecision(context: unknown, query: (payload: unknown) => Promise<unknown>,
  feedback?: string, trace?: CodexTraceSink, send = fetch, room?: Pick<Room, 'code' | 'deepSeek'>) {
  const key = room?.deepSeek?.ownKey ? roomKeys.get(room.code) : process.env.DEEPSEEK_API_KEY?.trim();
  const model = room?.deepSeek?.model || process.env.TECHLAB_DEEPSEEK_MODEL?.trim() || 'deepseek-flash';
  if (!key) throw new CodexOpponentError('Введите ключ API в настройках DeepSeek для этой партии');
  return chooseModelDecision('DeepSeek', context, query, feedback, trace, async (prompt, timeout, log) => {
    let response: Response;
    try {
      response = await send('https://api.deepseek.com/chat/completions', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 2500, reasoning_effort: 'none', response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: 'Return a single JSON object with kind, payload, reason and plan. Example: ' +
            JSON.stringify({ kind: 'action', payload: { type: 'approve' }, reason: '', plan: '' }) },
          { role: 'user', content: prompt }] }),
      });
    } catch {
      throw new CodexOpponentError('Запрос к DeepSeek прервался или истекло время ожидания');
    }
    if (!response.ok) {
      await response.body?.cancel();
      log?.({ type: 'api-error', provider: 'DeepSeek', model, status: response.status });
      throw new CodexOpponentError(response.status === 401 ? 'DeepSeek отклонил ключ API' :
        response.status === 402 ? 'Недостаточно средств на аккаунте DeepSeek' :
        response.status === 429 ? 'DeepSeek ограничил частоту запросов' : `DeepSeek API вернул HTTP ${response.status}`);
    }
    const data = await response.json().catch(() => undefined) as {
      choices?: { message?: { content?: unknown }; finish_reason?: string }[];
      usage?: DeepSeekUsage;
    } | undefined;
    const usage = data?.usage;
    if (usage) log?.({ type: 'token-usage', model, promptTokens: usage.prompt_tokens,
      cacheHitTokens: usage.prompt_cache_hit_tokens, cacheMissTokens: usage.prompt_cache_miss_tokens,
      completionTokens: usage.completion_tokens });
    const choice = data?.choices?.[0];
    if (typeof choice?.message?.content !== 'string' || !choice.message.content.trim() || choice.finish_reason === 'length') {
      throw new CodexOpponentError('DeepSeek вернул пустой или обрезанный ответ');
    }
    return parseModelDecision(choice.message.content, log);
  });
}
