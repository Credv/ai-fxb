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
            信考单项选择题 42 套，每套 40 题、每题 2 分；信考python训练六套：程序设计1python 程序填空与改错 42 题，
            程序设计2python 条件判断 42 题，程序设计3python 综合操作 42 套，Python 专项训练（一）选择 20 题、程序 6 题，
            Python 运算符专项训练选择 30 题、程序 4 题，单项选择训练 39 题；模拟试卷十套，每套第一部分基础理论 40 题，
            第二部分操作技能 6 题，其中程序设计 3 题、电子表格操作 2 题、网络参数设置 1 题。
            理论题与程序题当场给分，表格题随卷附素材，完成后截图记入答卷。选择一份开始。
          </p>
          <p className="muted" style={{ marginTop: 10 }}>
            本卷为模拟练习卷，不等同于正式考试试题；正式考试为全省统一机房环境，软件版本以考点当场为准。
          </p>
          <div className="print-entries">
            <div className="print-entries-title">统一考试 · 教师端</div>
            <div className="btn-row" style={{ alignItems: 'center' }}>
              <FormalJoin />
              <a className="btn btn--sm" href="#/teacher" title="名单、题库、组卷、考试与统计">
                教师端入口
              </a>
            </div>
          </div>
          <div className="print-entries">
            <div className="print-entries-title">打印复习资料</div>
            <div className="btn-row">
              <a className="btn btn--sm" href="#/print" title="选择并打印任意一份完整试卷">
                打印完整试卷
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

/** 统一考试入口：老师发的是完整链接时直接点链接即可；这里也支持手输考试码，并列出本机考过的场次的 */
function FormalJoin() {
  const [code, setCode] = useState('');
  const mine = (() => {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (k.startsWith('exam-formal-session-v1:') && !k.includes(':draft')) out.push(k.slice('exam-formal-session-v1:'.length));
    }
    return out;
  })();
  return (
    <>
      <input
        className="tt"
        style={{ width: 200, fontSize: 12.8, padding: '6px 10px' }}
        placeholder="考试码（老师发链接末尾那串）"
        value={code}
        onChange={(e) => setCode(e.target.value.trim())}
        onKeyDown={(e) => { if (e.key === 'Enter' && code) go('#/formal/' + code); }}
      />
      <button className="btn btn--sm" disabled={!code} onClick={() => go('#/formal/' + code)}>进入考试</button>
      {mine.map((id) => (
        <a key={id} className="btn btn--sm btn--ghost" href={`#/formal/${id}`} title={`本机记录：${id}`}>
          我参加过的考试
        </a>
      ))}
    </>
  );
}
