// API client with automatic Firebase ID token injection, retry, and SSE streaming parser

import { resolveApiUrl } from './localStore.js';

let tokenProvider = async () => null;

export function setTokenProvider(fn) {
  tokenProvider = fn;
}

async function getAuthHeaders(extra = {}) {
  const token = await tokenProvider();
  const headers = { ...extra };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function apiRequest(path, options = {}) {
  const { body, headers = {}, retries = 0, ...rest } = options;
  const isFormData = body instanceof FormData;
  const authHeaders = await getAuthHeaders(
    isFormData ? headers : { 'Content-Type': 'application/json', ...headers }
  );

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(resolveApiUrl(path), {
        ...rest,
        headers: authHeaders,
        body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      });

      const contentType = resp.headers.get('content-type') || '';
      if (path.startsWith('/api/') && !contentType.includes('application/json')) {
        const err = new Error('API server not reachable at this origin.');
        err.status = 503;
        err.code = 'NON_JSON_RESPONSE';
        throw err;
      }
      const data = contentType.includes('application/json') ? await resp.json() : await resp.text();

      if (!resp.ok) {
        const err = new Error(data?.error || `Request failed (${resp.status})`);
        err.status = resp.status;
        err.code = data?.code;
        err.data = data;
        throw err;
      }
      return data;
    } catch (err) {
      lastErr = err;
      if (attempt < retries && (!err.status || err.status >= 500)) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

export async function streamChatRequest(payload, handlers = {}, signal) {
  const authHeaders = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const resp = await fetch(resolveApiUrl('/api/chat/stream'), {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(payload),
    signal,
  });

  if (!resp.ok) {
    let errMsg = `Chat request failed (${resp.status})`;
    let code = 'ERROR';
    try {
      const data = await resp.json();
      errMsg = data.error || errMsg;
      code = data.code || code;
    } catch {}
    const err = new Error(errMsg);
    err.status = resp.status;
    err.code = code;
    throw err;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatchBlock = (block) => {
    const lines = block.split('\n');
    let eventName = 'message';
    let dataLines = [];
    for (const line of lines) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim();
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n'));
      handlers[eventName]?.(parsed);
    } catch {}
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      if (part.trim()) dispatchBlock(part);
    }
  }
  if (buffer.trim()) dispatchBlock(buffer);
}
