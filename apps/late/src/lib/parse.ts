export interface ParsedClass {
  name: string;
  students: string[];
  declared: number | null;
}

export interface ParseResult {
  classes: ParsedClass[];
  errors: string[];
  warnings: string[];
}

const CN_DIGIT: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9
};

function toNumber(raw: string): number | null {
  const s = raw.trim();
  if (/^\d{1,3}$/.test(s)) return Number(s);
  if (!/^[零〇一二两三四五六七八九十]{1,3}$/.test(s)) return null;
  if (s.includes('十')) {
    const [tensRaw, onesRaw] = s.split('十');
    const tens = tensRaw === '' ? 1 : CN_DIGIT[tensRaw];
    const ones = onesRaw === '' ? 0 : CN_DIGIT[onesRaw];
    if (tens === undefined || ones === undefined) return null;
    return tens * 10 + ones;
  }
  return s.length === 1 ? CN_DIGIT[s] ?? null : null;
}

const GRADE_CN = ['', '一', '二', '三'];

/* 统一班级写法,展示成「高一（1）班」:
 *   高一（1）班 / 高一(1)班 / 高一1班 / 高一一班 / 高一 一班 / 高1班 → 高一（1）班
 *   高一十班 / 高一（10）班 → 高一（10）班
 * 认不出年级班号的班级名(如「实验班」)只去空白、统一括号。
 */
export function normalizeClassName(raw: string): string {
  const compact = raw
    .replace(/\(/g, '（')
    .replace(/\)/g, '）')
    .replace(/\s+/g, '');
  const m = /^高([一二三123])（?([零〇一二两三四五六七八九十\d]{1,3})）?班$/.exec(compact);
  if (m) {
    const g = toNumber(m[1]);
    const c = toNumber(m[2]);
    if (g !== null && g >= 1 && g <= 3 && c !== null && c > 0) {
      return `高${GRADE_CN[g]}（${c}）班`;
    }
  }
  return compact;
}

function isHeaderLine(line: string): boolean {
  if (line.includes('班') || /[：:]/.test(line)) return false;
  if (/(迟到|名单)/.test(line)) return true;
  if (/^\d{4}\s*[-/.年]\s*\d{1,2}\s*[-/.月]\s*\d{1,2}\s*日?/.test(line)) return true;
  if (/^\d{1,2}\s*月\s*\d{1,2}\s*[日号]/.test(line)) return true;
  return false;
}

/* 解析从 9 点通知里直接粘贴的迟到名单,统一成展示格式「高一（1）班 合计（N）人：姓名、姓名」。
 * 容忍的写法:
 *   - 带冒号:"高一（1）班 合计（10）人：薛平、陈丽" / "高二(2)班:张三,李四"
 *   - 不带冒号,班与姓名用空格或直接相连:"高一七班 夏琳奇" / "高一一班黄子轩"
 *   - 年级与班号之间有空格或中文数字:"高一 一班张思耀" → 高一（1）班
 *   - 同一班分多行粘贴:自动合并去重
 *   - 标题行("今日迟到名单:")、日期行、列表编号前缀、全/半角冒号与括号、顿号/逗号/空格/斜杠分隔
 * 原文合计人数与实际姓名数不一致时只给警告,不替用户改数据。
 */
export function parseList(text: string): ParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const order: string[] = [];
  const map = new Map<string, { students: string[]; declaredSum: number; hasDeclared: boolean; dups: string[] }>();

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const lineNo = i + 1;
    let line = rawLine.trim().replace(/^(?:[-*•]|\d+[.、．)）])\s*/, '');
    if (!line) return;
    line = line.replace(/^今日迟到名单\s*[：:]?\s*/, '');
    if (!line) return;
    if (isHeaderLine(line)) return;

    let declared: number | null = null;
    const declRe = /合计\s*[（(]?\s*(\d+)\s*[）)]?\s*人?/g;
    let dm: RegExpExecArray | null;
    while ((dm = declRe.exec(line))) declared = (declared ?? 0) + Number(dm[1]);
    if (declared !== null) line = line.replace(declRe, ' ').trim();

    let left: string;
    let rest: string;
    const cm = /^(.+?)[：:](.*)$/.exec(line);
    if (cm) {
      left = cm[1];
      rest = cm[2];
    } else {
      const bm = /^(.*?班)\s*(.*)$/.exec(line);
      if (!bm) {
        errors.push(`第 ${lineNo} 行无法识别班级和姓名（需要包含「班」或用冒号分隔）：${rawLine.trim()}`);
        return;
      }
      left = bm[1];
      rest = bm[2];
      // 没有冒号时没有明确分隔符:要求姓名至少两个字,避免把普通句子里的「班级」二字误当成班级
      const tokens = rest.split(/[、，,；;\/／\s]+/).map((s) => s.trim()).filter(Boolean);
      if (tokens.some((t) => t.length < 2)) {
        errors.push(`第 ${lineNo} 行无法识别班级和姓名（需要包含「班」或用冒号分隔）：${rawLine.trim()}`);
        return;
      }
    }

    const name = normalizeClassName(left);
    if (!name) {
      errors.push(`第 ${lineNo} 行缺少班级名称`);
      return;
    }

    const names = rest
      .split(/[、，,；;\/／\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let entry = map.get(name);
    if (!entry) {
      entry = { students: [], declaredSum: 0, hasDeclared: false, dups: [] };
      map.set(name, entry);
      order.push(name);
    }
    for (const n of names) {
      if (entry.students.includes(n)) {
        if (!entry.dups.includes(n)) entry.dups.push(n);
      } else {
        entry.students.push(n);
      }
    }
    if (declared !== null) {
      entry.declaredSum += declared;
      entry.hasDeclared = true;
    }
  });

  const classes: ParsedClass[] = order.map((name) => {
    const e = map.get(name)!;
    if (e.dups.length) warnings.push(`${name} 有重复姓名，已合并：${e.dups.join('、')}`);
    if (!e.students.length) warnings.push(`${name} 没有列出姓名`);
    if (e.hasDeclared && e.declaredSum !== e.students.length) {
      warnings.push(`${name} 原文写合计 ${e.declaredSum} 人，实际列出 ${e.students.length} 个姓名（页面按实际列出的姓名人数显示）`);
    }
    return { name, students: e.students, declared: e.hasDeclared ? e.declaredSum : null };
  });

  if (!classes.length && !errors.length) {
    errors.push('没有识别到任何班级，请粘贴名单，例如“高一（1）班：薛平、陈丽”或“高一七班 夏琳奇”');
  }
  return { classes, errors, warnings };
}

export function toPasteText(classes: { name: string; students: string[] }[]): string {
  return classes
    .map((c) => `${c.name} 合计（${c.students.length}）人：${c.students.join('、')}`)
    .join('\n');
}
