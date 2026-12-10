/* 每日快照生成脚本(Node,GitHub Actions 定时调用)
 * 用站长自己的 API Key(环境变量注入,绝不写入仓库)跑一轮五个看板的生成
 * (sum / tech / ops 三类 / jobs 四城两组;AI 大事件 news 已暂停,内容与 sum 重叠),
 * 模型排行(rank)不经过大模型:直接抓取 Artificial Analysis 公开榜单的镜像,真实分数、零 token,
 * 每个赛道按厂商分成国际前 10 与国内前 5 两组;AA 官网接口已需登录 key,故按数据源链取仍在日更的镜像(见下文 RANK_TRACK_DEFS)。
 * 与上一份快照合并(保留历史、标记 NEW、最新在前),写回 apps/console/public/data/snapshot.json。
 * 提交推送后 Cloudflare Pages 自动重新部署,访客无需任何 Key 即可查看(路由 /ai-fxb/)。
 *
 * 环境变量:
 *   AIFXB_API_KEY      必填。大模型 API Key(OpenAI 兼容格式,默认千问百炼)。
 *   AIFXB_BASE_URL     默认 https://dashscope.aliyuncs.com/compatible-mode/v1
 *   AIFXB_MODEL        默认 qwen3.8-flash
 *   AIFXB_REGION       本地机会地区,默认 福建省
 *   AIFXB_SEARCH       置 0 关闭联网检索(默认开启:enable_search + search_options.forced_search)
 *   AIFXB_TIMEOUT_SEC  单次请求超时秒数,默认 300
 *   AIFXB_RANK_ONLY    置 1 只重抓模型排行,其余四个看板沿用旧快照(零 token)
 *   AIFXB_RANK_MIRROR  覆盖旧镜像(EvanZhouDev)的 raw 基址,仅影响兜底那一路
 *   AIFXB_SNAPSHOT_FILE 快照输出路径覆盖(仅测试用)
 */
import * as core from '@ai-fxb/core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import https from 'node:https';
import http from 'node:http';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const SNAP_FILE = process.env.AIFXB_SNAPSHOT_FILE || join(ROOT, 'apps', 'console', 'public', 'data', 'snapshot.json');

const CFG = {
  apiKey: process.env.AIFXB_API_KEY || '',
  baseUrl: (process.env.AIFXB_BASE_URL || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/+$/, ''),
  model: process.env.AIFXB_MODEL || 'qwen3.8-flash',
  region: process.env.AIFXB_REGION || '福建省',
  search: process.env.AIFXB_SEARCH !== '0',
  timeoutMs: (parseInt(process.env.AIFXB_TIMEOUT_SEC || '300', 10) || 300) * 1000
};

function postJSON(url, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'http:' ? http : https;
    const body = Buffer.from(JSON.stringify(payload), 'utf8');
    const req = mod.request(u, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + CFG.apiKey,
        'Content-Length': body.length
      },
      timeout: timeoutMs
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 0, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('timeout', () => req.destroy(new Error('请求超过 ' + Math.round(timeoutMs / 1000) + ' 秒未完成,已中止')));
    req.on('error', reject);
    req.end(body);
  });
}

let totalTokens = 0;
let totalCalls = 0;
// 先带 search_options.forced_search(强制联网检索,避免模型凭记忆作答留下「待核实」占位);
// 若接口不接受该参数,整轮运行回退为仅 enable_search,不因此失败
let searchMode = CFG.search ? 'forced' : 'off';

