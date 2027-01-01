/* Cloudflare Worker：统一考试后端（/api/exam/*），数据存 D1 绑定 EXAM_DB，见 apps/exam/PLAN.md。
 * 教师端接口统一带 Authorization: Bearer <EXAM_ADMIN_TOKEN>；学生端用 x-exam-token 会话头。
 * 本版只做信考单项选择题；判分在服务端完成，学生只拿到不含答案的题面。
 * 时间一律服务端北京时间，字符串格式「YYYY-MM-DD HH:mm:ss」。
 * 一次性配置（README）：创建 D1、wrangler.jsonc 填 binding id、wrangler secret put EXAM_ADMIN_TOKEN、执行迁移。
 */
const MAX_BODY = 1024 * 1024;
const MAX_IMPORT_BODY = 4 * 1024 * 1024;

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

function err(message, status = 400, code = 'bad-data') {
  return json({ error: code, message }, status);
}

async function sha256hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// 定长摘要逐字节比较，避免明文口令的时序差异
async function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const [da, db] = await Promise.all([sha256hex(a), sha256hex(b)]);
  let diff = 0;
  for (let i = 0; i < da.length; i++) diff |= da.charCodeAt(i) ^ db.charCodeAt(i);
  return diff === 0;
}

function bearer(request) {
  const h = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : '';
}

function cleanText(v, max) {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\x00-\x1f\x7f]/g, '').trim();
  return s.length > max ? null : s;
}

function normIdentity(v) {
  const s = cleanText(v, 64);
  return s ? s.toLowerCase() : null;
}

function num(v, min, max) {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 100) / 100;
}

function rndToken() {
  return (crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')).slice(0, 48);
}

/* ---------- 北京时间 ---------- */
function bj(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(d);
  const g = (t) => { const x = p.find((i) => i.type === t); return x ? x.value : '00'; };
  const h = g('hour') === '24' ? '00' : g('hour');
  return `${g('year')}-${g('month')}-${g('day')} ${h}:${g('minute')}:${g('second')}`;
}

function msOf(stamp) {
  if (typeof stamp !== 'string') return NaN;
  return Date.parse(stamp.replace(' ', 'T') + '+08:00');
}

// 接受「YYYY-MM-DD」「YYYY-MM-DDTHH:mm[:ss]」「YYYY-MM-DD HH:mm[:ss]」（按北京时间）或带时区的 ISO
function toStamp(s) {
  if (typeof s !== 'string') return null;
  const t0 = s.trim();
  if (/(Z|[+-]\d{2}:?\d{2})$/.test(t0)) {
    const d = new Date(t0);
    return Number.isNaN(d.getTime()) ? null : bj(d);
  }
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(t0);
  const d0 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t0);
  let y, mo, da, h, mi, se;
  if (m) [, y, mo, da, h, mi, se] = m;
  else if (d0) { [, y, mo, da] = d0; h = '0'; mi = '0'; se = '0'; }
  else return null;
  const chk = new Date(Date.UTC(+y, +mo - 1, +da, +h, +mi, +(se || 0)));
  if (chk.getUTCFullYear() !== +y || chk.getUTCMonth() !== +mo - 1 || chk.getUTCDate() !== +da) return null;
  const stamp = `${y}-${mo}-${da} ${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(se || '0').padStart(2, '0')}`;
  return Number.isNaN(msOf(stamp)) ? null : stamp;
}

/* ---------- D1 小工具 ---------- */
async function all(db, sql, ...p) {
  const r = await db.prepare(sql).bind(...p).all();
  return r.results || [];
}
async function first(db, sql, ...p) {
  const r = await db.prepare(sql).bind(...p).first();
  return r || null;
}
async function run(db, sql, ...p) {
  return db.prepare(sql).bind(...p).run();
}

async function readBody(request, limit = MAX_BODY) {
  const cl = Number(request.headers.get('content-length') || 0);
  if (cl > limit) return { error: err('内容过大', 413, 'too-large') };
  let text;
  try { text = await request.text(); } catch { return { error: err('读取请求体失败') }; }
  if (text.length > limit) return { error: err('内容过大', 413, 'too-large') };
  if (!text) return { data: {} };
  try { return { data: JSON.parse(text) }; } catch { return { error: err('请求体不是合法 JSON') }; }
}

function parseJson(v, fallback) {
  try {
    const x = JSON.parse(v);
    return x === null || x === undefined ? fallback : x;
  } catch {
    return fallback;
  }
}

/* ---------- CSV / 批量导入解析 ---------- */
function splitCsvLine(line, sep) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

// answer 支持 A/B/C…；纯数字按 1 基处理；转成 0 基下标，无效返回 -1
function answerToIdx(v, n) {
  if (v === null || v === undefined) return -1;
  const s = String(v).trim().toUpperCase();
  if (/^[A-Z]$/.test(s)) { const i = s.charCodeAt(0) - 65; return i >= 0 && i < n ? i : -1; }
  if (/^\d+$/.test(s)) { const i = Number(s) - 1; return i >= 0 && i < n ? i : -1; }
  return -1;
}

function validateQuestionInput(raw) {
  const stem = cleanText(String(raw.stem ?? ''), 4000);
  if (!stem) return { error: '题干缺失或过长' };
  if (!Array.isArray(raw.options) || raw.options.length < 2 || raw.options.length > 6) return { error: '选项需 2-6 个：' + stem.slice(0, 20) };
  const options = [];
  for (const o of raw.options) {
    const t = cleanText(String(o ?? ''), 800);
    if (!t) return { error: '存在空白选项：' + stem.slice(0, 20) };
    options.push(t);
  }
  let answer;
  if (raw.answer !== undefined && raw.answer !== null && String(raw.answer).trim() !== '') {
    answer = answerToIdx(raw.answer, options.length);
  } else if (raw.answer_index !== undefined && raw.answer_index !== null && /^\d+$/.test(String(raw.answer_index))) {
    const i = Number(raw.answer_index); // 已是 0 基下标
    answer = i >= 0 && i < options.length ? i : -1;
  } else answer = -1;
  if (answer < 0) return { error: '正确答案无效（应为 A/B/C…）：' + stem.slice(0, 20) };
  return {
    q: {
      stem,
      options,
      answer_index: answer,
      explain: cleanText(String(raw.explain ?? ''), 4000) || '',
      topic: cleanText(String(raw.topic ?? ''), 100) || '未分类',
      score: num(raw.score, 0.5, 100) ?? 2,
      source: cleanText(String(raw.source ?? ''), 100) || ''
    }
  };
}

const CSV_HEADER_ALIASES = {
  stem: ['stem', '题干'],
  a: ['a', '选项a'], b: ['b', '选项b'], c: ['c', '选项c'], d: ['d', '选项d'], e: ['e', '选项e'], f: ['f', '选项f'],
  answer: ['answer', '正确答案', '答案'],
  explain: ['explain', '解析'],
  topic: ['topic', '考点'],
  score: ['score', '分值'],
  source: ['source', '来源']
};

