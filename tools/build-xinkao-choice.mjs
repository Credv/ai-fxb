// 从《信考单项选择题专项训练（42套·含答案）.docx》生成 apps/exam/src/data/xinkao/ 下的 42 套题与汇总索引。
// 解析结果与题型规范化都在这里完成；逐题解析由 tools/xinkao-explanations/setNN.json 提供
// （文档只有参考答案，没有解析）。重新生成：
//   node tools/build-xinkao-choice.mjs [docx路径]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docxPath =
  process.argv[2] ?? path.join(process.env.USERPROFILE ?? process.env.HOME ?? '', 'Desktop', '信考单项选择题专项训练（42套·含答案）.docx');
const expDir = path.join(root, 'tools', 'xinkao-explanations');
const outDir = path.join(root, 'apps', 'exam', 'src', 'data', 'xinkao');

function readZipEntry(buf, name) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('不是有效的 docx（找不到 ZIP 目录）');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('ZIP 目录损坏');
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const entryName = buf.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (entryName !== name) continue;
    const lNameLen = buf.readUInt16LE(localOff + 26);
    const lExtraLen = buf.readUInt16LE(localOff + 28);
    const start = localOff + 30 + lNameLen + lExtraLen;
    const raw = buf.subarray(start, start + csize);
    if (method === 0) return raw.toString('utf8');
    if (method === 8) return zlib.inflateRawSync(raw).toString('utf8');
    throw new Error('不支持的压缩方式 ' + method);
  }
  throw new Error('docx 中没有 ' + name);
}

function rawTextOf(p) {
  let out = '';
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\/>/g;
  let m;
  while ((m = re.exec(p))) {
    if (m[1] !== undefined)
      out += m[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');
    else if (m[0] === '<w:tab/>') out += '\t';
    else if (m[0] === '<w:br/>') out += '\n';
  }
  return out;
}

function paragraphs(xml) {
  const body = xml.slice(xml.indexOf('<w:body>') + 8, xml.lastIndexOf('</w:body>'));
  return [...body.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)].map((m) => rawTextOf(m[0]).replace(/\r/g, ''));
}

function parseAnswers(ansParas) {
  const answers = {};
  for (let i = 0; i < ansParas.length; i++) {
    const m = /^第\s*(\d+)\s*套/.exec(ansParas[i].trim());
    if (!m) continue;
    const setNo = +m[1];
    let str = ansParas[i].replace(/^第\s*\d+\s*套[^\n]*/, '');
    if (!/[A-Da-d]/.test(str) && i + 1 < ansParas.length) str = ansParas[++i];
    answers[setNo] = str.replace(/[^A-Da-d]/g, '').toUpperCase();
  }
  return answers;
}

const setRe = /^第\s*(\d+)\s*套/;
const qRe = /^(\d+)\s*[．.、]\s*(.*)$/;
const optRe = /^([A-Da-d])\s*[．.、]\s*(.*)$/;

function parseQuestions(qparas) {
  const sets = [];
  let set = null;
  let q = null;
  for (const p of qparas) {
    const tr = p.trim();
    if (!tr) continue;
    const sm = setRe.exec(tr);
    if (sm) {
      const no = +sm[1];
      if (!set || set.no !== no) {
        set = { no, qs: [] };
        sets.push(set);
        q = null;
      }
      continue;
    }
    if (!set) continue;
    const qm = qRe.exec(tr);
    if (qm && (!q || +qm[1] === q.num + 1)) {
      q = { num: +qm[1], stem: qm[2].trim(), extras: [], options: [] };
      set.qs.push(q);
      continue;
    }
    if (!q) continue;
    const om = optRe.exec(tr);
    if (om && om[1].toUpperCase() === String.fromCharCode(65 + q.options.length)) {
      q.options.push(om[2].trim());
      continue;
    }
    q.extras.push(p.replace(/[ \t]+$/, ''));
  }
  return sets;
}

function normCodeLine(s) {
  const lead = /^[ \t]*/.exec(s)[0].replace(/\t/g, '    ');
  const t = s
    .trim()
    .replace(/：/g, ':')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/，/g, ',')
    .replace(/；/g, ';')
    .replace(/。/g, '.')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/　/g, ' ')
    .replace(/whi1e/g, 'while')
    .replace(/=\s*=/g, '==')
    .replace(/!\s*=/g, '!=')
    .replace(/<\s*=/g, '<=')
    .replace(/>\s*=/g, '>=')
    .replace(/([+\-*/%])\s*=/g, '$1=');
  return (lead + t).replace(/[ \t]+$/, '');
}

function isCodeExtra(raw) {
  const t = raw.trim();
  if (/^（本题含图形/.test(t) || /^（本题题干与选项均为图形/.test(t)) return false;
  if (/^第[一二三四五六七八九十]+步/.test(t)) return false;
  if (/^[①-⑤]/.test(t)) {
    const circled = (t.match(/[①-⑤]/g) || []).length;
    if (circled > 1) return false;
    if (/[\u4e00-\u9fff]/.test(t)) return false;
    return true;
  }
  if (/^转换成Python/.test(t) || /^的和，/.test(t) || /^该程序段的运行结果/.test(t)) return false;
  if (/^（\s*）。?$/.test(t)) return false;
  return true;
}

