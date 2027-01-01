/* 统一考试 · 成绩页：#/formal/:examId/result。服务端成绩单：总分 + 逐题对错；公布解析后可见答案与讲解。 */
import { useEffect, useState } from 'react';
import { go } from '../App';
import { studentApi, loadSession, hhmmss, type MeResult } from '../lib/formalApi';
import '../styles/formal.css';

const LETTER = (i: number | null | undefined) => (i === null || i === undefined ? '—' : String.fromCharCode(65 + i));

export default function FormalResult({ examId }: { examId: string }) {
  const [me, setMe] = useState<MeResult | null>(null);
  const [errText, setErrText] = useState('');

  useEffect(() => {
    const ses = loadSession(examId);
    if (!ses?.token) {
      go(`#/formal/${examId}`);
      return;
    }
    let alive = true;
    void studentApi.me(examId, ses.token).then(
      (d) => alive && setMe(d),
      (e) => alive && setErrText(String((e as Error).message || e))
    );
    return () => { alive = false; };
  }, [examId]);

  if (!me) {
    return (
      <main className="sheet"><div className="page"><div className="section-pad">
        {errText ? <span className="fm-bad">{errText}</span> : <><span className="spin" /> 正在载入成绩…</>}
      </div></div></main>
    );
  }

  if (me.status === 'doing') {
    return (
      <main className="sheet"><div className="page"><div className="cover">
        <h2>本场考试尚未交卷</h2>
        <p className="cover-sub">你的作答仍在计时中，离开答题页不会顺延时间。</p>
        <div className="btn-row" style={{ marginTop: 16 }}>
          <button className="btn btn--primary" onClick={() => go(`#/formal/${examId}/exam`)}>继续作答</button>
          <a className="btn btn--ghost" href={`#/formal/${examId}`}>返回考试入口</a>
        </div>
      </div></div></main>
    );
  }

  const wrongCount = me.items.filter((i) => i.state !== 'correct').length;
  return (
    <main className="sheet">
      <div className="page">
        <div className="fm-result-card">
          <div className="cover-kicker">{me.name} · {me.class_name || '未分班'} · 成绩</div>
          <div className="fm-result-score">
            {me.got}
            <small> / {me.fullMark} 分</small>
          </div>
          <p style={{ margin: '6px 0 0' }}>
            {me.passed === true ? <span className="badge badge--ok">及格（及格线 {me.passScore} 分）</span>
              : me.passed === false ? <span className="badge badge--bad">未达及格线 {me.passScore} 分</span>
                : null}
            <span className="muted" style={{ marginLeft: 10 }}>
              用时 {hhmmss(me.elapsed)} · 交卷时间 {me.submittedAt}（北京时间）
            </span>
          </p>
          {!me.released && (
            <div className="fm-note" style={{ marginTop: 12 }}>
              答案与解析尚未公布，现在只能看到每题对错；{me.examStatus === 'released' ? '' : '老师公布解析后回到本页即可查看。'}
            </div>
          )}
          {me.released && wrongCount > 0 && (
            <p className="muted" style={{ marginTop: 6 }}>错题 {wrongCount} 题，逐题讲解见下方。</p>
          )}
        </div>

        <div className="fm-detail">
          <h4>逐题结果</h4>
          <table className="ft">
            <thead>
              <tr><th>题号</th><th>考点</th><th className="num">得分/满分</th><th>你的选择</th>{me.released ? <th>正确答案</th> : null}<th>状态</th></tr>
            </thead>
            <tbody>
              {me.items.map((it) => (
                <tr key={it.number}>
                  <td className="num">{it.number}</td>
                  <td>{it.topic}</td>
                  <td className="num">{it.score}/{it.full}</td>
                  <td className="num">{LETTER(it.pick)}</td>
                  {me.released ? <td className="num" style={{ color: 'var(--ok)' }}>{LETTER(it.correct_index)}</td> : null}
                  <td>
                    {it.state === 'correct' ? <span className="badge badge--ok">对</span>
                      : it.state === 'wrong' ? <span className="badge badge--bad">错</span>
                        : <span className="badge">未答</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {me.released && (
          <div className="fm-detail">
            <h4>错题讲解</h4>
            {me.items.filter((i) => i.state !== 'correct').map((it) => (
              <section className="fm-q" key={it.number} style={{ padding: '12px 2px', borderBottom: '1px solid var(--line)' }}>
                <div className="fm-qhead">
                  <span className="fm-qno">{it.number}.</span>
                  <span className="fm-qscore">{it.score}/{it.full} 分</span>
                </div>
                {it.stem ? <p className="q-stem">{it.stem}</p> : null}
                {it.options ? (
                  <ul className="opts">
                    {it.options.map((op, i) => (
                      <li key={i} className={'opt' + (i === it.correct_index ? ' opt--right' : i === it.pick ? ' opt--miss' : '')}>
                        <span className="opt-key">{String.fromCharCode(65 + i)}</span>
                        <span>{op}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="muted" style={{ marginTop: 8 }}>
                  正确答案 {LETTER(it.correct_index)}；你的选择 {it.pick === null ? '未作答' : LETTER(it.pick)}。
                </p>
                {it.explain ? <p style={{ margin: '4px 0 0', fontSize: 13.5 }}>{it.explain}</p> : null}
              </section>
            ))}
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 14 }}>
          <a className="btn" href={`#/formal/${examId}`}>返回考试入口</a>
          <a className="btn btn--ghost" href="#/list">返回练习卷</a>
        </div>
      </div>
    </main>
  );
}