// 返回 {inputs, problems}。json：body.items 数组；csv：body.format='csv' + body.text 全文
function importRowsToInputs(body) {
  const problems = [];
  const inputs = [];
  const defaultSource = cleanText(String(body.source ?? ''), 100) || '批量上传';
  if (body.format === 'csv') {
    const text = String(body.text ?? '').replace(/^﻿/, '');
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return { inputs, problems: ['内容为空'] };
    const sep = (lines[0].match(/\t/g) || []).length > (lines[0].match(/,/g) || []).length ? '\t' : ',';
    const head = splitCsvLine(lines[0], sep).map((s) => s.toLowerCase());
    const hasHeader = head.some((c) => CSV_HEADER_ALIASES.stem.includes(c) || c.includes('题干'));
    let col = null;
    if (hasHeader) {
      col = {};
      for (const [key, aliases] of Object.entries(CSV_HEADER_ALIASES)) {
        const i = head.findIndex((c) => aliases.includes(c));
        if (i >= 0) col[key] = i;
      }
      if (col.stem === undefined || col.answer === undefined) return { inputs, problems: ['CSV 表头至少需要「题干」「正确答案」列'] };
    }
    (hasHeader ? lines.slice(1) : lines).forEach((line, i) => {
      const cells = splitCsvLine(line, sep);
      if (cells.length < 3) { problems.push(`第 ${i + 1} 行列数不足`); return; }
      if (col) {
        const pick = (k) => (col[k] === undefined ? '' : cells[col[k]] ?? '');
        inputs.push({
          stem: pick('stem'),
          options: ['a', 'b', 'c', 'd', 'e', 'f'].map((k) => pick(k)).filter((s) => s !== ''),
          answer: pick('answer'), explain: pick('explain'), topic: pick('topic'),
          score: pick('score') || 2, source: pick('source') || defaultSource
        });
      } else {
        // 无表头按固定模板：题干,选项A,选项B,选项C,选项D,正确答案,解析,考点,分值[,来源]
        inputs.push({
          stem: cells[0],
          options: cells.slice(1, 5).filter((s) => s !== ''),
          answer: cells[5], explain: cells[6] ?? '', topic: cells[7] ?? '',
          score: cells[8] || 2, source: cells[9] || defaultSource
        });
      }
    });
    return { inputs, problems };
  }
  const arr = Array.isArray(body.items) ? body.items : null;
  if (!arr) return { inputs, problems: ['items 需为数组（JSON 批量）或 format=csv + text（CSV 批量）'] };
  arr.forEach((raw, i) => {
    if (!raw || typeof raw !== 'object') { problems.push(`第 ${i + 1} 条不是对象`); return; }
    inputs.push({ ...raw, source: cleanText(String(raw.source ?? ''), 100) || defaultSource });
  });
  return { inputs, problems };
}

/* ---------- 试卷与快照 ---------- */
async function loadPaperItems(db, paperId) {
  const paper = await first(db, 'SELECT * FROM exam_papers WHERE id = ?1', paperId);
  if (!paper) return { error: err('试卷不存在', 404, 'no-paper') };
  const items = parseJson(paper.items_json, []);
  if (!Array.isArray(items) || !items.length) return { error: err('试卷没有题目，不能发布', 400) };
  const qmap = new Map();
  for (const it of items) {
    if (!qmap.has(it.question_id)) {
      const q = await first(db, 'SELECT * FROM exam_questions WHERE id = ?1', it.question_id);
      if (!q) return { error: err('题库中缺少题目 ' + it.question_id + '，不能发布', 400) };
      qmap.set(it.question_id, q);
    }
  }
  const snapshotItems = items.map((it, i) => {
    const q = qmap.get(it.question_id);
    return {
      number: i + 1,
      qid: q.id,
      score: num(it.score, 0.5, 100) ?? q.score,
      stem: q.stem,
      options: parseJson(q.options_json, []),
      answer_index: q.answer_index,
      explain: q.explain || '',
      topic: q.topic || '未分类'
    };
  });
  const fullMark = snapshotItems.reduce((t, x) => t + x.score, 0);
  return {
    paper,
    snapshot: { name: paper.name, minutes: paper.minutes, full_mark: Math.round(fullMark * 100) / 100, items: snapshotItems }
  };
}

function publicQuestions(snapshot) {
  return snapshot.items.map((it) => ({ number: it.number, id: it.qid, score: it.score, stem: it.stem, options: it.options }));
}

/* ---------- 判分 ---------- */
async function gradeAndSave(db, exam, attempt, snapshot, answersMap, now) {
  await run(db, 'DELETE FROM exam_answers WHERE attempt_id = ?1', attempt.id);
  let got = 0;
  const detail = [];
  for (const it of snapshot.items) {
    const pickRaw = answersMap[it.qid];
    const pick = Number.isInteger(pickRaw) && pickRaw >= 0 && pickRaw < it.options.length ? pickRaw : null;
    const correct = pick !== null && pick === it.answer_index;
    const score = correct ? it.score : 0;
    got += score;
    const state = pick === null ? 'blank' : correct ? 'correct' : 'wrong';
    await run(db,
      `INSERT INTO exam_answers (exam_id, attempt_id, student_id, question_id, number, topic, full, score, state, pick, correct_index)
       VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)`,
      exam.id, attempt.id, attempt.student_id, it.qid, it.number, it.topic, it.score, score, state, pick, it.answer_index);
    detail.push({ number: it.number, qid: it.qid, full: it.score, score, state, pick, correct: it.answer_index });
  }
  got = Math.round(got * 100) / 100;
  const startMs = msOf(attempt.started_at || now);
  const elapsed = Number.isFinite(startMs) ? Math.max(0, Math.round((msOf(now) - startMs) / 1000)) : 0;
  await run(db,
    `UPDATE exam_attempts SET status='submitted', submitted_at=?1, elapsed=?2, answers_json=?3, grade_json=?4, got=?5, full_mark=?6, updated_at=?1 WHERE id=?7`,
    now, elapsed, JSON.stringify(answersMap), JSON.stringify(detail), got, snapshot.full_mark, attempt.id);
  return { got, fullMark: snapshot.full_mark, elapsed, submittedAt: now };
}

/* ---------- 统计 ---------- */
function scopeWhere(scope, alias) {
  const parts = [];
  const args = [];
  if (Array.isArray(scope.grades) && scope.grades.length) {
    parts.push(`${alias}.grade IN (${scope.grades.map((_, i) => '?' + (args.length + i + 1)).join(',')})`);
    args.push(...scope.grades);
  }
  if (Array.isArray(scope.classes) && scope.classes.length) {
    parts.push(`${alias}.class_name IN (${scope.classes.map((_, i) => '?' + (args.length + i + 1)).join(',')})`);
    args.push(...scope.classes);
  }
  return { sql: parts.length ? ' AND ' + parts.join(' AND ') : '', args };
}

async function statGroups(db, exam, attempts, key) {
  const pass = exam.pass_score;
  const groups = new Map();
  for (const a of attempts) {
    if (a.status !== 'submitted') continue;
    const k = a[key] || '未分组';
    if (!groups.has(k)) groups.set(k, { count: 0, sum: 0, pass: 0, max: -Infinity, min: Infinity });
    const g = groups.get(k);
    g.count++; g.sum += a.got; g.pass += a.got >= pass ? 1 : 0;
    g.max = Math.max(g.max, a.got); g.min = Math.min(g.min, a.got);
  }
  const rows = await all(db, 'SELECT student_id, topic, SUM(score) s, SUM(full) f FROM exam_answers WHERE exam_id = ?1 GROUP BY student_id, topic', exam.id);
  const groupOf = new Map();
  for (const a of attempts) groupOf.set(a.student_id, a[key] || '未分组');
  const topicAgg = new Map();
  for (const name of groups.keys()) topicAgg.set(name, new Map());
  for (const r of rows) {
    const gname = groupOf.get(r.student_id);
    if (!gname || !topicAgg.has(gname)) continue;
    const t = topicAgg.get(gname);
    const cur = t.get(r.topic) || { s: 0, f: 0 };
    cur.s += r.s; cur.f += r.f;
    t.set(r.topic, cur);
  }
  const out = [];
  for (const [name, g] of groups) {
    const weak = [];
    const t = topicAgg.get(name);
    if (t) {
      for (const [topic, v] of t) if (v.f > 0) weak.push({ topic, rate: Math.round((v.s / v.f) * 1000) / 10 });
      weak.sort((a, b) => a.rate - b.rate);
    }
    out.push({
      name, count: g.count,
      avg: g.count ? Math.round((g.sum / g.count) * 100) / 100 : 0,
      max: g.max === -Infinity ? 0 : g.max,
      min: g.min === Infinity ? 0 : g.min,
      passRate: g.count ? Math.round((g.pass / g.count) * 1000) / 10 : 0,
      weakTopics: weak.slice(0, 3)
    });
  }
  out.sort((a, b) => b.avg - a.avg);
  return out;
}