function buildStem(q) {
  let text = q.stem;
  let codeBuf = [];
  const flushCode = () => {
    if (!codeBuf.length) return;
    text += (text && !text.endsWith('\n') ? '\n' : '') + '```\n' + codeBuf.join('\n') + '\n```';
    codeBuf = [];
  };
  const addText = (t, joinDirect) => {
    flushCode();
    text += joinDirect ? t : (text ? '\n' : '') + t;
  };
  for (const raw of q.extras) {
    const t = raw.trim();
    if (!t) continue;
    if (/^（本题含图形/.test(t) || /^（本题题干与选项均为图形/.test(t)) {
      addText(t);
      continue;
    }
    if (isCodeExtra(raw)) {
      codeBuf.push(normCodeLine(raw));
      continue;
    }
    if (/^（\s*）。$/.test(t) || /^转换成Python/.test(t)) {
      addText(t, true);
      continue;
    }
    if (/^的和，/.test(t)) {
      if (text.endsWith('用于计算')) text += '（原题公式略）';
      text += t;
      continue;
    }
    addText(t);
  }
  flushCode();
  return text.replace(/[ \t]+$/gm, '');
}

// 把文档里宽窄不一的代码缩进统一成 4 空格一级，并修复个别循环体漏缩进
function normalizeBlock(code) {
  const lines = code.split('\n');
  const indents = lines.map((l) => /^ */.exec(l)[0].length);
  const min = Math.min(...indents);
  const levels = [...new Set(indents.map((n) => n - min))].filter((n) => n > 0).sort((a, b) => a - b);
  const level = new Map(levels.map((n, i) => [n, i + 1]));
  const out = lines.map((l, i) => ' '.repeat(4 * (level.get(indents[i] - min) || 0)) + l.trimStart());
  for (let i = 0; i < out.length - 1; i++) {
    if (/:\s*$/.test(out[i]) && !/^\s*#/.test(out[i])) {
      const ia = /^ */.exec(out[i])[0].length;
      let j = i + 1;
      while (j < out.length && out[j].trim()) {
        const ic = /^ */.exec(out[j])[0].length;
        if (ic <= ia && !/^(else|elif)\b/.test(out[j].trim())) {
          out[j] = '    ' + out[j];
          j++;
          continue;
        }
        break;
      }
    }
  }
  return out.join('\n');
}

const GRAPH_OPTIONS = ['（图形选项 A，原图略）', '（图形选项 B，原图略）', '（图形选项 C，原图略）', '（图形选项 D，原图略）'];

function buildSets(docxFile) {
  const xml = readZipEntry(fs.readFileSync(docxFile), 'word/document.xml');
  const paras = paragraphs(xml);
  const ansIdx = paras.findIndex((p) => /^参考答案/.test(p.trim()));
  if (ansIdx < 0) throw new Error('文档里找不到「参考答案」');
  const answers = parseAnswers(paras.slice(ansIdx + 1));
  const rawSets = parseQuestions(paras.slice(0, ansIdx));
  const sets = [];
  const warnings = [];
  for (const s of rawSets) {
    const key = answers[s.no];
    if (!key || key.length !== s.qs.length) warnings.push(`第${s.no}套答案数量不符（${key?.length ?? 0} / ${s.qs.length}）`);
    const questions = s.qs.map((q) => {
      const letter = answers[s.no]?.[q.num - 1];
      if (!letter || !'ABCD'.includes(letter)) throw new Error(`第${s.no}套第${q.num}题缺答案`);
      const graph = q.options.length === 0;
      if (!graph && q.options.length !== 4) throw new Error(`第${s.no}套第${q.num}题选项数为 ${q.options.length}`);
      const stem = buildStem(q).replace(/```\n([\s\S]*?)\n```/g, (_, code) => '```\n' + normalizeBlock(code) + '\n```');
      return {
        n: q.num,
        stem,
        options: graph ? GRAPH_OPTIONS : q.options,
        answer: 'ABCD'.indexOf(letter),
        letter
      };
    });
    sets.push({ no: s.no, questions });
  }
  if (sets.length !== 42) throw new Error(`预期 42 套，实际解析到 ${sets.length} 套`);
  for (const s of sets) {
    if (s.questions.length !== 40) throw new Error(`第${s.no}套题目数为 ${s.questions.length}`);
  }
  return { sets, warnings };
}

function loadExplanations(no) {
  const file = path.join(expDir, `set${String(no).padStart(2, '0')}.json`);
  if (!fs.existsSync(file)) throw new Error(`缺少解析文件 ${path.relative(root, file)}`);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return data;
}

