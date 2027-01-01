/* 教师端 · 成绩统计：总览 KPI + 分段，班级/年段/学生/题目/考点五类报表，CSV 导出与单人逐题明细。 */
import { useCallback, useEffect, useState } from 'react';
import { adminApi, hhmmss, type Overview, type GroupStat, type StudentStat, type QuestionStat, type TopicStat } from '../../lib/formalApi';

type Seg = 'classes' | 'grades' | 'students' | 'questions' | 'topics';
type Detail = Awaited<ReturnType<typeof adminApi.stats.student>>;
const LETTER = (i: number | null | undefined) => (i === null || i === undefined ? '—' : String.fromCharCode(65 + i));

export default function StatsTab({ tok }: { tok: string }) {
  const [exams, setExams] = useState<{ id: string; name: string; status: string }[]>([]);
  const [examId, setExamId] = useState('');
  const [seg, setSeg] = useState<Seg>('classes');
  const [ov, setOv] = useState<Overview | null>(null);
  const [groups, setGroups] = useState<GroupStat[]>([]);
  const [students, setStudents] = useState<StudentStat[]>([]);
  const [qStat, setQStat] = useState<{ letters: string[]; items: QuestionStat[] } | null>(null);
  const [topics, setTopics] = useState<TopicStat[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    void adminApi.exams.list(tok).then((d) => {
      const open = d.items.filter((e) => e.status !== 'draft');
      setExams(open.map((e) => ({ id: e.id, name: e.name, status: e.status })));
      setExamId((cur) => cur || open[0]?.id || '');
    }, (e) => setMsg('考试列表加载失败：' + (e as Error).message));
  }, [tok]);

  const reload = useCallback(() => {
    if (!examId) return;
    setDetail(null);
    void Promise.all([
      adminApi.stats.overview(tok, examId),
      seg === 'classes' || seg === 'grades' ? adminApi.stats[seg](tok, examId) : Promise.resolve(null),
      seg === 'students' ? adminApi.stats.students(tok, examId) : Promise.resolve(null),
      seg === 'questions' ? adminApi.stats.questions(tok, examId) : Promise.resolve(null),
      seg === 'topics' ? adminApi.stats.topics(tok, examId) : Promise.resolve(null)
    ]).then(([o, g, s, q, t]) => {
      setOv(o);
      if (g) setGroups(g.groups);
      if (s) setStudents(s.items);
      if (q) setQStat(q);
      if (t) setTopics(t.items);
    }, (e) => setMsg('统计加载失败：' + (e as Error).message));
  }, [tok, examId, seg]);
  useEffect(reload, [reload]);

  if (!exams.length) {
    return <div className="tch-panel"><h3>成绩统计</h3><p className="muted">{msg || '还没有已发布的考试：发布考试并有人作答后，这里才会出统计。'}</p></div>;
  }

  return (
    <>
      <div className="tch-panel">
        <div className="tch-tools">
          <select className="tt" value={examId} onChange={(e) => setExamId(e.target.value)}>
            {exams.map((e) => <option key={e.id} value={e.id}>{e.name}（{e.status === 'ongoing' ? '进行中' : e.status === 'ended' ? '已结束' : '已公布'}）</option>)}
          </select>
          <button className="btn btn--sm" onClick={reload}>刷新</button>
          {(['students', 'classes', 'grades', 'questions', 'topics'] as const).map((t) => (
            <button key={t} className="btn btn--sm btn--ghost" onClick={() => void adminApi.downloadCsv(tok, examId, t)}>导出{({ students: '成绩单', classes: '班级', grades: '年段', questions: '题目', topics: '考点' } as Record<string, string>)[t]}CSV</button>
          ))}
        </div>
        {msg ? <div className="fm-note">{msg}</div> : null}
        {ov ? (
          <>
            <div className="kpi-row">
              <div className="kpi"><dt>应考/实考</dt><dd>{ov.submitted}/{ov.expected}</dd></div>
              <div className="kpi"><dt>进行中/缺考</dt><dd>{ov.doing}/{ov.absent}</dd></div>
              <div className="kpi"><dt>平均分</dt><dd>{ov.avg}<small style={{ fontSize: 12 }}>/{ov.exam.fullMark}</small></dd></div>
              <div className="kpi"><dt>最高/最低</dt><dd>{ov.max}/{ov.min}</dd></div>
              <div className="kpi"><dt>及格率（线 {ov.exam.passScore}）</dt><dd>{ov.passRate}%</dd></div>
              <div className="kpi"><dt>参考率</dt><dd>{ov.attendRate}%</dd></div>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              分段：{ov.bands.map((b) => `${b.label} ${b.n} 人`).join(' · ')}（按已交卷 {ov.submitted} 人计；及格线改动即时重算，无需重新判分）
            </p>
          </>
        ) : <p className="muted"><span className="spin" /> 正在加载统计…</p>}
      </div>

      <div className="tch-seg">
        {([['classes', '班级'], ['grades', '年段'], ['students', '学生'], ['questions', '题目'], ['topics', '考点']] as [Seg, string][]).map(([k, label]) => (
          <button key={k} className={seg === k ? 'on' : ''} onClick={() => setSeg(k)}>{label}</button>
        ))}
      </div>

      <div className="tch-panel">
        {seg === 'classes' || seg === 'grades' ? (
          <table className="ft">
            <thead><tr><th>{seg === 'classes' ? '班级' : '年段'}</th><th className="num">实考</th><th className="num">平均</th><th className="num">最高</th><th className="num">最低</th><th className="num">及格率</th><th>薄弱考点（得分率）</th></tr></thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.name}>
                  <td>{g.name}</td>
                  <td className="num">{g.count}</td>
                  <td className="num">{g.avg}</td>
                  <td className="num">{g.max}</td>
                  <td className="num">{g.min}</td>
                  <td className="num">{g.passRate}%</td>
                  <td className="muted">{g.weakTopics.map((w) => `${w.topic} ${w.rate}%`).join('、') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {seg === 'students' ? (
          <table className="ft">
            <thead><tr><th>姓名</th><th>身份标识</th><th>班级</th><th>状态</th><th className="num">得分</th><th className="num">用时</th><th>交卷时间</th><th>及格</th><th>操作</th></tr></thead>
            <tbody>
              {students.map((s) => (
                <tr key={s.identity}>
                  <td>{s.name}</td>
                  <td className="num">{s.identity}</td>
                  <td>{s.class_name}</td>
                  <td>
                    {s.status === 'submitted' ? <span className="badge badge--ok">已交卷</span>
                      : s.status === 'doing' ? <span className="badge badge--warn">进行中</span>
                        : <span className="badge">缺考</span>}
                  </td>
                  <td className="num">{s.got ?? '—'}/{s.full_mark}</td>
                  <td className="num">{s.elapsed ? hhmmss(s.elapsed) : ''}</td>
                  <td className="muted">{s.submitted_at || ''}</td>
                  <td>{s.passed === true ? <span style={{ color: 'var(--ok)' }}>是</span> : s.passed === false ? <span style={{ color: 'var(--bad)' }}>否</span> : ''}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {s.attemptId ? (
                      <>
                        <button className="btn btn--sm btn--ghost" onClick={() => void adminApi.stats.student(tok, examId, s.attemptId!).then(setDetail, (e) => setMsg((e as Error).message))}>逐题</button>
                        <button className="btn btn--sm btn--ghost" onClick={() => void adminApi.downloadCsv(tok, examId, 'attempt', { attempt_id: s.attemptId! })}>CSV</button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {seg === 'questions' && qStat ? (
          <table className="ft">
            <thead><tr><th style={{ width: 40 }}>题号</th><th>题干</th><th style={{ width: 90 }}>考点</th><th className="num">得分率</th><th className="num">对</th><th className="num">错</th><th className="num">未答</th><th style={{ width: 190 }}>选项分布</th></tr></thead>
            <tbody>
              {qStat.items.map((it) => (
                <tr key={it.number}>
                  <td className="num">{it.number}</td>
                  <td className="ft-sticky-col">{it.stemPreview}</td>
                  <td>{it.topic}</td>
                  <td className="num" style={{ color: it.scoreRate < 60 ? 'var(--bad)' : undefined }}>{it.scoreRate}%</td>
                  <td className="num">{it.correct}</td>
                  <td className="num">{it.wrong}</td>
                  <td className="num">{it.blank}</td>
                  <td className="num">{it.options.map((o) => (o.correct ? <b key={o.letter} style={{ color: 'var(--ok)' }}>{o.letter} {o.n}</b> : <span key={o.letter} className="muted" style={{ marginRight: 6 }}>{o.letter} {o.n}</span>))}<span className="muted"> 未答 {it.blankPct}%</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}

        {seg === 'topics' ? (
          <table className="ft">
            <thead><tr><th>考点</th><th className="num">题数</th><th className="num">得分/满分</th><th className="num">得分率</th></tr></thead>
            <tbody>
              {topics.map((t) => (
                <tr key={t.topic}>
                  <td>{t.topic}</td>
                  <td className="num">{t.questions}</td>
                  <td className="num">{t.sum}/{t.full}</td>
                  <td className="num" style={{ color: t.scoreRate < 60 ? 'var(--bad)' : undefined }}>{t.scoreRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>

      {detail ? (
        <div className="mask" onClick={() => setDetail(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 720, width: '94%', maxHeight: '86vh', overflow: 'auto' }}>
            <h3>{detail.attempt.name}（{detail.attempt.identity}） · {detail.attempt.got}/{detail.attempt.full_mark} 分
              <span className="muted" style={{ fontWeight: 400, marginLeft: 8 }}>{detail.passed ? '及格' : '未达及格线 ' + detail.passScore} · 用时 {hhmmss(detail.attempt.elapsed)}</span>
            </h3>
            <table className="ft">
              <thead><tr><th>题号</th><th>题干</th><th className="num">你的</th><th className="num">正确</th><th className="num">得分</th></tr></thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.number}>
                    <td className="num">{it.number}</td>
                    <td className="ft-sticky-col">{it.stem}</td>
                    <td className="num">{LETTER(it.pick)}</td>
                    <td className="num" style={{ color: 'var(--ok)' }}>{LETTER(it.correct_index)}</td>
                    <td className="num">{it.score}/{it.full}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="btn-row" style={{ marginTop: 10 }}>
              <button className="btn btn--sm" onClick={() => void adminApi.downloadCsv(tok, examId, 'attempt', { attempt_id: detail.attempt.id })}>导出该生逐题 CSV</button>
              <button className="btn btn--sm btn--ghost" onClick={() => setDetail(null)}>关闭</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
