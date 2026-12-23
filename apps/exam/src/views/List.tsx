import { useState } from 'react';
import { go } from '../App';
import { loadGrade, loadRecord, type Record0 } from '../lib/store';
import type { Grade } from '../lib/grade';
import { EXAM_NAME, type Paper } from '../lib/types';
import { paperScore } from '../lib/types';
import type { PaperGroup } from '../data/papers';

export default function ListView({ groups }: { groups: PaperGroup[] }) {
  const [active, setActive] = useState(groups[0]?.id ?? '');
  const current = groups.find((g) => g.id === active) ?? groups[0];

  return (
    <main className="sheet">
      <div className="page">
        <div className="cover">
          <div className="cover-kicker">普通高中学业水平合格性考试 · 信息技术</div>
          <h2>{EXAM_NAME}</h2>
          <p className="cover-sub">
            十套模拟卷按合格性考试的卷面规格编制：第一部分基础理论 40 题，第二部分操作技能 6 题；
            另有六套专项训练：Python 专项训练（一）打基础（选择 20 题、程序 6 题），Python 运算符专项训练专练运算符（选择 30 题、程序 4 题），
            单项选择训练 39 题，Python 填空改错 11 题，Python 条件判断 10 题，Python 综合操作 42 套。
            新增信考单项选择题专项训练 42 套，每套 40 题，作答时可逐题查看答案与解析。
            理论题与程序题当场给分，表格题随卷附素材，完成后截图记入答卷。选择一份开始。
          </p>
          <p className="muted" style={{ marginTop: 10 }}>
            本卷为模拟练习卷，不等同于正式考试试题；正式考试为全省统一机房环境，软件版本以考点当场为准。
          </p>
          <div className="print-entries">
            <div className="print-entries-title">打印复习资料</div>
            <div className="btn-row">
              <a className="btn btn--sm" href="#/print" title="选择并打印任意一份完整试卷">
                打印完整试卷
              </a>
              <a className="btn btn--sm" href="#/print/knowledge">
                打印知识点
              </a>
              <a className="btn btn--sm" href="#/print/knowledge-review">
                打印考前速记
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="page">
        <div className="paper-tabs" role="tablist" aria-label="试卷分类">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              role="tab"
              id={`paper-tab-${g.id}`}
              aria-selected={g.id === current.id}
              aria-controls="paper-tab-panel"
              className={'paper-tab' + (g.id === current.id ? ' paper-tab--on' : '')}
              onClick={() => setActive(g.id)}
            >
              {g.label}
              <em>{g.papers.length}</em>
            </button>
          ))}
        </div>
        <div className="paper-tab-note">{current.blurb}</div>
        <div className="paper-list" id="paper-tab-panel" role="tabpanel" aria-labelledby={`paper-tab-${current.id}`}>
          {current.papers.map((p) => (
            <PaperCard key={p.id} paper={p} />
          ))}
        </div>
      </div>
    </main>
  );
}

function PaperCard({ paper }: { paper: Paper }) {
  const rec: Record0 | null = loadRecord(paper.id);
  const score = paperScore(paper);
  const g = rec?.submittedAt ? loadGrade<Grade>(paper.id) : null;

  let status = <span className="muted">尚未作答</span>;
  if (rec?.submittedAt) {
    status = (
      <span className="pc-done">
        已交卷{g ? `　当场评定 ${g.got} / ${score.total} 分` : ''}
      </span>
    );
  } else if (rec && answeredSome(rec)) {
    status = <span className="pc-done">作答中</span>;
  }

  return (
    <article className="paper-card-shell">
      <button
        className="paper-card"
        onClick={() => go(`#/${rec?.submittedAt ? 'result' : rec && answeredSome(rec) ? 'exam' : 'cover'}/${paper.id}`)}
      >
        <h3>{paper.name}</h3>
        <p>{paper.subtitle}</p>
        <div className="pc-meta">
          <em>满分 {score.total} 分</em>
          <em>
            理论 {score.theory} 分{score.practice > 0 ? ` · 操作 ${score.practice} 分` : ''}
          </em>
          <em>{paper.minutes} 分钟</em>
        </div>
        <div style={{ marginTop: 10 }}>{status}</div>
      </button>
      <div className="paper-card-print">
        <a className="btn btn--sm btn--ghost" href={`#/print/${paper.id}`}>
          打印完整试卷
        </a>
      </div>
    </article>
  );
}

function answeredSome(r: Record0): boolean {
  return Object.values(r.answers).some(
    (a) =>
      (a.pick !== undefined && a.pick >= 0) ||
      (a.code && a.code.trim()) ||
      (a.shots && a.shots.length) ||
      (a.note && a.note.trim()) ||
      (a.values && Object.values(a.values).some((v) => v.trim()))
  );
}
