import type { Paper, SingleChoice } from '../lib/types';
import { XK_SET01 } from './xinkao/set01';
import { XK_SET02 } from './xinkao/set02';
import { XK_SET03 } from './xinkao/set03';
import { XK_SET04 } from './xinkao/set04';
import { XK_SET05 } from './xinkao/set05';
import { XK_SET06 } from './xinkao/set06';
import { XK_SET07 } from './xinkao/set07';
import { XK_SET08 } from './xinkao/set08';
import { XK_SET09 } from './xinkao/set09';
import { XK_SET10 } from './xinkao/set10';
import { XK_SET11 } from './xinkao/set11';
import { XK_SET12 } from './xinkao/set12';
import { XK_SET13 } from './xinkao/set13';
import { XK_SET14 } from './xinkao/set14';
import { XK_SET15 } from './xinkao/set15';
import { XK_SET16 } from './xinkao/set16';
import { XK_SET17 } from './xinkao/set17';
import { XK_SET18 } from './xinkao/set18';
import { XK_SET19 } from './xinkao/set19';
import { XK_SET20 } from './xinkao/set20';
import { XK_SET21 } from './xinkao/set21';
import { XK_SET22 } from './xinkao/set22';
import { XK_SET23 } from './xinkao/set23';
import { XK_SET24 } from './xinkao/set24';
import { XK_SET25 } from './xinkao/set25';
import { XK_SET26 } from './xinkao/set26';
import { XK_SET27 } from './xinkao/set27';
import { XK_SET28 } from './xinkao/set28';
import { XK_SET29 } from './xinkao/set29';
import { XK_SET30 } from './xinkao/set30';
import { XK_SET31 } from './xinkao/set31';
import { XK_SET32 } from './xinkao/set32';
import { XK_SET33 } from './xinkao/set33';
import { XK_SET34 } from './xinkao/set34';
import { XK_SET35 } from './xinkao/set35';
import { XK_SET36 } from './xinkao/set36';
import { XK_SET37 } from './xinkao/set37';
import { XK_SET38 } from './xinkao/set38';
import { XK_SET39 } from './xinkao/set39';
import { XK_SET40 } from './xinkao/set40';
import { XK_SET41 } from './xinkao/set41';
import { XK_SET42 } from './xinkao/set42';

// 信考单项选择题专项训练 42 套，每套 40 题、每题 2 分。题目与答案来自《信考单项选择题专项训练（42套·含答案）》，
// 文档只有参考答案，逐题解析另行撰写；原文档图形缺失的题目在题面与选项中注明「原图略」。
// 本组卷允许作答时逐题查看答案与解析（allowReveal），并照常交卷判分。

const SETS: { no: number; questions: SingleChoice[] }[] = [
  { no: 1, questions: XK_SET01 },
  { no: 2, questions: XK_SET02 },
  { no: 3, questions: XK_SET03 },
  { no: 4, questions: XK_SET04 },
  { no: 5, questions: XK_SET05 },
  { no: 6, questions: XK_SET06 },
  { no: 7, questions: XK_SET07 },
  { no: 8, questions: XK_SET08 },
  { no: 9, questions: XK_SET09 },
  { no: 10, questions: XK_SET10 },
  { no: 11, questions: XK_SET11 },
  { no: 12, questions: XK_SET12 },
  { no: 13, questions: XK_SET13 },
  { no: 14, questions: XK_SET14 },
  { no: 15, questions: XK_SET15 },
  { no: 16, questions: XK_SET16 },
  { no: 17, questions: XK_SET17 },
  { no: 18, questions: XK_SET18 },
  { no: 19, questions: XK_SET19 },
  { no: 20, questions: XK_SET20 },
  { no: 21, questions: XK_SET21 },
  { no: 22, questions: XK_SET22 },
  { no: 23, questions: XK_SET23 },
  { no: 24, questions: XK_SET24 },
  { no: 25, questions: XK_SET25 },
  { no: 26, questions: XK_SET26 },
  { no: 27, questions: XK_SET27 },
  { no: 28, questions: XK_SET28 },
  { no: 29, questions: XK_SET29 },
  { no: 30, questions: XK_SET30 },
  { no: 31, questions: XK_SET31 },
  { no: 32, questions: XK_SET32 },
  { no: 33, questions: XK_SET33 },
  { no: 34, questions: XK_SET34 },
  { no: 35, questions: XK_SET35 },
  { no: 36, questions: XK_SET36 },
  { no: 37, questions: XK_SET37 },
  { no: 38, questions: XK_SET38 },
  { no: 39, questions: XK_SET39 },
  { no: 40, questions: XK_SET40 },
  { no: 41, questions: XK_SET41 },
  { no: 42, questions: XK_SET42 }
];

function makePaper(no: number, questions: SingleChoice[]): Paper {
  const label = `第${no}套`;
  return {
    id: 'xk-' + String(no).padStart(2, '0'),
    name: `信考单项选择题专项训练（${label}）`,
    subtitle: `信考单项选择题专项训练 ${label} · ${questions.length} 题 · 作答时可逐题查看答案与解析`,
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
