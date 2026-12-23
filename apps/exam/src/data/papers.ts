// 十份模拟卷、六份专项训练与 42 套信考单项选择题训练在这里按 tab 分组。用 .ts 而不是 .json：tsc 会强制每一道选择题都有 answer 与 explain、
// 每个操作题都有素材与解析，缺一项就构建失败，不需要另外写脚本去数。
import type { Paper } from '../lib/types';
import { PAPER1 } from './paper1';
import { PAPER2 } from './paper2';
import { PAPER3 } from './paper3';
import { PAPER4 } from './paper4';
import { PAPER5 } from './paper5';
import { PAPER6 } from './paper6';
import { PAPER7 } from './paper7';
import { PAPER8 } from './paper8';
import { PAPER9 } from './paper9';
import { PAPER10 } from './paper10';
import { PY_DRILL } from './pyDrill';
import { PY_OPS } from './pyOps';
import { CHOICE_DRILL } from './drillChoice';
import { FILL_DRILL } from './drillFill';
import { COND_DRILL } from './drillCond';
import { STEPS_DRILL } from './drillSteps';
import { XINKAO_PAPERS } from './xinkao';

export type PaperGroup = {
  id: string;
  label: string;
  blurb: string;
  papers: Paper[];
};

export const PAPER_GROUPS: PaperGroup[] = [
  {
    id: 'mock',
    label: '模拟试卷',
    blurb: '十套完整模拟卷：第一部分基础理论 40 题，第二部分操作技能 6 题，按合格性考试卷面规格编制。',
    papers: [PAPER1, PAPER2, PAPER3, PAPER4, PAPER5, PAPER6, PAPER7, PAPER8, PAPER9, PAPER10]
  },
  {
    id: 'drill',
    label: '专项训练',
    blurb: '六套专项训练：Python 程序、运算符、单项选择、填空改错、条件判断与综合操作，哪里薄弱练哪里。',
    papers: [PY_DRILL, PY_OPS, CHOICE_DRILL, FILL_DRILL, COND_DRILL, STEPS_DRILL]
  },
  {
    id: 'xinkao',
    label: '信考单项选择题（42套）',
    blurb: '信考单项选择题专项训练 42 套，每套 40 题、每题 2 分。作答时可逐题查看答案与解析，交卷后当场判分并逐题讲评。',
    papers: XINKAO_PAPERS
  }
];

export const PAPERS: Paper[] = PAPER_GROUPS.flatMap((g) => g.papers);
