/* Cloudflare Worker:迟到名单读写接口(/api/late、/api/late/history),数据存 Workers KV。
 * 静态页面仍由同项目的 assets 托管;只有未命中静态资产的请求(即 /api/*)会进到这里。
 * /api/exam/* 走 worker/exam.js(统一考试,数据存 D1:EXAM_DB),/api/late 逻辑保持原样。
 * 一次性配置(Cloudflare 后台):
 *   - KV 绑定 LATE_KV(wrangler.jsonc 里写 namespace id)
 *   - 变量与密钥:LATE_VIEW_PASSWORD(查看口令)、LATE_ADMIN_TOKEN(管理口令)
 * KV 键:
 *   - late:current         当前名单(只有日期为北京今天才会返回给展示页;跨天后自动归档并清掉)
 *   - late:hist:YYYY-MM-DD 按天归档的历史名单(每天发布时写入,可随时按日期调出;PUT /api/late/history 可单独更正历史某天)
 *   - late:settings        展示设置(showYesterday:是否在今日下方同时展示昨日名单)
 */
const KEY = 'late:current';
const HIST_PREFIX = 'late:hist:';
const SETTINGS_KEY = 'late:settings';
const MAX_BODY = 64 * 1024;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

async function sha256(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return new Uint8Array(buf);
}

// 定长摘要逐字节比较,不因前缀匹配长度不同而提前返回
async function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const [da, db] = await Promise.all([sha256(a), sha256(b)]);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da[i] ^ db[i];
  return diff === 0;
}

function bearer(request) {
  const h = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : '';
}

function cleanText(v, max) {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!s || s.length > max) return null;
  return s;
}

function isRealDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function beijingToday(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(d);
  const get = (t) => {
    const p = parts.find((x) => x.type === t);
    return p ? p.value : '';
  };
  return get('year') + '-' + get('month') + '-' + get('day');
}

function validatePayload(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: '请求体必须是 JSON 对象' };
  const date = typeof body.date === 'string' && isRealDate(body.date) ? body.date : '';
  if (!date) return { error: 'date 需为 YYYY-MM-DD 的有效日期' };
  if (!Array.isArray(body.classes)) return { error: 'classes 必须是数组' };
  if (body.classes.length > 100) return { error: '班级数量过多' };
  const classes = [];
  let total = 0;
  for (let i = 0; i < body.classes.length; i++) {
    const c = body.classes[i];
    const name = cleanText(c && c.name, 40);
    if (!name) return { error: '第 ' + (i + 1) + ' 个班级名称缺失或过长' };
    const students = Array.isArray(c.students) ? c.students : [];
    if (students.length > 200) return { error: name + ' 名单过长' };
    const names = [];
    for (let j = 0; j < students.length; j++) {
      const n = cleanText(students[j], 30);
      if (!n) return { error: name + ' 含空白或过长的姓名' };
      names.push(n);
    }
    total += names.length;
    classes.push({ name, students: names });
  }
  return { data: { date, classes, total } };
}

async function canView(request, viewPass, adminToken) {
  const pass = request.headers.get('x-late-pass') || '';
  const token = bearer(request);
  const isViewer = pass ? await safeEqual(pass, viewPass) : false;
  const isAdmin = token ? await safeEqual(token, adminToken) : false;
  return isViewer || isAdmin;
}

async function archiveIfMissing(kv, data) {
  if (!data || typeof data !== 'object' || !isRealDate(data.date)) return;
  const hk = HIST_PREFIX + data.date;
  const existing = await kv.get(hk);
  if (existing === null) await kv.put(hk, JSON.stringify(data));
}

async function listHistoryDates(kv) {
  const dates = new Set();
  let cursor;
  for (let page = 0; page < 50; page++) {
    const res = await kv.list({ prefix: HIST_PREFIX, cursor, limit: 1000 });
    const keys = (res && res.keys) || [];
    for (let i = 0; i < keys.length; i++) {
      const name = keys[i] && keys[i].name;
      if (typeof name === 'string' && name.startsWith(HIST_PREFIX)) {
        const d = name.slice(HIST_PREFIX.length);
        if (isRealDate(d)) dates.add(d);
      }
    }
    if (!res || res.list_complete || !res.cursor) break;
    cursor = res.cursor;
  }
  return Array.from(dates).sort().reverse();
}

