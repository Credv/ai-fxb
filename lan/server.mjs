/* 机房内网版服务:一个进程同时托管 /late/ 静态页面与 /api/late 接口。
 * 与线上 Cloudflare Worker 用同一份 worker/index.js(接口、口令校验、数据校验完全一致),
 * 只是把 KV 换成机房本地的 data/late.json 文件,重启不丢名单。
 *
 * 目录结构(发布目录,exe 与它同级):
 *   late-server.exe      本服务(由 scripts/build-lan.mjs 打包)
 *   www/late/            迟到名单前端构建产物
 *   data/late.json       名单数据(首次发布时自动生成)
 *   config.json          查看口令 / 管理口令 / 端口(首次启动自动生成随机口令)
 *
 * 用法: late-server.exe [--port 8080]   (也可用环境变量 PORT;默认 8080)
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import worker from '../worker/index.js';

const isPackaged = !/^node(\.exe)?$/i.test(path.basename(process.execPath));
const ROOT = process.env.LATE_ROOT
  ? path.resolve(process.env.LATE_ROOT)
  : isPackaged
    ? path.dirname(process.execPath)
    : path.resolve(process.cwd());
const WWW = path.join(ROOT, 'www');
const DATA_FILE = path.join(ROOT, 'data', 'late.json');
const CONFIG_FILE = path.join(ROOT, 'config.json');
const KEY = 'late:current';
const MAX_BODY = 1024 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

function argPort() {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--port');
  if (i >= 0 && argv[i + 1]) return Number(argv[i + 1]);
  if (process.env.PORT) return Number(process.env.PORT);
  return 0;
}

function loadConfig() {
  let cfg = {};
  if (fs.existsSync(CONFIG_FILE)) {
    try {
      cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch {
      console.error('config.json 不是合法 JSON,已忽略并重新生成口令。');
      cfg = {};
    }
  }
  const changed = [];
  if (typeof cfg.viewPassword !== 'string' || !cfg.viewPassword.trim()) {
    cfg.viewPassword = crypto.randomBytes(4).toString('hex');
    changed.push('viewPassword');
  }
  if (typeof cfg.adminToken !== 'string' || !cfg.adminToken.trim()) {
    cfg.adminToken = crypto.randomBytes(8).toString('hex');
    changed.push('adminToken');
  }
  if (!Number.isInteger(cfg.port) || cfg.port <= 0 || cfg.port > 65535) {
    cfg.port = 8080;
    changed.push('port');
  }
  if (changed.length || !fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify({
      viewPassword: cfg.viewPassword,
      adminToken: cfg.adminToken,
      port: cfg.port
    }, null, 2) + '\n', 'utf8');
  }
  return cfg;
}

// 本地 KV:读写 data/late.json(按 key 存字符串),写入用临时文件改名,避免断电写坏
function createFileKV() {
  function readAll() {
    try {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    } catch {
      return {};
    }
  }
  function writeAll(obj) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(obj), 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  }
  return {
    async get(key, opts) {
      const raw = readAll()[key];
      if (raw === undefined) return null;
      return opts && opts.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) {
      const all = readAll();
      all[key] = value;
      writeAll(all);
    },
    async delete(key) {
      const all = readAll();
      if (Object.prototype.hasOwnProperty.call(all, key)) {
        delete all[key];
        writeAll(all);
      }
    },
    async list(opts) {
      const all = readAll();
      const prefix = (opts && opts.prefix) || '';
      const keys = Object.keys(all)
        .filter((k) => k.startsWith(prefix))
        .sort()
        .map((name) => ({ name }));
      return { keys, list_complete: true };
    }
  };
}

function isFile(p) {
  return p.startsWith(WWW + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile();
}

// 只托管 www/ 下的文件;无扩展名路径落到 /late/index.html(hash 路由,页面不需要更多服务端路由)
function resolveFile(urlPath) {
  const rel = path.join(WWW, path.normalize(urlPath));
  if (isFile(rel)) return rel;
  const idx = path.join(rel, 'index.html');
  if (isFile(idx)) return idx;
  if (/\.[a-z0-9]+$/i.test(urlPath)) return null;
  const html = path.join(WWW, 'late', 'index.html');
  return isFile(html) ? html : null;
}

function handleApi(req, res, env) {
  const chunks = [];
  let size = 0;
  let aborted = false;
  req.on('data', (c) => {
    if (aborted) return;
    size += c.length;
    if (size > MAX_BODY) {
      aborted = true;
      res.writeHead(413, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'too-large', message: '内容过大' }));
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on('end', async () => {
    if (aborted) return;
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
      const response = await worker.fetch(request, env);
      const outHeaders = {};
      response.headers.forEach((v, k) => { outHeaders[k] = v; });
      res.writeHead(response.status, outHeaders);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'internal', message: '服务端内部错误' }));
    }
  });
}

const cfg = loadConfig();
const env = {
  LATE_KV: createFileKV(),
  LATE_VIEW_PASSWORD: cfg.viewPassword,
  LATE_ADMIN_TOKEN: cfg.adminToken
};
const PORT = argPort() || cfg.port;

if (!fs.existsSync(path.join(WWW, 'late', 'index.html'))) {
  console.error('缺少 www\\late\\index.html:请把发布目录完整拷贝(不要只拷 exe)。');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }
  const apiPath = urlPath.replace(/\/+$/, '');
  if (apiPath === '/api/late' || apiPath === '/api/late/history' || apiPath === '/api/late/settings') {
    handleApi(req, res, env);
    return;
  }
  if (urlPath === '/' || urlPath === '') {
    res.writeHead(302, { Location: '/late/' });
    res.end();
    return;
  }
  if (urlPath === '/late') {
    res.writeHead(302, { Location: '/late/' });
    res.end();
    return;
  }
  const file = resolveFile(urlPath);
  if (!file) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }
  const isAsset = urlPath.startsWith('/late/assets/');
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  fs.createReadStream(file).pipe(res);
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error('端口 ' + PORT + ' 已被占用:可改 config.json 的 port,或加 --port 换端口。');
  } else {
    console.error('服务启动失败:' + (err && err.message ? err.message : err));
  }
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('迟到名单内网服务已启动(端口 ' + PORT + ')');
  console.log('  本机展示页 → http://127.0.0.1:' + PORT + '/late/');
  console.log('  本机管理页 → http://127.0.0.1:' + PORT + '/late/#admin');
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i && i.family === 'IPv4' && !i.internal) {
        console.log('  内网展示页 → http://' + i.address + ':' + PORT + '/late/');
      }
    }
  }
  console.log('  查看口令:' + cfg.viewPassword + '   管理口令:' + cfg.adminToken);
  console.log('  (口令与端口存在 ' + CONFIG_FILE + ',可自行修改后重启服务)');
  console.log('  名单数据文件:' + DATA_FILE);
  console.log('  按 Ctrl+C 停止服务。');
});