async function chat(label, messages) {
  const payload = { model: CFG.model, messages, temperature: 0.4, stream: false };
  if (searchMode !== 'off') payload.enable_search = true;
  if (searchMode === 'forced') payload.search_options = { forced_search: true };
  let r = await postJSON(CFG.baseUrl + '/chat/completions', payload, CFG.timeoutMs);
  if (r.status !== 200 && searchMode === 'forced' && /search_options|forced_search/i.test(r.text)) {
    console.error('[snapshot] ' + label + ':API 拒绝 search_options.forced_search(HTTP ' + r.status + ' · ' + r.text.slice(0, 200) + '),本轮回退为仅 enable_search');
    searchMode = 'off';
    delete payload.search_options;
    r = await postJSON(CFG.baseUrl + '/chat/completions', payload, CFG.timeoutMs);
  }
  if (r.status !== 200) {
    throw new Error(label + ':HTTP ' + r.status + ' · ' + r.text.slice(0, 400));
  }
  let j;
  try { j = JSON.parse(r.text); } catch (e) {
    throw new Error(label + ':返回不是合法 JSON · ' + r.text.slice(0, 300));
  }
  const content = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!content) throw new Error(label + ':API 未返回内容(choices 为空)· ' + r.text.slice(0, 300));
  if (j.usage && typeof j.usage.total_tokens === 'number') { totalTokens += j.usage.total_tokens; }
  totalCalls += 1;
  return content;
}

function loadOld() {
  try { return JSON.parse(readFileSync(SNAP_FILE, 'utf8')); } catch (e) { return null; }
}

// 统计原始返回里的占位条目数(normalize 已过滤,这里回到未过滤的 JSON 上数)
function countRawPlaceholders(obj) {
  const lists = Array.isArray(obj) ? [obj]
    : Object.keys(obj || {}).filter((k) => Array.isArray(obj[k])).map((k) => obj[k]);
  return lists.reduce((n, arr) => n + core.countPlaceholders(arr), 0);
}

// 调用 + 解析 + 归一化;结果为 0 条视为失败(打印原始返回片段便于排查),自动重试一次
async function genBoard(label, messages, normalize) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const raw = await chat(label, messages);
    let p;
    try {
      const obj = core.extractJSON(raw);
      p = normalize(obj);
      const dropped = countRawPlaceholders(obj);
      const withUrl = p.items.filter((it) => it && it.url).length;
      console.log('[snapshot] ' + label + ' 保留 ' + p.items.length + ' 条,丢弃占位 ' + dropped + ' 条,带原文链接 ' + withUrl + '/' + p.items.length);
    } catch (e) {
      lastErr = new Error(label + ':返回内容无法解析为 JSON · ' + raw.slice(0, 300));
      console.error('[snapshot] ' + lastErr.message + '(第 ' + attempt + ' 次)');
      continue;
    }
    if (p.items && p.items.length) return p;
    lastErr = new Error(label + ':模型返回的内容过滤后为 0 条(可能全是占位;原始返回前 300 字:' + raw.slice(0, 300) + ')');
    console.error('[snapshot] ' + label + ' 过滤后 0 条(第 ' + attempt + ' 次),原始返回前 300 字:' + raw.slice(0, 300));
  }
  throw lastErr;
}

/* ---- 模型排行:抓取 Artificial Analysis 公开榜单的每日镜像(真实数据,不调大模型、不耗 token) ----
 * 每榜按厂商分两组写入快照:国际前 10、国内前 5(判定见 core.rankRegion)。
 * AA 官网从 2026-12 起把公开数据接口关了:实测同一 IP 连发约 8 个页面请求后全部超时,
 * 仍在日更的第三方镜像也在自己的 meta 里写着「AA arena API now requires a logged-in user key」。
 * 所以这里不直连官网,改成「每个赛道一条数据源链」:先取仍在每天更新的镜像,取不到再退到旧镜像。
 * raw 抓取在本机偶尔取不通(国内网络),失败自动回退 GitHub contents 接口,Actions 里仍走 raw。
 */
const GH_RAW = 'https://raw.githubusercontent.com';
const GH_API = 'https://api.github.com/repos';
// 旧镜像 EvanZhouDev/ai-model-index:字段最规整,但最后一次提交是 2026-11-04,之后停更,只当兜底
const LEGACY_REPO = 'EvanZhouDev/ai-model-index';
const LEGACY_MIRROR = process.env.AIFXB_RANK_MIRROR || GH_RAW + '/' + LEGACY_REPO + '/main';
// liberum57/ai-leaderboard-data:每天一更,带 aa.intelligence_index 与 tags.is_chinese(中国厂商由上游标注)
const LIB_REPO = 'liberum57/ai-leaderboard-data';
// Maicarons/artificial-analysis-leaderboards:按天归档,703 个模型的 evaluations + 五个媒体榜的 Elo
const MAI_REPO = 'Maicarons/artificial-analysis-leaderboards';
const AA_SITE_URL = 'https://artificialanalysis.ai/';

