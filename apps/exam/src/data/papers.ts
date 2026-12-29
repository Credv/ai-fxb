// 42 套信考单项选择题、五套 python 训练加一份单项选择、十套模拟卷在这里按 tab 分组，顺序就是首页顺序。
// 用 .ts 而不是 .json：tsc 会强制每一道选择题都有 answer 与 explain、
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
    id: 'xinkao',
    label: '信考单项选择题',
    blurb: '信考单项选择题 42 套，每套 40 题、每题 2 分，共 1680 题。作答时可逐题看答案与解析，交卷后当场判分。',
    papers: XINKAO_PAPERS
  },
  {
    id: 'python',
    label: '信考python训练',
    blurb: '六套：程序设计1python 程序填空与改错 42 题，程序设计2python 条件判断 42 题，程序设计3python 综合操作 42 套，Python 专项训练（一）选择 20 题、程序 6 题，Python 运算符专项训练选择 30 题、程序 4 题，单项选择训练 39 题。',
    papers: [FILL_DRILL, COND_DRILL, STEPS_DRILL, PY_DRILL, PY_OPS, CHOICE_DRILL]
  },
  {
    id: 'mock',
    label: '模拟试卷',
    blurb: '十套完整模拟卷：第一部分基础理论 40 题，第二部分操作技能 6 题，按合格性考试卷面规格编制。',
    papers: [PAPER1, PAPER2, PAPER3, PAPER4, PAPER5, PAPER6, PAPER7, PAPER8, PAPER9, PAPER10]
  }
];

export const PAPERS: Paper[] = PAPER_GROUPS.flatMap((g) => g.papers);
