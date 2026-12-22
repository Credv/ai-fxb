/* Cloudflare Worker:迟到名单读写接口(/api/late),数据存 Workers KV。
 * 静态页面仍由同项目的 assets 托管;只有未命中静态资产的请求(即 /api/*)会进到这里。
 * 一次性配置(Cloudflare 后台):
 *   - KV 绑定 LATE_KV(wrangler.jsonc 里写 namespace id)
 *   - 变量与密钥:LATE_VIEW_PASSWORD(查看口令)、LATE_ADMIN_TOKEN(管理口令)
 * 数据只有一份,键 late:current。
 */
const KEY = 'late:current';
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
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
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

async function handleLate(request, env) {
  const kv = env.LATE_KV;
  const viewPass = env.LATE_VIEW_PASSWORD || '';
  const adminToken = env.LATE_ADMIN_TOKEN || '';
  if (!kv || !viewPass || !adminToken) {
    return json({ error: 'not-configured', message: '服务端尚未配置 KV 或查看/管理口令' }, 503);
  }

  if (request.method === 'GET') {
    const pass = request.headers.get('x-late-pass') || '';
    const token = bearer(request);
    const isViewer = pass ? await safeEqual(pass, viewPass) : false;
    const isAdmin = token ? await safeEqual(token, adminToken) : false;
    if (!isViewer && !isAdmin) return json({ error: 'unauthorized', message: '口令不对' }, 401);
    const saved = await kv.get(KEY, { type: 'json' });
    if (!saved) return json({ error: 'no-data', message: '暂无名单' }, 404);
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
    const { data, error } = validatePayload(body);
    if (error) return json({ error: 'bad-data', message: error }, 400);
    const saved = { ...data, updatedAt: new Date().toISOString() };
    await kv.put(KEY, JSON.stringify(saved));
    return json(saved, 200);
  }

  return json({ error: 'method-not-allowed', message: '不支持的请求方法' }, 405);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    if (path === '/api/late') {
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