function writeSetFile(set) {
  const no2 = String(set.no).padStart(2, '0');
  const exp = loadExplanations(set.no);
  const lines = [];
  lines.push(`import type { SingleChoice } from '../../lib/types';`);
  lines.push('');
  lines.push(`// 信考单项选择题专项训练 第${set.no}套：40 题，每题 2 分。题目与答案来自《信考单项选择题专项训练（42套·含答案）》，解析另行撰写。`);
  lines.push('');
  lines.push(`export const XK_SET${no2}: SingleChoice[] = [`);
  for (const q of set.questions) {
    const e = exp[String(q.n)];
    if (!e || !e.topic || !e.explain) throw new Error(`第${set.no}套第${q.n}题缺少解析`);
    // 统一成「正确字母。…」开头；个别图形题写成「原题图形未随文档导出，按参考答案为X。」，补上字母前缀
    let explain = e.explain;
    if (!/^[ABCD]。/.test(explain)) {
      const m = /^原题(图形|代数式|题干与选项均为图形)未随文档导出，按参考答案为([ABCD])。/.exec(explain);
      if (m && m[2] === q.letter) explain = `${q.letter}。` + explain;
    }
    if (!explain.startsWith(q.letter + '。')) throw new Error(`第${set.no}套第${q.n}题解析未以「${q.letter}。」开头`);
    lines.push('  {');
    lines.push(`    id: 'xk${no2}-${String(q.n).padStart(2, '0')}',`);
    lines.push(`    type: 'single',`);
    lines.push(`    score: 2,`);
    lines.push(`    topic: ${JSON.stringify(e.topic)},`);
    lines.push(`    stem: ${JSON.stringify(q.stem)},`);
    lines.push(`    options: ${JSON.stringify(q.options)},`);
    lines.push(`    answer: ${q.answer},`);
    lines.push(`    explain: ${JSON.stringify(explain)}`);
    lines.push('  },');
  }
  lines.push('];');
  lines.push('');
  fs.writeFileSync(path.join(outDir, `set${no2}.ts`), lines.join('\n'));
}

const { sets, warnings } = buildSets(docxPath);
fs.mkdirSync(outDir, { recursive: true });
for (const s of sets) writeSetFile(s);

// 汇总文件手写更清楚，这里只替换 SETS 引用，其余保持固定格式
const indexSrc = `import type { Paper, SingleChoice } from '../lib/types';
${sets.map((s) => `import { XK_SET${String(s.no).padStart(2, '0')} } from './xinkao/set${String(s.no).padStart(2, '0')}';`).join('\n')}

// 信考单项选择题专项训练 42 套，每套 40 题、每题 2 分。题目与答案来自《信考单项选择题专项训练（42套·含答案）》，
// 文档只有参考答案，逐题解析另行撰写；原文档图形缺失的题目在题面与选项中注明「原图略」。
// 本组卷允许作答时逐题查看答案与解析（allowReveal），并照常交卷判分。

const SETS: { no: number; questions: SingleChoice[] }[] = [
${sets.map((s) => `  { no: ${s.no}, questions: XK_SET${String(s.no).padStart(2, '0')} }`).join(',\n')}
];

function makePaper(no: number, questions: SingleChoice[]): Paper {
  const label = \`第\${no}套\`;
  return {
    id: 'xk-' + String(no).padStart(2, '0'),
    name: \`信考单项选择题专项训练（\${label}）\`,
    subtitle: \`信考单项选择题专项训练 \${label} · \${questions.length} 题 · 作答时可逐题查看答案与解析\`,
    minutes: 40,
    fullMark: questions.reduce((t, q) => t + q.score, 0),
    allowReveal: true,
    notice: [
      '本卷为单项选择题专项训练，共 40 题，每题 2 分，满分 80 分；建议用时 40 分钟。',
      '每题只有一个正确选项。作答过程中可随时点题目下方的「查看答案」「查看解析」核对，查看不影响交卷判分。',
      '交卷后当场评定成绩并逐题讲评；答卷可保存为文件上交任课教师。',
      '原文档中部分题目含图形或用图形作选项，此处已注明「原图略」，请按参考答案与解析理解对应知识点。'
    ],
    sections: [
      {
        id: 'xk-theory',
        name: '第一部分 单项选择题',
        kind: 'theory',
        instruction: '共 40 小题，每小题 2 分，共 80 分。每小题列出的四个选项中只有一个是符合题意的，请将其字母代号选出。',
        questions
      }
    ],
    source:
      '题目与参考答案取自《信考单项选择题专项训练（42套·含答案）》，共 42 套、每套 40 题；逐题解析依据题干、选项与参考答案撰写。原文档只有参考答案，未附解析。'
  };
}

export const XINKAO_PAPERS: Paper[] = SETS.map((s) => makePaper(s.no, s.questions));
`;
fs.writeFileSync(path.join(root, 'apps', 'exam', 'src', 'data', 'xinkao.ts'), indexSrc);

console.log(`已生成 ${sets.length} 套 / ${sets.reduce((n, s) => n + s.questions.length, 0)} 题`);
if (warnings.length) console.log('提示：\n' + warnings.join('\n'));
