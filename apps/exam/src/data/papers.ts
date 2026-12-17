// 十份模拟卷加六份专项训练写在这里。用 .ts 而不是 .json：tsc 会强制每一道选择题都有 answer 与 explain、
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

export const PAPERS: Paper[] = [
  PAPER1,
  PAPER2,
  PAPER3,
  PAPER4,
  PAPER5,
  PAPER6,
  PAPER7,
  PAPER8,
  PAPER9,
  PAPER10,
  PY_DRILL,
  PY_OPS,
  CHOICE_DRILL,
  FILL_DRILL,
  COND_DRILL,
  STEPS_DRILL
];
