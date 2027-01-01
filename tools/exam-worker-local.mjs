/* 本地联调用：不起 wrangler，在 Node 里直接跑 worker/exam.js 的 /api/exam/* 处理函数，
 * 用 Node 24 内置 node:sqlite 模拟 Cloudflare D1（同为 SQLite 方言），数据落 .local/exam-dev.sqlite3。
 * 用法（PATH 里没有 node 时用 Qoder 自带运行时）：
 *   ELECTRON_RUN_AS_NODE=1 "Qoder CN.exe" tools/exam-worker-local.mjs
 * 默认端口 8799，Vite dev（apps/exam，端口 5180）已把 /api 代理到这里。
 * 注意：这只是本地验证工具；正式部署仍以 wrangler + Cloudflare D1 为准（README 有一次性配置步骤）。
 */
import { DatabaseSync } from 'node:sqlite';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleExam } from '../worker/exam.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dbFile = process.env.EXAM_SQLITE || path.join(root, '.local', 'exam-dev.sqlite3');
fs.mkdirSync(path.dirname(dbFile), { recursive: true });
const sqlite = new DatabaseSync(dbFile);
sqlite.exec('PRAGMA journal_mode = WAL;');

// 迁移可重复执行（IF NOT EXISTS）
const mig = fs.readFileSync(path.join(root, 'worker', 'migrations', '0001_exam.sql'), 'utf8');
sqlite.exec(mig);

// D1 风格薄封装：prepare().bind(...).all()/first()/run()
function d1(db) {
  return {
    prepare(sql) {
      return {
        bind(...args) {
          const st = db.prepare(sql);
          const vals = args.map((a) => (a === undefined ? null : a));
          return {
            async all() {
              return { results: st.all(...vals) };
            },
            async first() {
              const r = st.get(...vals);
              return r === undefined ? null : r;
            },
            async run() {
              const r = st.run(...vals);
              return { meta: { changes: Number(r.changes), last_rowid: String(r.lastInsertRowid) } };
            }
          };
        }
      };
    }
  };
}

const env = {
  EXAM_DB: d1(sqlite),
  // 仅本地联调默认值；线上必须用 wrangler secret EXAM_ADMIN_TOKEN
  EXAM_ADMIN_TOKEN: process.env.EXAM_ADMIN_TOKEN || 'local-exam-admin-2026'
};

const PORT = Number(process.env.EXAM_LOCAL_PORT || 8799);
const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const url = 'http://127.0.0.1:' + PORT + req.url;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
    else if (v !== undefined) headers.set(k, String(v));
  }
  const init = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD' && body.length) init.body = new Uint8Array(body);
  try {
    const resp = await handleExam(new Request(url, init), env);
    const buf = Buffer.from(await resp.arrayBuffer());
    res.writeHead(resp.status, Object.fromEntries(resp.headers.entries()));
    res.end(buf);
  } catch (e) {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'local-harness', message: String(e && e.message) }));
  }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('exam 本地 Worker 联调: http://127.0.0.1:' + PORT + '/api/exam/*');
  console.log('SQLite 模拟 D1: ' + dbFile);
  console.log('本地教师口令: ' + env.EXAM_ADMIN_TOKEN + '（仅本地，线上用 wrangler secret）');
});
