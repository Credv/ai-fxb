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

export function normalizeClassName(raw: string): string {
  return raw
    .replace(/\(/g, '（')
    .replace(/\)/g, '）')
    .replace(/\s+/g, '');
}

/* 解析从 9 点通知里直接粘贴的迟到名单。每行一个班,容忍:
 *   - 已有的 "合计（N）人" / "合计(N)人" 片段(会被剥离,人数按实际列出的姓名重新计算)
 *   - 全角/半角冒号、顿号/逗号/空格分隔姓名、标题行 "今日迟到名单："、列表前缀 "-"
 * 原文合计人数与实际姓名数不一致时只给警告,不替用户改数据。
 */
export function parseList(text: string): ParseResult {
  const classes: ParsedClass[] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  text.split(/\r?\n/).forEach((rawLine, i) => {
    const lineNo = i + 1;
    const line = rawLine.trim().replace(/^[-*•]\s*/, '');
    if (!line) return;
    if (/^今日迟到名单[：:]?$/.test(line)) return;

    const m = /^(.+?)[：:](.*)$/.exec(line);
    if (!m) {
      errors.push(`第 ${lineNo} 行缺少冒号，无法区分班级和姓名：${line}`);
      return;
    }

    let left = m[1].trim();
    let declared: number | null = null;
    const dm = /合计\s*[（(]?\s*(\d+)\s*[）)]?\s*人?/.exec(left);
    if (dm) {
      declared = Number(dm[1]);
      left = left.replace(dm[0], '').trim();
    }

    const name = normalizeClassName(left);
    if (!name) {
      errors.push(`第 ${lineNo} 行缺少班级名称`);
      return;
    }

    const students = m[2]
      .split(/[、，,；;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (!students.length) warnings.push(`${name} 没有列出姓名`);
    if (declared !== null && declared !== students.length) {
      warnings.push(`${name} 原文写合计 ${declared} 人，实际列出 ${students.length} 个姓名（页面按实际列出的姓名人数显示）`);
    }
    classes.push({ name, students, declared });
  });

  if (!classes.length && !errors.length) {
    errors.push('没有识别到任何班级，请每行粘贴一个班，例如“高一（1）班：薛平、陈丽”');
  }
  return { classes, errors, warnings };
}

export function toPasteText(classes: { name: string; students: string[] }[]): string {
  return classes
    .map((c) => `${c.name} 合计（${c.students.length}）人：${c.students.join('、')}`)
    .join('\n');
}