// 每个赛道的数据源链:pick(json) 归一化成 { date, rows:[{ name, vendor, score, rank, cn }] },rows 必须已按名次排好
const RANK_TRACK_DEFS = [
  {
    track: '综合总榜', metric: '智能指数',
    sources: [
      {
        id: 'liberum57', repo: LIB_REPO, file: 'data/leaderboard.json',
        pick: (j) => {
          const ms = (Array.isArray(j.models) ? j.models : []).filter((m) => m.aa && m.aa.intelligence_index != null);
          ms.sort((a, b) => (a.aa.rank || 999) - (b.aa.rank || 999));
          return {
            date: String((j.meta && j.meta.updated_at_utc) || '').slice(0, 10),
            rows: ms.map((m) => ({
              name: m.base_name || m.name, vendor: m.creator, score: m.aa.intelligence_index,
              rank: m.aa.rank, cn: m.tags && m.tags.is_chinese === true
            }))
          };
        }
      },
      { id: 'legacy', mirror: LEGACY_MIRROR, file: 'data/llm/aa-intelligence.json', pick: legacyRows }
    ]
  },
  {
    track: '逻辑推理', metric: 'GPQA Diamond',
    sources: [
      {
        id: 'maicarons', repo: MAI_REPO, file: 'llms.json', resolved: 'latest',
        pick: (j) => {
          const ms = (Array.isArray(j.models) ? j.models : []).filter((m) => m.evaluations && m.evaluations.gpqa != null);
          ms.sort((a, b) => b.evaluations.gpqa - a.evaluations.gpqa);
          return {
            date: maiDate(j), rows: ms.map((m, i) => ({
              name: m.name, vendor: m.creator && m.creator.name, score: m.evaluations.gpqa, rank: i + 1
            }))
          };
        }
      },
      { id: 'legacy', mirror: LEGACY_MIRROR, file: 'data/llm/gpqa.json', pick: legacyRows }
    ]
  },
  // 旧镜像的 aa-coding 自 2026-11-04 起是空榜;日更镜像里 coding_index 又全是 null,代码赛道只能用 LiveCodeBench
  {
    track: '代码编程', metric: 'LiveCodeBench',
    sources: [
      { id: 'legacy', mirror: LEGACY_MIRROR, file: 'data/llm/livecodebench.json', pick: legacyRows }
    ]
  },
  { track: '视频生成', metric: 'Elo', mediaFile: 'text-to-video.json', sources: 'media' },
  { track: '图像生成', metric: 'Elo', mediaFile: 'text-to-image.json', sources: 'media' },
  { track: '语音多模态', metric: 'Elo', mediaFile: 'text-to-speech.json', sources: 'media' }
];
// 媒体榜(Elo)的通用取数:Maicarons 的按天目录里每个赛道一份 JSON,旧镜像退到 text-to-*/elo.json
const mediaRows = (j) => {
  const ms = (Array.isArray(j.models) ? j.models : []).filter((m) => m.elo != null);
  ms.sort((a, b) => (b.elo || 0) - (a.elo || 0));
  return {
    date: maiDate(j), rows: ms.map((m, i) => ({
      name: m.name, vendor: m.creator && m.creator.name, score: m.elo, rank: m.rank || i + 1
    }))
  };
};
RANK_TRACK_DEFS.filter((d) => d.sources === 'media').forEach((d) => {
  const legacyFile = 'data/' + d.mediaFile.replace('.json', '') + '/elo.json';
  d.sources = [
    { id: 'maicarons', repo: MAI_REPO, file: d.mediaFile, resolved: 'latest', pick: mediaRows },
    { id: 'legacy', mirror: LEGACY_MIRROR, file: legacyFile, pick: legacyRows }
  ];
});
// 旧镜像各榜的统一格式:models[] = { name, creator, score, rank },generated_at 在顶层
function legacyRows(j) {
  const ms = (Array.isArray(j.models) ? j.models : []).filter((m) => m.score != null);
  ms.sort((a, b) => (Number(a.rank) || 999) - (Number(b.rank) || 999));
  return {
    date: String(j.generated_at || '').slice(0, 10),
    rows: ms.map((m, i) => ({ name: m.name, vendor: m.creator, score: m.score, rank: m.rank || i + 1 }))
  };
}
// Maicarons 的日期:meta.original_date 是榜面数据日期(抓取日期另有 fetched_at,不能当数据日期用)
function maiDate(j) {
  const m = j.meta || {};
  return String(m.original_date || m.date || '').slice(0, 10);
}
function getJSON(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'http:' ? http : https;
    const req = mod.get(u, { headers: { 'User-Agent': 'ai-fxb-snapshot/1.0', 'Accept': 'application/vnd.github.raw+json' }, timeout: timeoutMs }, (res) => {
      if (res.statusCode >= 301 && res.statusCode <= 308 && res.headers.location) {
        res.resume();
        return resolve(getJSON(new URL(res.headers.location, u).toString(), timeoutMs));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error('HTTP ' + res.statusCode)); }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch (e) { reject(new Error('返回不是合法 JSON')); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
  });
}
// 一个仓库里的一份文件:先走 raw(Actions 里最快),失败退到 GitHub contents 接口(本机实测 raw 不通)
async function ghFile(repo, rel, mirrorBase) {
  const bases = mirrorBase ? [mirrorBase] : [GH_RAW + '/' + repo + '/main'];
  let last = null;
  for (const base of bases) {
    for (let i = 0; i < 2; i++) {
      try { return await getJSON(base + '/' + rel, 30000); }
      catch (e) { last = e; await new Promise((r) => setTimeout(r, 1200)); }
    }
    console.error('[snapshot] rank raw 抓取失败(' + (last && last.message) + '):' + repo + '/' + rel + ',改走 GitHub 数据接口');
  }
  return getJSON(GH_API + '/' + repo + '/contents/' + rel + '?ref=main', 30000);
}
// Maicarons 是按天归档的目录,latest.json 只有 55 B,先问它今天的数据在哪一天
let maiLatest = null;
async function maiFile(file) {
  if (!maiLatest) maiLatest = await ghFile(MAI_REPO, 'data/latest.json');
  const dir = String((maiLatest && maiLatest.path) || '').replace(/\/+$/, '');
  if (!dir) throw new Error('latest.json 里没有 path');
  return ghFile(MAI_REPO, dir + '/' + file);
}
async function fetchSource(s) {
  return s.resolved === 'latest' ? maiFile(s.file) : ghFile(s.repo || LEGACY_REPO, s.file, s.mirror);
}
// 基准类榜单给的是 0–1 准确率,按百分比显示,与榜面口径一致
const PCT_METRICS = ['GPQA Diamond', 'LiveCodeBench'];
function fmtScore(metric, v) {
  if (typeof v !== 'number') return String(v || '');
  if (PCT_METRICS.indexOf(metric) >= 0 && v <= 1) return (v * 100).toFixed(1) + '%';
  return String(v);
}
// 同一模型的不同思考档位(GPT-6 Astra Max/High/...)只留名次最高的一条
const SRC_LABEL = {
  liberum57: 'liberum57 日更镜像',
  maicarons: 'Maicarons 按日归档镜像',
  legacy: 'EvanZhouDev 镜像(2026-11-04 起停更)'
};
function buildTrackBoard(track, metric, s, picked) {
  const date = picked.date || '';
  const seen = Object.create(null);
  const taken = { 国际: 0, 国内: 0 };
  const items = [];
  const label = SRC_LABEL[s.id] || s.id;
  (picked.rows || []).forEach((r) => {
    const base = String(r.name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
    const vendor = String(r.vendor || '');
    if (!base || seen[base]) return;
    // 上游明确标了中国厂商标记就用它(InclusionAI、StepFun 这类我的正则认不出来的),没有才按厂商名推
    const region = typeof r.cn === 'boolean' ? (r.cn ? '国内' : '国际') : core.rankRegion({ vendor, title: base });
    if (taken[region] >= core.RANK_TOP[region === '国内' ? 'cn' : 'global']) return;
    seen[base] = 1;
    taken[region]++;
    const pos = taken[region];
    const aaRank = Number(r.rank) || pos;
    const score = fmtScore(metric, r.score);
    const it = {
      title: base, vendor, rank: pos, track, score,
      note: 'Artificial Analysis ' + metric + ' 得分 ' + score + '(全榜第 ' + aaRank + ' 名)',
      detail: '排名依据:Artificial Analysis(独立第三方评测平台)' + metric + ' 榜,数据日期 ' + (date || '未标') + ',模型由 ' + (vendor || '未知') + ' 提供;全榜第 ' + aaRank + ' 名,' + region + '第 ' + pos + ' 名。取数路径:' + label + ';AA 官网的数据接口现在要登录用户 key,无法匿名直连。边界提示:该榜基于固定题库或竞技场对战统计,对特定任务可能有偏差,选型建议以实测为准。',
      source: 'Artificial Analysis · ' + metric, url: AA_SITE_URL, date
    };
    if (typeof r.cn === 'boolean') it.region = region;
    items.push(it);
  });
  return items.length ? { track, date, src: s.id, items } : null;
}
async function fetchTrackBoard(d) {
  let last = null;
  for (const s of d.sources) {
    let j = null;
    try { j = await fetchSource(s); } catch (e) { last = e; console.error('[snapshot] rank/' + d.track + ' 取 ' + s.id + ' 失败:' + (e && e.message)); continue; }
    let picked = null;
    try { picked = s.pick(j); } catch (e) { last = e; console.error('[snapshot] rank/' + d.track + ' 解析 ' + s.id + ' 失败:' + (e && e.message)); continue; }
    const board = buildTrackBoard(d.track, d.metric, s, picked);
    if (board) {
      if (s !== d.sources[0]) console.log('[snapshot] rank/' + d.track + ':改用后备数据源 ' + s.id + '(' + d.sources[0].id + ' 没取到)');
      return board;
    }
    last = new Error(s.id + ' 榜单解析后为空');
    console.error('[snapshot] rank/' + d.track + ':' + last.message);
  }
  throw last || new Error('没有可用数据源');
}
async function fetchRankReal() {
  const results = await Promise.all(RANK_TRACK_DEFS.map((d) =>
    (async () => {
      for (let i = 0; i < 2; i++) {
        try { return await fetchTrackBoard(d); }
        catch (e) { await new Promise((r) => setTimeout(r, 1500)); }
      }
      return null;
    })().catch((e) => {
      console.error('[snapshot] rank/' + d.track + ' 抓取失败:' + (e && e.message ? e.message : String(e)));
      return null;
    })
  ));
  const ok = results.filter(Boolean);
  if (ok.length < 4) throw new Error('排行镜像 ' + ok.length + '/' + RANK_TRACK_DEFS.length + ' 个榜单抓取成功,不足 4 个,保留旧数据');
  const items = [];
  RANK_TRACK_DEFS.forEach((d) => {
    const r = results[RANK_TRACK_DEFS.indexOf(d)];
    if (r) r.items.forEach((it) => items.push(it));
  });
  const overall = results[RANK_TRACK_DEFS.findIndex((d) => d.track === '综合总榜')];
  const top1 = overall && overall.items[0];
  const cnCount = items.filter((it) => core.rankRegion(it) === '国内').length;
  // 各榜数据日期分开写:代码赛道仍来自停更镜像,混在一句「每日同步」里会把它说成新的
  const dates = ok.map((r) => r.track + ' ' + (r.date || '未标')).join('、');
  const lag = ok.map((r) => core.rankLagDays(r.date)).filter((n) => n != null);
  const maxLag = lag.length ? Math.max.apply(null, lag) : 0;
  const overview = '六大榜单抓取自独立第三方评测 Artificial Analysis 的公开数据(官网接口已改为需登录 key,这里取仍在更新的公开镜像)。' +
    '每榜分国际前 ' + core.RANK_TOP.global + ' 与国内前 ' + core.RANK_TOP.cn + '。' +
    '各榜数据日期:' + dates + '。' +
    (maxLag > core.RANK_STALE_DAYS ? '其中最旧的一榜已滞后 ' + maxLag + ' 天。' : '数据都在 ' + core.RANK_STALE_DAYS + ' 天内。') +
    (top1 ? '当前综合总榜第一:' + top1.title + '(' + top1.vendor + ',' + top1.score + ')。' : '') +
    '本次上榜国内模型 ' + cnCount + ' 个。';
  return { generated_at: core.todayStr(), overview, items };
}

const old = loadOld();
function oldBucket(k) {
  return (old && old[k] && Array.isArray(old[k].items)) ? old[k] : null;
}

let failures = [];
// AIFXB_RANK_ONLY=1:只重抓模型排行,四个大模型看板整批跳过(零 token),用于本机补数据或单独修排行
const RANK_ONLY = process.env.AIFXB_RANK_ONLY === '1';
async function runJob(name, fn) {
  if (RANK_ONLY && name !== 'rank') {
    console.log('[snapshot] ' + name + ' 跳过(AIFXB_RANK_ONLY=1,只刷新排行),该项沿用旧数据');
    return null;
  }
  try {
    const r = await fn();
    console.log('[snapshot] ' + name + ' 完成(累计 ' + totalTokens + ' tokens / ' + totalCalls + ' 次调用)');
    return r;
  } catch (e) {
    failures.push(name);
    console.error('[snapshot] ' + name + ' 失败:' + (e && e.message ? e.message : String(e)));
    return null;
  }
}

const now = Date.now();

if (!CFG.apiKey && !RANK_ONLY) {
  console.error('[snapshot] 缺少 API Key:请设置环境变量 AIFXB_API_KEY(GitHub Actions 里为仓库 Secret DASHSCOPE_API_KEY)。');
  process.exit(1);
}

// ---- 五个看板:sum(3天)/ tech(30天)/ rank(整榜替换)/ ops(ai+policy+local)/ jobs(四城两组) ----
// AI 大事件(news)已暂停生成:内容与 AI 汇总重叠,每天省一次请求。恢复只需把 newsRes 那段加回来并写进 snap。
const sumRes = await runJob('sum', async () => {
  const p = await genBoard('sum', core.buildSumMessages(3), core.normalizeSum);
  const ob = oldBucket('sum');
  const items = core.mergeBucketItems('sum', ob ? ob.items : [], p.items);
  return { status: 'ready', items, overview: p.overview || (ob && ob.overview) || '', generated_at: p.generated_at, fetched_at: now, range: 3 };
});

const techRes = await runJob('tech', async () => {
  const p = await genBoard('tech', core.buildTechMessages(30), core.normalizeTech);
  const ob = oldBucket('tech');
  const items = core.mergeBucketItems('tech', ob ? ob.items : [], p.items);
  return { status: 'ready', items, generated_at: p.generated_at, fetched_at: now, range: 30 };
});

// jobs:四城分两组各一次请求(单城一次要 4 次,太贵);按城市分组分别合并,避免误清新岗位的 NEW 标记
let jobsItems = (oldBucket('jobs') && oldBucket('jobs').items) || [];
let jobsUpdated = false;
for (const group of core.JOB_GROUPS) {
  const label = 'jobs/' + group.join('·');
  const inGroup = (city) => group.indexOf(city) >= 0;
  const r = await runJob(label, async () => {
    const p = await genBoard(label, core.buildJobsMessages(group), core.normalizeJobs);
    const same = jobsItems.filter((it) => inGroup(it.city));
    const other = jobsItems.filter((it) => !inGroup(it.city));
    jobsItems = core.mergeBucketItems('jobs', same, p.items).concat(core.stampExisting('jobs', other));
    jobsUpdated = true;
    return true;
  });
  if (!r) { /* 单组失败:保留该组旧数据,继续下一组 */ }
}
jobsItems.sort((a, b) => {
  const ka = core.itemDateKey(a), kb = core.itemDateKey(b);
  return ka !== kb ? kb.localeCompare(ka) : String(b.firstSeen || '').localeCompare(String(a.firstSeen || ''));
});
const oldJobs = oldBucket('jobs');
// AIFXB_RANK_ONLY 时整块沿用旧数据(连 generated_at 一起),不刷新过的看板不能写成今天
const jobsRes = RANK_ONLY ? null : (jobsItems.length
  ? { status: 'ready', items: jobsItems, generated_at: core.todayStr(), fetched_at: jobsUpdated ? now : ((oldJobs && oldJobs.fetched_at) || 0), range: 0 }
  : null);

// 排行:整榜替换;数据来自 Artificial Analysis 真实榜单镜像(不经大模型)
const rankRes = await runJob('rank', async () => {
  const p = await fetchRankReal();
  const items = core.stampExisting('rank', p.items);
  return { status: 'ready', items, overview: p.overview, generated_at: p.generated_at, fetched_at: now, range: 0 };
});

// ops:三种类型分别生成、按 origin 分组合并(与前端 generateOps 相同规则)
const OPS_JOBS = [
  { mode: 'ai', origin: '市场商机', build: () => core.buildAiOpsMessages() },
  { mode: 'policy', origin: '政策规划', build: () => core.buildPolicyOpsMessages() },
  { mode: 'local', origin: '本地机会', build: () => core.buildLocalOpsMessages(CFG.region) }
];
let opsItems = (oldBucket('ops') && oldBucket('ops').items) || [];
let opsUpdated = false;
for (const j of OPS_JOBS) {
  const r = await runJob('ops-' + j.mode, async () => {
    const p = await genBoard('ops-' + j.mode, j.build(), core.normalizeOps);
    p.items.forEach((it) => {
      it.origin = j.origin;
      if (j.mode === 'ai') { it.level = ''; it.region = ''; it.policy = ''; }
    });
    const same = opsItems.filter((it) => it.origin === j.origin);
    const other = opsItems.filter((it) => it.origin !== j.origin);
    opsItems = core.mergeBucketItems('ops', same, p.items).concat(core.stampExisting('ops', other));
    opsUpdated = true;
    return true;
  });
  if (!r) { /* 单项失败:保留该 origin 旧数据,继续下一项 */ }
}
const oldOps = oldBucket('ops');
const opsRes = RANK_ONLY ? null : (opsItems.length
  ? { status: 'ready', items: opsItems, generated_at: core.todayStr(), fetched_at: opsUpdated ? now : ((oldOps && oldOps.fetched_at) || 0), range: 0 }
  : null);

const snap = {
  generated_at: core.todayStr(),
  generated_ts: now,
  model: CFG.model,
  sum: sumRes || oldBucket('sum') || { status: 'idle', items: [] },
  tech: techRes || oldBucket('tech') || { status: 'idle', items: [] },
  rank: rankRes || oldBucket('rank') || { status: 'idle', items: [] },
  ops: opsRes || oldBucket('ops') || { status: 'idle', items: [] },
  jobs: jobsRes || oldBucket('jobs') || { status: 'idle', items: [] }
};

const produced = [sumRes, techRes, rankRes, opsUpdated ? opsRes : null, jobsUpdated ? jobsRes : null].filter(Boolean).length;
if (!produced && !old) {
  console.error('[snapshot] 全部生成失败且没有旧快照可保留,不写文件。失败项:' + failures.join(', '));
  process.exit(1);
}

mkdirSync(dirname(SNAP_FILE), { recursive: true });
writeFileSync(SNAP_FILE, JSON.stringify(snap), 'utf8');
console.log('[snapshot] 已写入 ' + SNAP_FILE);
console.log('[snapshot] 本次成功 ' + produced + '/5 个看板' + (failures.length ? ',失败:' + failures.join(', ') : '') +
  ' · 共 ' + totalCalls + ' 次调用,' + totalTokens + ' tokens');
console.log('[snapshot] 条目数:sum=' + snap.sum.items.length + ' tech=' + snap.tech.items.length +
  ' rank=' + snap.rank.items.length + ' ops=' + snap.ops.items.length + ' jobs=' + snap.jobs.items.length);
const byCity = {};
snap.jobs.items.forEach((it) => { const c = it.city || '未标注'; byCity[c] = (byCity[c] || 0) + 1; });
console.log('[snapshot] 岗位覆盖城市:' + Object.keys(byCity).map((c) => c + ' ' + byCity[c] + ' 条').join(' / '));
if (failures.length && !old) process.exit(1);
