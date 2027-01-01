/* 统一考试 · 答题页：#/formal/:examId/exam。服务端控制时限，15 秒自动保存 + 本地草稿兜底，超时自动交卷。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { go } from '../App';
import {
  studentApi, loadSession, readCache, loadLocalDraft, saveLocalDraft, clearSession,
  type EnterOk
} from '../lib/formalApi';
import '../styles/formal.css';

type SaveState = { text: string; cls: string };
const SAVED: SaveState = { text: '已保存到服务端', cls: 'fm-save' };

export default function FormalExam({ examId }: { examId: string }) {
  const [data, setData] = useState<EnterOk | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [save, setSave] = useState<SaveState>(SAVED);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errText, setErrText] = useState('');

  const ses = loadSession(examId);
  const dirty = useRef(false);
  const latest = useRef<Record<string, number>>({});
  const done = useRef(false);
  const tokenRef = useRef(ses?.token || '');

  latest.current = answers;

  useEffect(() => {
    const cached = readCache(examId);
    if (!ses || !cached) {
      go(`#/formal/${examId}`);
      return;
    }
    tokenRef.current = ses.token;
    setData(cached);
    setAnswers({ ...cached.answers, ...loadLocalDraft(examId) });
    void studentApi.me(examId, ses.token).then(
      (me) => { if (me.status === 'submitted') go(`#/formal/${examId}/result`); },
      (e) => {
        if ((e as Error & { code?: string }).code === 'no-token' || (e as Error & { code?: string }).code === 'bad-token') {
          clearSession(examId);
          go(`#/formal/${examId}`);
        }
      }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examId]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const remainSec = ses ? Math.ceil((ses.deadlineMs - (nowMs + (ses.offsetMs || 0))) / 1000) : 0;

  const pushDraft = useCallback(async (keepalive = false) => {
    if (!dirty.current || done.current || !tokenRef.current) return;
    try {
      await studentApi.saveDraft(examId, tokenRef.current, latest.current, keepalive);
      dirty.current = false;
      setSave(SAVED);
    } catch (e) {
      const code = (e as Error & { code?: string }).code;
      if (code === 'submitted' || code === 'overtime') { void finish(true); return; }
      setSave({ text: '网络不佳，答案暂存本机', cls: 'fm-save fm-save--off' });
    }
  }, [examId]);

  // 每次改动即时写本机草稿：断网、崩溃后重进仍能看到最新作答
  useEffect(() => {
    if (data) saveLocalDraft(examId, answers);
  }, [answers, examId, data]);

  // 每 15 秒自动保存一次（仅在有改动时发请求）
  useEffect(() => {
    const t = setInterval(() => { void pushDraft(false); }, 15000);
    return () => clearInterval(t);
  }, [pushDraft]);

  // 切后台/关页时尽力补传（keepalive 让请求在页面卸载后仍能发出）
  useEffect(() => {
    const flush = () => { void pushDraft(true); };
    const onVis = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    window.addEventListener('offline', () => setSave({ text: '已断网，答案暂存本机', cls: 'fm-save fm-save--off' }));
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [pushDraft]);

  function pick(qid: string, idx: number) {
    if (done.current) return;
    setAnswers((a) => ({ ...a, [qid]: idx }));
    dirty.current = true;
    setSave({ text: '有改动，等待自动保存…', cls: 'fm-save fm-save--dirty' });
  }

  const finish = useCallback(async (auto: boolean) => {
    if (done.current) return;
    done.current = true;
    setSubmitting(true);
    setErrText('');
    try {
      await studentApi.submit(examId, tokenRef.current, latest.current);
      go(`#/formal/${examId}/result`);
    } catch (e) {
      const code = (e as Error & { code?: string }).code;
      if (code === 'submitted' || code === 'overtime') { go(`#/formal/${examId}/result`); return; }
      done.current = false;
      setSubmitting(false);
      setErrText(auto ? '自动交卷失败，请联网后手动交卷' : `交卷失败：${(e as Error).message || e}`);
    }
  }, [examId]);

  // 时间到：自动交卷
  useEffect(() => {
    if (data && remainSec <= 0) void finish(true);
  }, [remainSec, data, finish]);

  if (!data) {
    return (
      <main className="sheet"><div className="page"><div className="section-pad">
        <span className="spin" /> 正在载入试卷…
      </div></div></main>
    );
  }

  const total = data.questions.length;
  const answeredN = Object.keys(answers).length;
  const blanks = data.questions.filter((q) => answers[q.id] === undefined);
  const low = remainSec <= 300;

  return (
    <>
      <main className="sheet" style={{ paddingBottom: 120 }}>
        <div className="fm-strip">
          <span><b>{data.student.name}</b>（{data.student.class_name || '未分班'}）</span>
          <span className="fm-save">{total} 题 · 满分 {data.exam.fullMark} 分</span>
          <span className="spacer" />
          <span className={low ? 'clock clock--low' : 'clock'} title="剩余时间">
            {formatRemain(remainSec)}
          </span>
          <span className={save.cls}>{save.text}</span>
        </div>
        {remainSec <= 0 ? <div className="fm-note fm-bad">考试时间已到，正在按当前作答交卷…</div> : null}
        {errText ? <div className="fm-note fm-bad">{errText}</div> : null}

        <div className="page">
          {data.questions.map((q) => (
            <section className="fm-q" id={'fq-' + q.number} key={q.id}>
              <div className="fm-qhead">
                <span className="fm-qno">{q.number}.</span>
                <span className="q-kind">单选</span>
                <span className="fm-qscore">{q.score} 分</span>
              </div>
              <p className="q-stem">{q.stem}</p>
              <ul className="opts">
                {q.options.map((op, i) => (
                  <li
                    key={i}
                    className={'opt' + (answers[q.id] === i ? ' opt--on' : '')}
                    onClick={() => pick(q.id, i)}
                  >
                    <span className="opt-key">{String.fromCharCode(65 + i)}</span>
                    <span>{op}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div className="section-pad" style={{ paddingTop: 8 }}>
            <div className="btn-row">
              <button className="btn btn--primary" disabled={submitting || remainSec <= 0} onClick={() => setShowConfirm(true)}>
                交卷
              </button>
              <span className="muted">答完 {answeredN}/{total} 题；剩 {formatRemain(remainSec)}；交卷后不能再修改。</span>
            </div>
          </div>
        </div>
      </main>

      <div className="tray">
        <div className="tray-top">
          <div className="tray-stat">答题卡 <b>{answeredN}</b>/{total}</div>
          <div className="tray-actions">
            <button className="btn btn--sm btn--warn" disabled={submitting || remainSec <= 0} onClick={() => setShowConfirm(true)}>交卷</button>
          </div>
        </div>
        <div className="tray-nums">
          {data.questions.map((q) => (
            <a
              key={q.id}
              className={'cell' + (answers[q.id] !== undefined ? ' cell--done' : '')}
              href={'#fq-' + q.number}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('fq-' + q.number)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
            >
              {q.number}
            </a>
          ))}
        </div>
      </div>

      {showConfirm && (
        <div className="mask" onClick={() => setShowConfirm(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>确认交卷？</h3>
            {blanks.length > 0 ? (
              <p>还有 <b>{blanks.length}</b> 题未作答：第 {blanks.map((q) => q.number).join('、')} 题。未作答按 0 分计。</p>
            ) : (
              <p>全部 {total} 题已作答。</p>
            )}
            <p className="muted">交卷后本设备不能再修改，成绩当场可见。</p>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn btn--primary" disabled={submitting} onClick={() => { setShowConfirm(false); void finish(false); }}>
                {submitting ? '正在交卷…' : '确认交卷'}
              </button>
              <button className="btn" onClick={() => setShowConfirm(false)}>继续检查</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function formatRemain(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h > 0 ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
