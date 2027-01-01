/* 把 apps/exam/src/data/xinkao/ 的 42 套信考单项选择题（1680 题，含考点/答案/解析）导入统一考试题库。
 * 走教师端接口 POST /api/exam/admin/questions/import（题干重复时按更新处理，可反复执行）。
 * 用法（PATH 无 node 时用 Qoder 自带运行时，见 README）：
 *   本地联调:  ELECTRON_RUN_AS_NODE=1 "Qoder CN.exe" tools/exam-bank-push.mjs --base http://127.0.0.1:8799
 *   线上:      ... tools/exam-bank-push.mjs --base https://3ecat.me --token <EXAM_ADMIN_TOKEN>
 * 线上也可以先用本地 --dry 导出 JSON，再到 Cloudflare 后台 D1 直接执行；默认走 API 更省事。
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const dry = args.includes('--dry');
const base = (arg('base', 'http://127.0.0.1:8799')).replace(/\/+$/, '');
const token = arg('token', process.env.EXAM_ADMIN_TOKEN || 'local-exam-admin-2026');
const outFile = arg('out', '');
const chunkSize = Number(arg('chunk', 200));

const letter = (i) => String.fromCharCode(65 + i);

function loadSet(no) {
  const no2 = String(no).padStart(2, '0');
  const file = path.join(root, 'apps', 'exam', 'src', 'data', 'xinkao', `set${no2}.ts`);
  const src = fs.readFileSync(file, 'utf8');
  const m = /export const XK_SET\d+: SingleChoice\[\] = (\[[\s\S]*\]);\s*$/.exec(src);
  if (!m) throw new Error('解析失败: ' + file);
  const sandbox = {};
  const arr = vm.runInNewContext('(' + m[1] + ')', sandbox, { timeout: 5000 });
  if (!Array.isArray(arr)) throw new Error('不是数组: ' + file);
  return arr.map((q) => ({
    stem: q.stem,
    options: q.options,
    answer: letter(q.answer),
    explain: q.explain || '',
    topic: q.topic || '未分类',
    score: q.score || 2,
    source: `信考42套·第${no2}套`
  }));
}

const all = [];
for (let no = 1; no <= 42; no++) all.push(...loadSet(no));
console.log(`已解析 42 套共 ${all.length} 题（每题分值合计 ${all.reduce((t, q) => t + q.score, 0)} 分）`);

if (outFile) {
  fs.writeFileSync(outFile, JSON.stringify(all, null, 1));
  console.log('已导出 JSON: ' + outFile + '（可在 Cloudflare 后台或本地按 items 导入）');
}
if (dry) {
  console.log('--dry 模式：只解析不上传');
  process.exit(0);
}

async function post(items) {
  const resp = await fetch(base + '/api/exam/admin/questions/import', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ format: 'json', items })
  });
  const text = await resp.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + JSON.stringify(data).slice(0, 300));
  return data;
}

let added = 0;
let updated = 0;
const failed = [];
for (let i = 0; i < all.length; i += chunkSize) {
  const part = all.slice(i, i + chunkSize);
  const r = await post(part);
  added += r.added || 0;
  updated += r.updated || 0;
  if (Array.isArray(r.failed)) failed.push(...r.failed);
  console.log(`批次 ${i / chunkSize + 1}: +${r.added} 更新 ${r.updated} 失败 ${r.failedCount || 0}`);
}
console.log(`完成：新增 ${added}，更新 ${updated}，失败 ${failed.length}`);
if (failed.length) console.log('失败样例: ' + failed.slice(0, 10).join(' | '));
process.exit(failed.length ? 1 : 0);
