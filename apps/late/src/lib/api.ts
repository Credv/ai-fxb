import type { HistoryEntry, LateData, LatePayload, LateSettings } from './types';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function fallbackMessage(status: number): string {
  if (status === 401) return '口令不对';
  if (status === 503) return '服务端尚未配置完成（KV 或口令密钥）';
  if (status === 413) return '内容过大';
  if (status >= 500) return '服务端暂时不可用，请稍后再试';
  return `请求失败（HTTP ${status}）`;
}

async function errorFrom(res: Response): Promise<ApiError> {
  let code = 'http-' + res.status;
  let message = fallbackMessage(res.status);
  try {
    const j = (await res.json()) as { error?: string; message?: string };
    if (j.error) code = j.error;
    if (j.message) message = j.message;
  } catch { /* 非 JSON 响应用状态码兜底 */ }
  return new ApiError(message, res.status, code);
}

// 查看:口令放请求头(不进 URL),内容由 Worker 校验后才返回;传 date 可调出某天的历史记录
export async function fetchLate(pass: string, date?: string): Promise<LateData | null> {
  const url = date ? `/api/late?date=${encodeURIComponent(date)}` : '/api/late';
  const res = await fetch(url, {
    headers: { 'x-late-pass': pass },
    cache: 'no-store'
  });
  if (res.status === 404) return null;
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as LateData;
}

// 管理:读取当前已发布内容(404 表示还没有数据,口令本身有效);传 date 读取历史某天
export async function fetchAsAdmin(token: string, date?: string): Promise<LateData | null> {
  const url = date ? `/api/late?date=${encodeURIComponent(date)}` : '/api/late';
  const res = await fetch(url, {
    headers: { authorization: 'Bearer ' + token },
    cache: 'no-store'
  });
  if (res.status === 404) return null;
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as LateData;
}

export async function fetchSettings(pass: string): Promise<LateSettings> {
  const res = await fetch('/api/late/settings', {
    headers: { 'x-late-pass': pass },
    cache: 'no-store'
  });
  if (!res.ok) throw await errorFrom(res);
  const data = (await res.json()) as { showYesterday?: unknown };
  return { showYesterday: data.showYesterday === true };
}

export async function fetchSettingsAsAdmin(token: string): Promise<LateSettings> {
  const res = await fetch('/api/late/settings', {
    headers: { authorization: 'Bearer ' + token },
    cache: 'no-store'
  });
  if (!res.ok) throw await errorFrom(res);
  const data = (await res.json()) as { showYesterday?: unknown };
  return { showYesterday: data.showYesterday === true };
}

export async function saveSettings(token: string, settings: LateSettings): Promise<LateSettings> {
  const res = await fetch('/api/late/settings', {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + token
    },
    body: JSON.stringify({ showYesterday: settings.showYesterday }),
    cache: 'no-store'
  });
  if (!res.ok) throw await errorFrom(res);
  const data = (await res.json()) as { showYesterday?: unknown };
  return { showYesterday: data.showYesterday === true };
}

export async function fetchHistory(token: string): Promise<HistoryEntry[]> {
  const res = await fetch('/api/late/history', {
    headers: { authorization: 'Bearer ' + token },
    cache: 'no-store'
  });
  if (!res.ok) throw await errorFrom(res);
  const data = (await res.json()) as { dates?: HistoryEntry[] };
  return Array.isArray(data.dates) ? data.dates : [];
}

export async function saveLate(token: string, payload: LatePayload): Promise<LateData> {
  const res = await fetch('/api/late', {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + token
    },
    body: JSON.stringify(payload),
    cache: 'no-store'
  });
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as LateData;
}

// 管理:单独更正历史某天(如昨日)的名单,不会改动当前已发布的今日名单
export async function saveLateHistory(token: string, payload: LatePayload): Promise<LateData> {
  const res = await fetch('/api/late/history', {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + token
    },
    body: JSON.stringify(payload),
    cache: 'no-store'
  });
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as LateData;
}
