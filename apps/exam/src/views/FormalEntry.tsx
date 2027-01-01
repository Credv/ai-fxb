/* 统一考试 · 学生入口：#/formal/:examId。身份校验 → 考试须知 → 开始考试；同设备可续答。 */
import { useEffect, useState } from 'react';
import { go } from '../App';
import {
  studentApi, loadSession, saveSession, clearSession, cacheQuestions, readCache,
  type PublicInfo, type EnterOk
} from '../lib/formalApi';
import '../styles/formal.css';

const NOTICES = [
  '本卷为统一组织的正式考试：题目、判分、交卷时限都由服务端统一控制，全程单机作答一份试卷。',
  '开考后倒计时开始，时间到自动交卷；到点未交的答卷按最后一次自动保存的内容收卷。',
  '答题过程中每 15 秒自动保存一次；断网、刷新、误关页面后在同一台设备重新进入本链接可继续作答（换设备不能续答）。',
  '答案与解析要等老师公布后才可见，交卷后当场只出总分与逐题对错。',
  '学考身份标识与考试口令由任课老师下发，冒名作答按违纪处理。'
];

export default function FormalEntry({ examId }: { examId: string }) {
  const [info, setInfo] = useState<PublicInfo | null>(null);
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errText, setErrText] = useState('');
  const [showNotice, setShowNotice] = useState(false);
  const [resumable, setResumable] = useState<{ attemptId: string; deadlineAt?: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void studentApi.public(examId).then(
      (d) => alive && setInfo(d),
      (e) => alive && setErrText(String(e.message || e))
    );
    const ses = loadSession(examId);
    if (ses) {
      void studentApi.me(examId, ses.token).then(
        (me) => {
          if (!alive) return;
          if (me.status === 'submitted') go(`#/formal/${examId}/result`);
          else if (readCache(examId)) setResumable({ attemptId: ses.attemptId });
        },
        () => { /* 会话失效则忽略，走正常进入 */ }
      );
    }
    return () => { alive = false; };
  }, [examId]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setErrText('');
    try {
      const r = await studentApi.enter(examId, identity.trim(), password);
      if ('already' in r) {
        saveSession(examId, { token: loadSession(examId)?.token || '', attemptId: r.attemptId, deadlineMs: 0, offsetMs: 0 });
        go(`#/formal/${examId}/result`);
        return;
      }
      const e = r as EnterOk;
      const offsetMs = Date.parse(e.serverNow.replace(' ', 'T') + '+08:00') - Date.now();
      saveSession(examId, { token: e.token, attemptId: e.attemptId, deadlineMs: e.deadlineMs, offsetMs });
      cacheQuestions(examId, e);
      go(`#/formal/${examId}/exam`);
    } catch (e) {
      setErrText(String((e as Error).message || e));
    } finally {
      setBusy(false);
    }
  }

  if (!info) {
    return (
      <main className="sheet">
        <div className="page"><div className="cover">
          <h2>统一考试</h2>
          {errText ? <p className="fm-bad">{errText}</p> : <p className="muted"><span className="spin" /> 正在加载考试信息</p>}
          <div className="btn-row" style={{ marginTop: 14 }}><a className="btn btn--sm" href="#/list">返回练习卷</a></div>
        </div></div>
      </main>
    );
  }

  const notOpen = info.status !== 'ongoing';
  return (
    <main className="sheet">
      <div className="page">
        <div className="cover">
          <div className="cover-kicker">统一考试 · 信息技术学业水平</div>
          <h2>{info.name}</h2>
          <p className="cover-sub">
            {info.questionCount} 题 · 满分 {info.fullMark} 分 · 限时 {info.durationMin} 分钟 · 考试时间 {info.startAt} ~ {info.endAt}（北京时间）
          </p>

          {notOpen && (
            <div className="fm-note">
              本场考试当前状态：{info.status === 'draft' ? '尚未发布' : info.status === 'ended' ? '已结束' : '已公布解析'}。
              {info.status !== 'draft' ? '已交卷的同学可直接查看成绩。' : ''}
            </div>
          )}

          {!showNotice ? (
            <>
              <div className="field-grid" style={{ marginTop: 20 }}>
                <div>
                  <label className="fl" htmlFor="fm-id">学考身份标识<span className="req">*</span></label>
                  <input id="fm-id" className="tt" value={identity} onChange={(e) => setIdentity(e.target.value)} placeholder="按老师下发的身份标识填写" autoComplete="off" />
                </div>
                {info.hasPassword && (
                  <div>
                    <label className="fl" htmlFor="fm-pw">考试口令<span className="req">*</span></label>
                    <input id="fm-pw" className="tt" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="考试口令" autoComplete="off" />
                  </div>
                )}
              </div>
              {resumable ? (
                <div className="fm-ok" style={{ marginTop: 10 }}>检测到这台设备上已有本场进行中的作答，点「开始考试 / 继续作答」将回到原答卷。</div>
              ) : null}
              {errText ? <div className="fm-note fm-bad" style={{ marginTop: 10 }}>{errText}</div> : null}
              <div className="btn-row" style={{ marginTop: 16 }}>
                <button className="btn btn--primary" disabled={!identity.trim() || busy || notOpen} onClick={() => setShowNotice(true)}>
                  {resumable ? '开始考试 / 继续作答' : '开始考试'}
                </button>
                <a className="btn btn--ghost" href="#/list">返回练习卷</a>
              </div>
            </>
          ) : (
            <>
              <h3 style={{ margin: '20px 0 4px' }}>考试须知</h3>
              <ol className="notice">{NOTICES.map((n) => <li key={n}>{n}</li>)}</ol>
              {errText ? <div className="fm-note fm-bad" style={{ marginTop: 10 }}>{errText}</div> : null}
              <div className="btn-row" style={{ marginTop: 16 }}>
                <button className="btn btn--primary" disabled={busy} onClick={() => void start()}>
                  {busy ? '正在进入…' : '我已阅知，进入考试'}
                </button>
                <button className="btn" onClick={() => setShowNotice(false)}>返回</button>
              </div>
            </>
          )}
        </div>
      </div>

      {loadSession(examId) && (
        <div className="page">
          <div className="cover" style={{ padding: 18 }}>
            <div className="btn-row">
              <a className="btn btn--sm" href={`#/formal/${examId}/result`}>查看我的成绩</a>
              <button className="btn btn--sm btn--ghost" onClick={() => { clearSession(examId); setResumable(null); }}>清除本机考试记录</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
