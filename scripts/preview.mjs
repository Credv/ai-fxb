// 本地预览构建产物:与线上一样的五条路由(简历在 /,AI 窗口在 /ai-fxb,备课台在 /learn,模拟考在 /exam,迟到名单在 /late)。
// 用法: npm run build && npm run preview
// 手机/平板用日志里的局域网地址(需同一 WiFi);只监听本机: set HOST=127.0.0.1 && npm run preview
// 注意:/learn 整站要密码,而解密用的 WebCrypto 只在 https 或 127.0.0.1 开放——局域网地址解不开。
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import lateWorker from '../worker/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.join(root, 'dist');
const PORT = process.env.PORT ? Number(process.env.PORT) : 5178;
const HOST = process.env.HOST || '0.0.0.0';

// 子路径路由:前缀命中就用那一格的 index.html 兜底,根路由是简历。
const SUBS = [
  { prefix: '/ai-fxb', dir: path.join(ROOT, 'ai-fxb') },
  { prefix: '/learn', dir: path.join(ROOT, 'learn') },
  { prefix: '/exam', dir: path.join(ROOT, 'exam') },
  { prefix: '/late', dir: path.join(ROOT, 'late') }
];

// 迟到名单的 /api/late:线上由 Worker + KV 提供;本地预览用内存 KV 跑同一个 worker,重启即清空。
// 口令可用环境变量覆盖,默认只适合本地调试。
const lateStore = new Map();
const LATE_ENV = {
  LATE_KV: {
    async get(key, opts) {
      const raw = lateStore.get(key);
      if (raw === undefined) return null;
      return opts && opts.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) { lateStore.set(key, value); }
  },
  LATE_VIEW_PASSWORD: process.env.LATE_VIEW_PASSWORD || 'dev-view',
  LATE_ADMIN_TOKEN: process.env.LATE_ADMIN_TOKEN || 'dev-admin'
};

function handleLateApi(req, res) {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', async () => {
    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) v.forEach((x) => headers.append(k, x));
        else if (typeof v === 'string') headers.set(k, v);
      }
      const method = req.method || 'GET';
      const request = new Request('http://127.0.0.1' + (req.url || '/api/late'), {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : Buffer.concat(chunks)
      });
      const response = await lateWorker.fetch(request, LATE_ENV);
      const outHeaders = {};
      response.headers.forEach((v, k) => { outHeaders[k] = v; });
      res.writeHead(response.status, outHeaders);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'internal', message: '本地预览 API 出错' }));
    }
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8'
};

function isFile(p) {
  return p.startsWith(ROOT) && fs.existsSync(p) && fs.statSync(p).isFile();
}

// 无扩展名的路径当作导航:落到所属路由的 index.html;带扩展名的找不到就是 404
function resolveFile(urlPath) {
  const rel = path.join(ROOT, path.normalize(urlPath));
  if (isFile(rel)) return rel;
  // 目录里带 index.html 的先照线上那样给那一份:/learn/student/index.html 是旧学生版链接的跳转桩,
  // 少了这一层它会被当成导航,兜底到 /learn/index.html,本地预览就跳不到桩上了。
  const idx = path.join(rel, 'index.html');
  if (isFile(idx)) return idx;
  if (/\.[a-z0-9]+$/i.test(urlPath)) return null;
  const sub = SUBS.filter((s) => urlPath === s.prefix || urlPath.startsWith(s.prefix + '/'))[0];
  const html = path.join(sub ? sub.dir : ROOT, 'index.html');
  return isFile(html) ? html : null;
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath.replace(/\/+$/, '') === '/api/late') {
    handleLateApi(req, res);
    return;
  }
  const file = resolveFile(urlPath);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found: ' + urlPath);
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error('dist/ 里没有 index.html:先跑 npm run build(会依次构建 core、简历、控制台并拼装)。');
  process.exit(1);
}

server.listen(PORT, HOST, () => {
  console.log('站点预览已启动(产物来自 dist/)');
  console.log('  本机      →  http://127.0.0.1:' + PORT + '/         简历');
  console.log('  本机      →  http://127.0.0.1:' + PORT + '/ai-fxb/  AI 窗口');
  console.log('  本机      →  http://127.0.0.1:' + PORT + '/learn/   备课台(要密码;只能用 127.0.0.1 或线上 https)');
  console.log('  本机      →  http://127.0.0.1:' + PORT + '/exam/    模拟试卷(理论卷自动判分;操作卷需下载表格素材)');
  console.log('  本机      →  http://127.0.0.1:' + PORT + '/late/    迟到名单(查看口令 ' + LATE_ENV.LATE_VIEW_PASSWORD + ';管理页 /late/#admin,管理口令 ' + LATE_ENV.LATE_ADMIN_TOKEN + ')');
  os.networkInterfaces && Object.values(os.networkInterfaces()).flat().forEach((i) => {
    if (i && i.family === 'IPv4' && !i.internal) {
      console.log('  手机/平板 →  http://' + i.address + ':' + PORT + '/ai-fxb/   (需同一 WiFi)');
    }
  });
  console.log('API Key 只存在各设备自己的浏览器里,手机上需重新填一次。按 Ctrl+C 停止。');
});