async function handleLate(request, env) {
  const kv = env.LATE_KV;
  const viewPass = env.LATE_VIEW_PASSWORD || '';
  const adminToken = env.LATE_ADMIN_TOKEN || '';
  if (!kv || !viewPass || !adminToken) {
    return json({ error: 'not-configured', message: '服务端尚未配置 KV 或查看/管理口令' }, 503);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');

  if (request.method === 'GET') {
    if (!(await canView(request, viewPass, adminToken))) {
      return json({ error: 'unauthorized', message: '口令不对' }, 401);
    }

    if (path.endsWith('/settings')) {
      const s = await kv.get(SETTINGS_KEY, { type: 'json' });
      return json({ showYesterday: !!(s && s.showYesterday === true) }, 200);
    }

    if (path.endsWith('/history')) {
      const dates = await listHistoryDates(kv);
      const items = [];
      for (let i = 0; i < dates.length; i++) {
        const h = await kv.get(HIST_PREFIX + dates[i], { type: 'json' });
        if (!h) continue;
        items.push({
          date: dates[i],
          classes: Array.isArray(h.classes) ? h.classes.length : 0,
          total: typeof h.total === 'number' ? h.total : 0,
          updatedAt: typeof h.updatedAt === 'string' ? h.updatedAt : ''
        });
      }
      return json({ dates: items }, 200);
    }

    const dateParam = url.searchParams.get('date') || '';
    if (dateParam) {
      if (!isRealDate(dateParam)) return json({ error: 'bad-date', message: '日期格式应为 YYYY-MM-DD' }, 400);
      const hist = await kv.get(HIST_PREFIX + dateParam, { type: 'json' });
      if (!hist) return json({ error: 'no-data', message: '该日期暂无名单记录' }, 404);
      return json(hist, 200);
    }

    const saved = await kv.get(KEY, { type: 'json' });
    if (!saved) return json({ error: 'no-data', message: '今日暂无名单' }, 404);
    if (saved.date !== beijingToday()) {
      // 新的一天:把前一天(或更早)的名单归档留档,并从当前数据里清掉,展示页不再显示昨天的内容
      await archiveIfMissing(kv, saved);
      if (typeof kv.delete === 'function') await kv.delete(KEY);
      return json({ error: 'no-data', message: '今日暂无名单' }, 404);
    }
    return json(saved, 200);
  }

  if (request.method === 'PUT' || request.method === 'POST') {
    const token = bearer(request);
    if (!token || !(await safeEqual(token, adminToken))) {
      return json({ error: 'unauthorized', message: '管理口令不对' }, 401);
    }
    let text;
    try {
      text = await request.text();
    } catch {
      return json({ error: 'bad-body', message: '读取请求体失败' }, 400);
    }
    if (text.length > MAX_BODY) return json({ error: 'too-large', message: '内容过大' }, 413);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'bad-json', message: '请求体不是合法 JSON' }, 400);
    }
    if (path.endsWith('/settings')) {
      if (!body || typeof body !== 'object' || typeof body.showYesterday !== 'boolean') {
        return json({ error: 'bad-data', message: 'showYesterday 需为布尔值' }, 400);
      }
      const savedSettings = { showYesterday: body.showYesterday, updatedAt: new Date().toISOString() };
      await kv.put(SETTINGS_KEY, JSON.stringify(savedSettings));
      return json({ showYesterday: savedSettings.showYesterday }, 200);
    }
    if (path.endsWith('/history')) {
      const { data, error } = validatePayload(body);
      if (error) return json({ error: 'bad-data', message: error }, 400);
      if (data.date >= beijingToday()) {
        return json({ error: 'bad-date', message: '历史更正只能选择今天之前的日期' }, 400);
      }
      const saved = { ...data, updatedAt: new Date().toISOString() };
      // 只覆盖历史记录,不动 late:current,避免更正昨日时把今日展示顶掉
      await kv.put(HIST_PREFIX + data.date, JSON.stringify(saved));
      return json(saved, 200);
    }
    const { data, error } = validatePayload(body);
    if (error) return json({ error: 'bad-data', message: error }, 400);

    // 换日期发布时,先把上一天的当前数据归档(历史里已有则保持)
    const prev = await kv.get(KEY, { type: 'json' });
    if (prev && typeof prev === 'object' && prev.date && prev.date !== data.date) {
      await archiveIfMissing(kv, prev);
    }
    const saved = { ...data, updatedAt: new Date().toISOString() };
    // 每天发布时写入当天历史(同一天重复发布覆盖为最新版本)
    await kv.put(HIST_PREFIX + data.date, JSON.stringify(saved));
    await kv.put(KEY, JSON.stringify(saved));
    return json(saved, 200);
  }

  return json({ error: 'method-not-allowed', message: '不支持的请求方法' }, 405);
}

import { handleExam } from './exam.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    if (path === '/api/exam' || path.startsWith('/api/exam/')) {
      try {
        return await handleExam(request, env);
      } catch {
        return json({ error: 'internal', message: '服务端内部错误' }, 500);
      }
    }
    if (path === '/api/late' || path === '/api/late/history' || path === '/api/late/settings') {
      try {
        return await handleLate(request, env);
      } catch {
        return json({ error: 'internal', message: '服务端内部错误' }, 500);
      }
    }
    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') return env.ASSETS.fetch(request);
    return json({ error: 'not-found', message: 'Not Found' }, 404);
  }
};