async function statsOverview(db, exam) {
  const scope = parseJson(exam.scope_json, {});
  const sw = scopeWhere(scope, 's');
  const expected = Number(((await first(db, 'SELECT COUNT(*) n FROM exam_students s WHERE s.active = 1' + sw.sql, ...sw.args)) || {}).n || 0);
  const attempts = await all(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1', exam.id);
  const submitted = attempts.filter((a) => a.status === 'submitted');
  const doing = attempts.filter((a) => a.status === 'doing').length;
  const pass = exam.pass_score;
  const sum = submitted.reduce((t, a) => t + a.got, 0);
  const passN = submitted.filter((a) => a.got >= pass).length;
  const full = exam.full_mark || 1;
  const bandDefs = [[0, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 0.9], [0.9, 1.01]];
  const bands = [0, 0, 0, 0, 0];
  for (const a of submitted) {
    const r = a.got / full;
    let idx = bandDefs.findIndex(([lo, hi]) => r >= lo && r < hi);
    if (idx < 0) idx = r >= 1 ? 4 : 0;
    bands[idx]++;
  }
  return {
    exam: { id: exam.id, name: exam.name, status: exam.status, passScore: exam.pass_score, fullMark: exam.full_mark, startAt: exam.start_at, endAt: exam.end_at, releaseExplain: !!exam.release_explain },
    expected,
    submitted: submitted.length,
    doing,
    absent: exam.status === 'draft' || exam.status === 'ongoing' ? Math.max(0, expected - submitted.length - doing) : Math.max(0, expected - submitted.length),
    avg: submitted.length ? Math.round((sum / submitted.length) * 100) / 100 : 0,
    max: submitted.length ? Math.max(...submitted.map((a) => a.got)) : 0,
    min: submitted.length ? Math.min(...submitted.map((a) => a.got)) : 0,
    passCount: passN,
    passRate: submitted.length ? Math.round((passN / submitted.length) * 1000) / 10 : 0,
    attendRate: expected ? Math.round((submitted.length / expected) * 1000) / 10 : 0,
    bands: bandDefs.map(([lo, hi], i) => ({ label: `${Math.round(lo * 100)}%–${Math.round(Math.min(hi, 1) * 100)}%`, n: bands[i] }))
  };
}

async function statsQuestions(db, exam) {
  const snapshot = parseJson(exam.paper_snapshot_json, { items: [] });
  const rows = await all(db,
    `SELECT question_id, number, topic, SUM(score) s, SUM(full) f,
       SUM(CASE WHEN state='correct' THEN 1 ELSE 0 END) c,
       SUM(CASE WHEN state='wrong' THEN 1 ELSE 0 END) w,
       SUM(CASE WHEN state='blank' THEN 1 ELSE 0 END) b,
       COUNT(*) n
     FROM exam_answers WHERE exam_id = ?1 GROUP BY question_id, number, topic`, exam.id);
  const dist = await all(db, 'SELECT question_id, pick, COUNT(*) n FROM exam_answers WHERE exam_id = ?1 GROUP BY question_id, pick', exam.id);
  const dmap = new Map();
  for (const d of dist) {
    if (!dmap.has(d.question_id)) dmap.set(d.question_id, {});
    dmap.get(d.question_id)[d.pick === null ? 'blank' : d.pick] = d.n;
  }
  const nmax = Math.max(4, ...snapshot.items.map((x) => x.options.length));
  return {
    letters: Array.from({ length: nmax }, (_, i) => String.fromCharCode(65 + i)),
    items: rows.map((r) => {
      const it = snapshot.items.find((x) => x.qid === r.question_id) || {};
      const dd = dmap.get(r.question_id) || {};
      return {
        number: r.number, question_id: r.question_id, topic: r.topic, full: r.f,
        scoreRate: r.f ? Math.round((r.s / r.f) * 1000) / 10 : 0,
        answered: r.n, correct: r.c, wrong: r.w, blank: r.b,
        stemPreview: String(it.stem || '').slice(0, 30),
        options: Array.from({ length: nmax }, (_, i) => ({
          letter: String.fromCharCode(65 + i),
          n: dd[i] || 0,
          pct: r.n ? Math.round(((dd[i] || 0) / r.n) * 1000) / 10 : 0,
          correct: it.answer_index === i
        })),
        blankPct: r.n ? Math.round(((dd.blank || 0) / r.n) * 1000) / 10 : 0
      };
    }).sort((a, b) => a.number - b.number)
  };
}

async function statsTopics(db, exam) {
  const rows = await all(db, 'SELECT topic, SUM(score) s, SUM(full) f, COUNT(DISTINCT question_id) qs FROM exam_answers WHERE exam_id = ?1 GROUP BY topic', exam.id);
  return {
    items: rows.map((r) => ({
      topic: r.topic || '未分类', questions: Number(r.qs),
      sum: Math.round(r.s * 100) / 100, full: Math.round(r.f * 100) / 100,
      scoreRate: r.f ? Math.round((r.s / r.f) * 1000) / 10 : 0
    })).sort((a, b) => a.scoreRate - b.scoreRate)
  };
}

/* ---------- 成绩载荷（released 控制答案披露） ---------- */
async function resultPayload(db, exam, attempt, snapshot) {
  const rows = await all(db, 'SELECT * FROM exam_answers WHERE attempt_id = ?1 ORDER BY number', attempt.id);
  const released = !!exam.release_explain || exam.status === 'released';
  return {
    attemptId: attempt.id,
    status: attempt.status,
    name: attempt.name, class_name: attempt.class_name, grade: attempt.grade,
    got: attempt.got, fullMark: attempt.full_mark || (snapshot ? snapshot.full_mark : 0),
    passScore: exam.pass_score, passed: attempt.status === 'submitted' ? attempt.got >= exam.pass_score : null,
    elapsed: attempt.elapsed, startedAt: attempt.started_at, submittedAt: attempt.submitted_at,
    serverNow: bj(),
    released,
    examStatus: exam.status,
    items: rows.map((r) => {
      const it = (snapshot && snapshot.items.find((x) => x.qid === r.question_id)) || {};
      return {
        number: r.number, question_id: r.question_id, topic: r.topic, full: r.full, score: r.score, state: r.state, pick: r.pick,
        stem: it.stem, options: it.options,
        ...(released ? { correct_index: r.correct_index, explain: it.explain || '' } : {})
      };
    })
  };
}

function stampOfDeadline(startedStamp, durationMin, endStamp) {
  return bj(new Date(Math.min(msOf(startedStamp) + durationMin * 60000, msOf(endStamp))));
}

function sanitizePicks(base, snapshot, incoming) {
  const out = { ...base };
  if (!snapshot || !incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return out;
  const valid = new Map(snapshot.items.map((it) => [it.qid, it.options.length]));
  for (const [qid, pick] of Object.entries(incoming)) {
    const n = valid.get(qid);
    if (n === undefined) continue;
    const p = Number(pick);
    if (!Number.isInteger(p) || p < 0 || p >= n) continue;
    out[qid] = p;
  }
  return out;
}

/* ---------- 教师端 ---------- */
async function handleAdmin(db, request, seg, url) {
  const now = bj();
  const method = request.method;

  /* 名单 */
  if (seg[0] === 'students') {
    if (seg.length === 1 && method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim();
      const grade = url.searchParams.get('grade') || '';
      const cls = url.searchParams.get('class') || '';
      let sql = 'SELECT * FROM exam_students WHERE 1=1';
      const args = [];
      if (grade) { sql += ' AND grade = ?' + (args.length + 1); args.push(grade); }
      if (cls) { sql += ' AND class_name = ?' + (args.length + 1); args.push(cls); }
      if (q) { sql += ' AND (identity LIKE ?' + (args.length + 1) + ' OR name LIKE ?' + (args.length + 2) + ')'; args.push('%' + q.toLowerCase() + '%', '%' + q + '%'); }
      sql += ' ORDER BY grade DESC, class_name, identity LIMIT 2000';
      const items = await all(db, sql, ...args);
      return json({
        items,
        facets: {
          grades: (await all(db, 'SELECT grade, COUNT(*) n FROM exam_students GROUP BY grade ORDER BY grade')).filter((x) => x.grade),
          classes: (await all(db, 'SELECT class_name, COUNT(*) n FROM exam_students GROUP BY class_name ORDER BY class_name')).filter((x) => x.class_name)
        },
        total: items.length
      });
    }
    if (seg.length === 1 && method === 'POST') {
      const { data, error } = await readBody(request, MAX_IMPORT_BODY);
      if (error) return error;
      const rawItems = Array.isArray(data.items) ? data.items : [data];
      let added = 0;
      const skipped = [];
      for (const it of rawItems.slice(0, 2000)) {
        const identity = normIdentity(it.identity ?? it['学考身份标识']);
        const name = cleanText(String(it.name ?? it['姓名'] ?? ''), 30);
        const class_name = cleanText(String(it.class_name ?? it['班级'] ?? ''), 40) || '';
        const grade = cleanText(String(it.grade ?? it['年段'] ?? ''), 20) || '';
        if (!identity) { skipped.push('存在缺少学考身份标识的行'); continue; }
        if (!name) { skipped.push(identity + '：缺少姓名'); continue; }
        const exist = await first(db, 'SELECT id FROM exam_students WHERE identity = ?1', identity);
        if (exist) {
          await run(db, 'UPDATE exam_students SET name=?1, class_name=?2, grade=?3, active=1 WHERE id=?4', name, class_name, grade, exist.id);
          skipped.push(identity + '：已存在，已更新');
          continue;
        }
        await run(db, 'INSERT INTO exam_students (id, identity, name, class_name, grade, active, created_at) VALUES (?1,?2,?3,?4,?5,1,?6)',
          crypto.randomUUID(), identity, name, class_name, grade, now);
        added++;
      }
      return json({ added, skipped: skipped.slice(0, 100) });
    }
    const sid = seg[1];
    if (sid && method === 'PUT') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const st = await first(db, 'SELECT * FROM exam_students WHERE id = ?1', sid);
      if (!st) return err('学生不存在', 404, 'no-student');
      const name = cleanText(data.name ?? st.name, 30);
      const identity = data.identity ? normIdentity(data.identity) : st.identity;
      if (!name) return err('姓名无效');
      if (!identity) return err('学考身份标识无效');
      const dup = await first(db, 'SELECT id FROM exam_students WHERE identity = ?1 AND id != ?2', identity, sid);
      if (dup) return err('该学考身份标识已存在');
      await run(db, 'UPDATE exam_students SET identity=?1, name=?2, class_name=?3, grade=?4, active=?5 WHERE id=?6',
        identity, name,
        cleanText(String(data.class_name ?? st.class_name), 40) || '',
        cleanText(String(data.grade ?? st.grade), 20) || '',
        data.active === undefined ? st.active : (data.active ? 1 : 0), sid);
      return json({ ok: true });
    }
    if (sid && method === 'DELETE') {
      await run(db, 'DELETE FROM exam_students WHERE id = ?1', sid);
      return json({ ok: true });
    }
    return err('不支持的名单操作', 405, 'method-not-allowed');
  }

  /* 题库 */
  if (seg[0] === 'questions') {
    if (seg.length === 1 && method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim();
      const topic = url.searchParams.get('topic') || '';
      const source = url.searchParams.get('source') || '';
      const limit = Math.min(2000, Math.max(1, Number(url.searchParams.get('limit')) || 100));
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
      let where = ' WHERE 1=1';
      const args = [];
      if (topic) { where += ' AND topic = ?' + (args.length + 1); args.push(topic); }
      if (source) { where += ' AND source = ?' + (args.length + 1); args.push(source); }
      if (q) { where += ' AND (stem LIKE ?' + (args.length + 1) + ' OR topic LIKE ?' + (args.length + 2) + ')'; args.push('%' + q + '%', '%' + q + '%'); }
      const total = (await first(db, 'SELECT COUNT(*) n FROM exam_questions' + where, ...args)) || { n: 0 };
      const items = await all(db, 'SELECT * FROM exam_questions' + where + ' ORDER BY source, id LIMIT ?' + (args.length + 1) + ' OFFSET ?' + (args.length + 2), ...args, limit, offset);
      return json({
        items: items.map((it) => ({ ...it, options: parseJson(it.options_json, []) })),
        total: Number(total.n),
        facets: {
          topics: await all(db, 'SELECT topic, COUNT(*) n FROM exam_questions GROUP BY topic ORDER BY n DESC LIMIT 300'),
          sources: await all(db, 'SELECT source, COUNT(*) n FROM exam_questions GROUP BY source ORDER BY source')
        }
      });
    }
    if (seg.length === 1 && method === 'POST') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const v = validateQuestionInput(data);
      if (v.error) return err(v.error);
      const q = v.q;
      const id = crypto.randomUUID();
      await run(db, `INSERT INTO exam_questions (id, type, stem, options_json, answer_index, explain, topic, score, source, created_at, updated_at)
        VALUES (?1,'single',?2,?3,?4,?5,?6,?7,?8,?9,?9)`,
        id, q.stem, JSON.stringify(q.options), q.answer_index, q.explain, q.topic, q.score, q.source || '教师创建', now);
      return json({ id, ok: true }, 201);
    }
    if (seg[1] === 'import' && method === 'POST') {
      const { data, error } = await readBody(request, MAX_IMPORT_BODY);
      if (error) return error;
      const { inputs, problems } = importRowsToInputs(data);
      let added = 0;
      let updated = 0;
      const failed = [...problems];
      for (const raw of inputs.slice(0, 2000)) {
        const v = validateQuestionInput(raw);
        if (v.error) { failed.push(v.error); continue; }
        const q = v.q;
        const dup = await first(db, 'SELECT id, source FROM exam_questions WHERE stem = ?1', q.stem);
        if (dup) {
          await run(db, 'UPDATE exam_questions SET options_json=?1, answer_index=?2, explain=?3, topic=?4, score=?5, source=?6, updated_at=?7 WHERE id=?8',
            JSON.stringify(q.options), q.answer_index, q.explain, q.topic, q.score, q.source || dup.source || '', now, dup.id);
          updated++;
          continue;
        }
        await run(db, `INSERT INTO exam_questions (id, type, stem, options_json, answer_index, explain, topic, score, source, created_at, updated_at)
          VALUES (?1,'single',?2,?3,?4,?5,?6,?7,?8,?9,?9)`,
          crypto.randomUUID(), q.stem, JSON.stringify(q.options), q.answer_index, q.explain, q.topic, q.score, q.source || '批量上传', now);
        added++;
      }
      return json({ added, updated, failed: failed.slice(0, 50), failedCount: failed.length });
    }
    const qid = seg[1];
    if (qid && qid !== 'import' && method === 'PUT') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const old = await first(db, 'SELECT * FROM exam_questions WHERE id = ?1', qid);
      if (!old) return err('题目不存在', 404, 'no-question');
      const v = validateQuestionInput({
        stem: data.stem ?? old.stem,
        options: data.options ?? parseJson(old.options_json, []),
        answer: data.answer,
        answer_index: data.answer_index ?? old.answer_index,
        explain: data.explain ?? old.explain,
        topic: data.topic ?? old.topic,
        score: data.score ?? old.score,
        source: data.source ?? old.source
      });
      if (v.error) return err(v.error);
      const q = v.q;
      await run(db, 'UPDATE exam_questions SET stem=?1, options_json=?2, answer_index=?3, explain=?4, topic=?5, score=?6, source=?7, updated_at=?8 WHERE id=?9',
        q.stem, JSON.stringify(q.options), q.answer_index, q.explain, q.topic, q.score, q.source || old.source, now, qid);
      return json({ ok: true });
    }
    if (qid && qid !== 'import' && method === 'DELETE') {
      await run(db, 'DELETE FROM exam_questions WHERE id = ?1', qid);
      return json({ ok: true });
    }
    return err('不支持的题库操作', 405, 'method-not-allowed');
  }

  /* 组卷 */
  if (seg[0] === 'papers') {
    if (seg.length === 1 && method === 'GET') {
      const items = await all(db, 'SELECT id, name, subtitle, minutes, full_mark, items_json, created_at FROM exam_papers ORDER BY created_at DESC LIMIT 200');
      return json({ items: items.map((p) => ({ ...p, items: parseJson(p.items_json, []) })) });
    }
    if (seg.length === 1 && method === 'POST') {
      const { data, error } = await readBody(request, MAX_IMPORT_BODY);
      if (error) return error;
      const name = cleanText(data.name, 80);
      if (!name) return err('卷名缺失');
      const rawItems = Array.isArray(data.items) ? data.items : [];
      if (!rawItems.length || rawItems.length > 200) return err('题目数量需在 1-200 之间');
      if (new Set(rawItems.map((x) => x.question_id)).size !== rawItems.length) return err('同一题目不能重复入卷');
      const ordered = [];
      let full = 0;
      for (const it of rawItems) {
        const q = await first(db, 'SELECT id, score FROM exam_questions WHERE id = ?1', it.question_id);
        if (!q) return err('题库缺少题目 ' + it.question_id);
        const sc = num(it.score, 0.5, 100) ?? q.score;
        full += sc;
        ordered.push({ question_id: q.id, score: sc });
      }
      const id = crypto.randomUUID();
      await run(db, 'INSERT INTO exam_papers (id, name, subtitle, minutes, full_mark, items_json, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?7)',
        id, name, cleanText(String(data.subtitle ?? ''), 120) || '', Math.round(num(data.minutes, 5, 300) ?? 40),
        Math.round(full * 100) / 100, JSON.stringify(ordered), now);
      return json({ id, ok: true }, 201);
    }
    const pid = seg[1];
    if (pid && method === 'GET') {
      const p = await first(db, 'SELECT * FROM exam_papers WHERE id = ?1', pid);
      if (!p) return err('试卷不存在', 404, 'no-paper');
      const items = parseJson(p.items_json, []);
      const questions = [];
      for (const it of items) {
        const q = await first(db, 'SELECT * FROM exam_questions WHERE id = ?1', it.question_id);
        if (q) questions.push({ ...q, options: parseJson(q.options_json, []) });
      }
      return json({ paper: { ...p, items }, questions });
    }
    if (pid && method === 'PUT') {
      const { data, error } = await readBody(request, MAX_IMPORT_BODY);
      if (error) return error;
      const p = await first(db, 'SELECT * FROM exam_papers WHERE id = ?1', pid);
      if (!p) return err('试卷不存在', 404, 'no-paper');
      let items = parseJson(p.items_json, []);
      let fullMark = p.full_mark;
      if (Array.isArray(data.items)) {
        const used = await first(db, "SELECT id FROM exams WHERE paper_id = ?1 AND status IN ('ongoing','ended','released')", pid);
        if (used) return err('该卷已被进行/结束/公布的考试引用，不能改题；请另建新卷');
        if (!data.items.length || data.items.length > 200) return err('题目数量需在 1-200 之间');
        if (new Set(data.items.map((x) => x.question_id)).size !== data.items.length) return err('同一题目不能重复入卷');
        fullMark = 0;
        items = [];
        for (const it of data.items) {
          const q = await first(db, 'SELECT id, score FROM exam_questions WHERE id = ?1', it.question_id);
          if (!q) return err('题库缺少题目 ' + it.question_id);
          const sc = num(it.score, 0.5, 100) ?? q.score;
          fullMark += sc;
          items.push({ question_id: q.id, score: sc });
        }
        fullMark = Math.round(fullMark * 100) / 100;
      }
      const name = cleanText(data.name ?? p.name, 80);
      if (!name) return err('卷名缺失');
      await run(db, 'UPDATE exam_papers SET name=?1, subtitle=?2, minutes=?3, full_mark=?4, items_json=?5, updated_at=?6 WHERE id=?7',
        name, cleanText(String(data.subtitle ?? p.subtitle), 120) || '',
        Math.round(num(data.minutes ?? p.minutes, 5, 300) ?? 40), fullMark, JSON.stringify(items), now, pid);
      return json({ ok: true });
    }
    if (pid && method === 'DELETE') {
      const used = await first(db, 'SELECT id FROM exams WHERE paper_id = ?1', pid);
      if (used) return err('该卷已被考试引用，不能删除');
      await run(db, 'DELETE FROM exam_papers WHERE id = ?1', pid);
      return json({ ok: true });
    }
    return err('不支持的组卷操作', 405, 'method-not-allowed');
  }

  /* 考试 */
  if (seg[0] === 'exams') {
    if (seg.length === 1 && method === 'GET') {
      const items = await all(db, "SELECT id, name, paper_id, start_at, end_at, duration_min, pass_score, status, release_explain, full_mark, scope_json, CASE WHEN password_hash != '' THEN 1 ELSE 0 END has_password FROM exams ORDER BY created_at DESC LIMIT 200");
      const counts = await all(db, "SELECT exam_id, SUM(CASE WHEN status='submitted' THEN 1 ELSE 0 END) submitted, SUM(CASE WHEN status='doing' THEN 1 ELSE 0 END) doing FROM exam_attempts GROUP BY exam_id");
      const cmap = new Map(counts.map((c) => [c.exam_id, c]));
      return json({ items: items.map((e) => ({ ...e, scope: parseJson(e.scope_json, {}), submitted: Number((cmap.get(e.id) || {}).submitted || 0), doing: Number((cmap.get(e.id) || {}).doing || 0) })) });
    }
    if (seg.length === 1 && method === 'POST') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const name = cleanText(data.name, 80);
      const startAt = toStamp(data.start_at);
      const endAt = toStamp(data.end_at);
      if (!name) return err('考试名称缺失');
      if (!startAt || !endAt) return err('起止时间无效');
      if (msOf(endAt) <= msOf(startAt)) return err('结束时间必须晚于开始时间');
      const pass = num(data.pass_score, 0, 1000);
      if (pass === null) return err('及格线必填且需为数字');
      const scope = { grades: (data.scope && data.scope.grades) || [], classes: (data.scope && data.scope.classes) || [] };
      const id = crypto.randomUUID();
      await run(db, `INSERT INTO exams (id, name, paper_id, paper_snapshot_json, start_at, end_at, duration_min, pass_score, password_hash, status, release_explain, scope_json, full_mark, created_at, updated_at)
        VALUES (?1,?2,?3,'',?4,?5,?6,?7,'','draft',0,?8,0,?9,?9)`,
        id, name, cleanText(String(data.paper_id ?? ''), 64) || '', startAt, endAt,
        Math.round(num(data.duration_min, 1, 300) ?? 40), pass, JSON.stringify(scope), now);
      if (data.password) {
        await run(db, 'UPDATE exams SET password_hash=?1 WHERE id=?2', await sha256hex(String(data.password)), id);
      }
      return json({ id, ok: true }, 201);
    }
    const eid = seg[1];
    const exam = eid ? await first(db, 'SELECT * FROM exams WHERE id = ?1', eid) : null;
    if (!exam) return err('考试不存在', 404, 'no-exam');
    const act = seg[2];
    const snapshot = parseJson(exam.paper_snapshot_json, null);

    if (!act && method === 'GET') {
      const papers = await all(db, 'SELECT id, name, full_mark FROM exam_papers ORDER BY created_at DESC');
      const attempts = await all(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1 ORDER BY updated_at DESC LIMIT 2000', eid);
      return json({
        exam: { ...exam, password_hash: undefined, has_password: !!exam.password_hash, scope: parseJson(exam.scope_json, {}), snapshot },
        papers,
        attempts: attempts.map((a) => ({ id: a.id, name: a.name, identity: a.identity, class_name: a.class_name, grade: a.grade, status: a.status, got: a.got, full_mark: a.full_mark, elapsed: a.elapsed, started_at: a.started_at, submitted_at: a.submitted_at, deadline_at: a.deadline_at }))
      });
    }
    if (!act && method === 'PUT') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const name = cleanText(data.name ?? exam.name, 80);
      if (!name) return err('考试名称缺失');
      const startAt = data.start_at ? toStamp(data.start_at) : exam.start_at;
      const endAt = data.end_at ? toStamp(data.end_at) : exam.end_at;
      if (!startAt || !endAt) return err('起止时间无效');
      if (msOf(endAt) <= msOf(startAt)) return err('结束时间必须晚于开始时间');
      const pass = data.pass_score === undefined ? exam.pass_score : num(data.pass_score, 0, 1000);
      if (pass === null) return err('及格线需为数字');
      const dur = Math.round(num(data.duration_min ?? exam.duration_min, 1, 300) ?? exam.duration_min);
      const scope = data.scope ? { grades: data.scope.grades || [], classes: data.scope.classes || [] } : parseJson(exam.scope_json, {});
      await run(db, 'UPDATE exams SET name=?1, start_at=?2, end_at=?3, duration_min=?4, pass_score=?5, scope_json=?6, updated_at=?7 WHERE id=?8',
        name, startAt, endAt, dur, pass, JSON.stringify(scope), now, eid);
      if (data.password !== undefined) {
        await run(db, 'UPDATE exams SET password_hash=?1 WHERE id=?2', data.password ? await sha256hex(String(data.password)) : '', eid);
      }
      if (data.paper_id && data.paper_id !== exam.paper_id) {
        if (exam.status !== 'draft') return err('已发布的考试不能换卷');
        await run(db, 'UPDATE exams SET paper_id=?1 WHERE id=?2', cleanText(data.paper_id, 64) || '', eid);
      }
      return json({ ok: true });
    }
    if (!act && method === 'DELETE') {
      if (exam.status === 'ongoing') return err('进行中的考试请先结束再删除');
      await run(db, 'DELETE FROM exam_answers WHERE exam_id = ?1', eid);
      await run(db, 'DELETE FROM exam_attempts WHERE exam_id = ?1', eid);
      await run(db, 'DELETE FROM exams WHERE id = ?1', eid);
      return json({ ok: true });
    }
    if (act === 'publish' && method === 'POST') {
      if (exam.status !== 'draft') return err('只有草稿可以发布');
      const loaded = await loadPaperItems(db, exam.paper_id);
      if (loaded.error) return loaded.error;
      await run(db, "UPDATE exams SET paper_snapshot_json=?1, full_mark=?2, status='ongoing', updated_at=?3 WHERE id=?4",
        JSON.stringify(loaded.snapshot), loaded.snapshot.full_mark, now, eid);
      return json({ ok: true, fullMark: loaded.snapshot.full_mark, questions: loaded.snapshot.items.length });
    }
    if (act === 'end' && method === 'POST') {
      if (exam.status !== 'ongoing') return err('只有进行中的考试可以结束');
      if (snapshot) {
        const doing = await all(db, "SELECT * FROM exam_attempts WHERE exam_id = ?1 AND status='doing'", eid);
        for (const a of doing) await gradeAndSave(db, exam, a, snapshot, parseJson(a.answers_json, {}), now);
      }
      await run(db, "UPDATE exams SET status='ended', updated_at=?1 WHERE id=?2", now, eid);
      return json({ ok: true });
    }
    if (act === 'release' && method === 'POST') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const on = data.release_explain !== false;
      await run(db, "UPDATE exams SET release_explain=?1, status=CASE WHEN status='ended' THEN 'released' ELSE status END, updated_at=?2 WHERE id=?3", on ? 1 : 0, now, eid);
      return json({ ok: true, release_explain: on });
    }
    if (act === 'reset' && method === 'POST') {
      const { data, error } = await readBody(request);
      if (error) return error;
      const attempt = data.attempt_id
        ? await first(db, 'SELECT * FROM exam_attempts WHERE id = ?1 AND exam_id = ?2', data.attempt_id, eid)
        : data.identity
          ? await first(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1 AND identity = ?2', eid, normIdentity(data.identity) || '')
          : null;
      if (!attempt) return err('没有找到该作答记录', 404, 'no-attempt');
      await run(db, 'DELETE FROM exam_answers WHERE attempt_id = ?1', attempt.id);
      await run(db, 'DELETE FROM exam_attempts WHERE id = ?1', attempt.id);
      return json({ ok: true });
    }

    /* 统计 */
    if (act === 'overview' && method === 'GET') return json(await statsOverview(db, exam));
    if ((act === 'classes' || act === 'grades') && method === 'GET') {
      const attempts = await all(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1', exam.id);
      return json({ groups: await statGroups(db, exam, attempts, act === 'classes' ? 'class_name' : 'grade') });
    }
    if (act === 'students' && seg.length === 3 && method === 'GET') {
      const scope = parseJson(exam.scope_json, {});
      const sw = scopeWhere(scope, 's');
      const students = await all(db,
        'SELECT s.*, a.id attempt_id, a.status, a.got, a.full_mark, a.elapsed, a.submitted_at FROM exam_students s LEFT JOIN exam_attempts a ON a.student_id = s.id AND a.exam_id = ?1 WHERE s.active = 1' + sw.sql + ' ORDER BY s.grade DESC, s.class_name, s.identity',
        exam.id, ...sw.args);
      return json({
        passScore: exam.pass_score,
        items: students.map((s) => ({
          attemptId: s.attempt_id, name: s.name, identity: s.identity, class_name: s.class_name, grade: s.grade,
          status: s.status || 'absent',
          got: s.status === 'submitted' ? s.got : null,
          full_mark: s.full_mark || exam.full_mark,
          elapsed: s.elapsed || 0,
          submitted_at: s.submitted_at || '',
          passed: s.status === 'submitted' ? s.got >= exam.pass_score : null
        }))
      });
    }
    if (act === 'students' && seg[3] && method === 'GET') {
      const a = await first(db, 'SELECT * FROM exam_attempts WHERE id = ?1 AND exam_id = ?2', seg[3], exam.id);
      if (!a) return err('作答不存在', 404, 'no-attempt');
      const rows = await all(db, 'SELECT * FROM exam_answers WHERE attempt_id = ?1 ORDER BY number', a.id);
      // 教师端逐题始终可见答案与解析
      return json({
        attempt: { id: a.id, name: a.name, identity: a.identity, class_name: a.class_name, grade: a.grade, status: a.status, got: a.got, full_mark: a.full_mark, elapsed: a.elapsed, started_at: a.started_at, submitted_at: a.submitted_at },
        passScore: exam.pass_score,
        passed: a.status === 'submitted' ? a.got >= exam.pass_score : null,
        items: rows.map((r) => {
          const it = (snapshot && snapshot.items.find((x) => x.qid === r.question_id)) || {};
          return { number: r.number, question_id: r.question_id, topic: r.topic, full: r.full, score: r.score, state: r.state, pick: r.pick, correct_index: r.correct_index, stem: it.stem, options: it.options, explain: it.explain };
        })
      });
    }
    if (act === 'questions' && method === 'GET') return json(await statsQuestions(db, exam));
    if (act === 'topics' && method === 'GET') return json(await statsTopics(db, exam));
    if (act === 'export' && method === 'GET') {
      const type = url.searchParams.get('type') || 'students';
      const name = exam.name || 'exam';
      if (type === 'students') {
        const scope = parseJson(exam.scope_json, {});
        const sw = scopeWhere(scope, 's');
        const students = await all(db,
          'SELECT s.*, a.id attempt_id, a.status, a.got, a.full_mark, a.elapsed FROM exam_students s LEFT JOIN exam_attempts a ON a.student_id = s.id AND a.exam_id = ?1 WHERE s.active = 1' + sw.sql + ' ORDER BY s.grade DESC, s.class_name, s.identity',
          exam.id, ...sw.args);
        const rows = [['年段', '班级', '姓名', '学考身份标识', '状态', '得分', '满分', '及格线', '是否及格', '用时(秒)']];
        for (const s of students) {
          rows.push([s.grade, s.class_name, s.name, s.identity,
            s.status === 'submitted' ? '已交卷' : s.status === 'doing' ? '进行中' : '缺考',
            s.status === 'submitted' ? s.got : '', s.full_mark || exam.full_mark, exam.pass_score,
            s.status === 'submitted' ? (s.got >= exam.pass_score ? '及格' : '不及格') : '', s.elapsed || '']);
        }
        return csvResponse(csv(rows), `${name}-成绩单.csv`);
      }
      if (type === 'classes' || type === 'grades') {
        const attempts = await all(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1', exam.id);
        const groups = await statGroups(db, exam, attempts, type === 'classes' ? 'class_name' : 'grade');
        const rows = [['分组', '实考人数', '平均分', '最高分', '最低分', '及格率(%)', '薄弱考点']];
        for (const g of groups) rows.push([g.name, g.count, g.avg, g.max, g.min, g.passRate, g.weakTopics.map((t) => `${t.topic}(${t.rate}%)`).join('、')]);
        return csvResponse(csv(rows), `${name}-按${type === 'classes' ? '班级' : '年段'}统计.csv`);
      }
      if (type === 'questions') {
        const st = await statsQuestions(db, exam);
        const rows = [['题号', '考点', '满分', '得分率(%)', '答对', '答错', '未答', ...st.letters.map((L) => L + '人数'), ...st.letters.map((L) => L + '占比(%)')]];
        for (const q of st.items) rows.push([q.number, q.topic, q.full, q.scoreRate, q.correct, q.wrong, q.blank, ...q.options.map((o) => o.n), ...q.options.map((o) => o.pct)]);
        return csvResponse(csv(rows), `${name}-题目统计.csv`);
      }
      if (type === 'topics') {
        const st = await statsTopics(db, exam);
        const rows = [['考点', '题目数', '得分合计', '满分合计', '得分率(%)']];
        for (const t of st.items) rows.push([t.topic, t.questions, t.sum, t.full, t.scoreRate]);
        return csvResponse(csv(rows), `${name}-考点统计.csv`);
      }
      if (type === 'attempt') {
        const aid = url.searchParams.get('attempt_id');
        const a = aid ? await first(db, 'SELECT * FROM exam_attempts WHERE id = ?1 AND exam_id = ?2', aid, exam.id) : null;
        if (!a) return err('作答不存在', 404, 'no-attempt');
        const rows = await all(db, 'SELECT * FROM exam_answers WHERE attempt_id = ?1 ORDER BY number', a.id);
        const L = (i) => (i === null || i === undefined || i < 0 ? '' : String.fromCharCode(65 + i));
        const out = [['学生', a.name], ['身份标识', a.identity], ['班级', a.class_name], ['年段', a.grade],
          ['得分', a.got], ['满分', a.full_mark], ['及格线', exam.pass_score], ['是否及格', a.got >= exam.pass_score ? '及格' : '不及格'], []];
        out.push(['题号', '考点', '作答', '正确答案', '得分', '满分', '状态']);
        for (const r of rows) out.push([r.number, r.topic, L(r.pick), L(r.correct_index), r.score, r.full, r.state]);
        return csvResponse(csv(out), `${name}-${a.name}-逐题.csv`);
      }
      return err('未知导出类型');
    }
    return err('不支持的考试操作', 405, 'method-not-allowed');
  }

  return err('未知接口', 404, 'not-found');
}

function csvEscape(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csv(rows) {
  return '﻿' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
}
function csvResponse(text, name) {
  return new Response(text, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'cache-control': 'no-store',
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`
    }
  });
}

/* ---------- 学生端 ---------- */
async function handleStudent(db, request, seg) {
  const examId = seg[0];
  const act = seg[1] || '';
  const method = request.method;
  const now = bj();
  const nowMs = msOf(now);
  const exam = await first(db, 'SELECT * FROM exams WHERE id = ?1', examId);
  if (!exam) return err('考试不存在', 404, 'no-exam');
  const snapshot = parseJson(exam.paper_snapshot_json, null);

  if (act === 'public' && method === 'GET') {
    return json({
      name: exam.name, status: exam.status, startAt: exam.start_at, endAt: exam.end_at,
      durationMin: exam.duration_min, fullMark: exam.full_mark || (snapshot ? snapshot.full_mark : 0),
      questionCount: snapshot ? snapshot.items.length : 0,
      hasPassword: !!exam.password_hash,
      serverNow: now
    });
  }

  async function session() {
    const token = request.headers.get('x-exam-token') || '';
    if (!token) return { error: err('缺少考试会话，请重新进入考试', 401, 'no-token') };
    const attempt = await first(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1 AND token_hash = ?2', exam.id, await sha256hex(token));
    if (!attempt) return { error: err('考试会话无效，请重新进入考试', 401, 'bad-token') };
    return { attempt };
  }

  function alreadySubmitted(a, forced) {
    return json({
      already: 'submitted', attemptId: a.id, forced: !!forced,
      student: { name: a.name, identity: a.identity, class_name: a.class_name, grade: a.grade }
    });
  }

  if (act === 'enter' && method === 'POST') {
    if (exam.status !== 'ongoing') return err('考试未开放或已结束', 403, 'closed');
    if (msOf(exam.start_at) > nowMs) return err('考试尚未开始（北京时间 ' + exam.start_at + ' 开始）', 403, 'not-started');
    if (msOf(exam.end_at) < nowMs) return err('考试已结束', 403, 'closed');
    const { data, error } = await readBody(request);
    if (error) return error;
    const identity = normIdentity(data.identity);
    if (!identity) return err('请填写学考身份标识');
    if (exam.password_hash && !(await safeEqual(await sha256hex(String(data.password ?? '')), exam.password_hash))) return err('考试口令不对', 401, 'bad-password');
    const st = await first(db, 'SELECT * FROM exam_students WHERE identity = ?1 AND active = 1', identity);
    if (!st) return err('名单中没有你的学考身份标识（或已停用）', 403, 'not-in-list');
    const scope = parseJson(exam.scope_json, {});
    if (Array.isArray(scope.grades) && scope.grades.length && !scope.grades.includes(st.grade)) return err('你所在年段不在本场考试范围', 403, 'out-of-scope');
    if (Array.isArray(scope.classes) && scope.classes.length && !scope.classes.includes(st.class_name)) return err('你所在班级不在本场考试范围', 403, 'out-of-scope');
    if (!snapshot) return err('考试尚未发布整卷', 500, 'no-snapshot');
    let attempt = await first(db, 'SELECT * FROM exam_attempts WHERE exam_id = ?1 AND student_id = ?2', exam.id, st.id);
    if (attempt && attempt.status === 'submitted') return alreadySubmitted(attempt);
    if (!attempt) {
      const id = crypto.randomUUID();
      const deadline = stampOfDeadline(now, exam.duration_min, exam.end_at);
      await run(db, `INSERT INTO exam_attempts (id, exam_id, student_id, identity, name, class_name, grade, token_hash, started_at, deadline_at, answers_json, grade_json, got, full_mark, status, updated_at)
        VALUES (?1,?2,?3,?4,?5,?6,?7,'',?8,?9,'{}','',0,?10,'doing',?8)`,
        id, exam.id, st.id, st.identity, st.name, st.class_name, st.grade, now, deadline, snapshot.full_mark);
      attempt = { id, exam_id: exam.id, student_id: st.id, identity: st.identity, name: st.name, class_name: st.class_name, grade: st.grade, started_at: now, deadline_at: deadline, answers_json: '{}', status: 'doing' };
    } else if (msOf(attempt.deadline_at) < nowMs) {
      await gradeAndSave(db, exam, attempt, snapshot, parseJson(attempt.answers_json, {}), now);
      const fresh = await first(db, 'SELECT * FROM exam_attempts WHERE id = ?1', attempt.id);
      return alreadySubmitted(fresh, true);
    }
    const token = rndToken();
    await run(db, 'UPDATE exam_attempts SET token_hash = ?1, updated_at = ?2 WHERE id = ?3', await sha256hex(token), now, attempt.id);
    return json({
      token, attemptId: attempt.id, serverNow: now,
      deadlineAt: attempt.deadline_at, deadlineMs: msOf(attempt.deadline_at),
      student: { name: attempt.name, identity: attempt.identity, class_name: attempt.class_name, grade: attempt.grade },
      exam: { id: exam.id, name: exam.name, minutes: exam.duration_min, fullMark: snapshot.full_mark },
      answers: parseJson(attempt.answers_json, {}),
      questions: publicQuestions(snapshot)
    });
  }

  if (act === 'answers' && method === 'PUT') {
    const s = await session();
    if (s.error) return s.error;
    const a = s.attempt;
    if (a.status !== 'doing') return err('已交卷，不能再保存', 409, 'submitted');
    if (msOf(a.deadline_at) + 30000 < nowMs) return err('已超过截止时间', 409, 'overtime');
    const { data, error } = await readBody(request);
    if (error) return error;
    const merged = sanitizePicks(parseJson(a.answers_json, {}), snapshot, data.answers);
    await run(db, 'UPDATE exam_attempts SET answers_json = ?1, updated_at = ?2 WHERE id = ?3', JSON.stringify(merged), now, a.id);
    return json({ ok: true, savedAt: now });
  }

  if (act === 'submit' && method === 'POST') {
    const s = await session();
    if (s.error) return s.error;
    const a = s.attempt;
    if (a.status === 'submitted') return json(await resultPayload(db, exam, a, snapshot));
    if (!snapshot) return err('考试快照缺失', 500, 'no-snapshot');
    if (msOf(a.deadline_at) + 60000 < nowMs) {
      // 极端情况：超时仍未交卷，按已存草稿强制收卷
      await gradeAndSave(db, exam, a, snapshot, parseJson(a.answers_json, {}), now);
      const fresh = await first(db, 'SELECT * FROM exam_attempts WHERE id = ?1', a.id);
      return json(await resultPayload(db, exam, fresh, snapshot));
    }
    const { data, error } = await readBody(request);
    if (error) return error;
    const merged = sanitizePicks(parseJson(a.answers_json, {}), snapshot, data.answers);
    await gradeAndSave(db, exam, a, snapshot, merged, now);
    const fresh = await first(db, 'SELECT * FROM exam_attempts WHERE id = ?1', a.id);
    return json(await resultPayload(db, exam, fresh, snapshot));
  }

  if (act === 'me' && method === 'GET') {
    const s = await session();
    if (s.error) return s.error;
    return json(await resultPayload(db, exam, s.attempt, snapshot));
  }

  return err('未知接口', 404, 'not-found');
}

/* ---------- 入口 ---------- */
async function handleExam(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.startsWith('/api/exam')) return err('未知接口', 404, 'not-found');
  try {
    if (!env.EXAM_DB) return err('服务端尚未配置 EXAM_DB（D1）', 503, 'not-configured');
    const rest = path.slice('/api/exam'.length).replace(/^\//, '');
    const seg = rest ? rest.split('/') : [];
    if (seg[0] === 'admin') {
      const admin = env.EXAM_ADMIN_TOKEN || '';
      if (!admin) return err('服务端尚未配置 EXAM_ADMIN_TOKEN', 503, 'not-configured');
      const token = bearer(request);
      if (!token || !(await safeEqual(token, admin))) return err('管理口令不对', 401, 'unauthorized');
      return await handleAdmin(env.EXAM_DB, request, seg.slice(1), url);
    }
    if (!seg[0]) return err('未知接口', 404, 'not-found');
    return await handleStudent(env.EXAM_DB, request, seg);
  } catch (e) {
    return err('服务端内部错误：' + (e && e.message ? e.message : String(e)), 500, 'internal');
  }
}

export default handleExam;
export { handleExam };
