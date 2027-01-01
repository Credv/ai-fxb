/* 教师端：#/teacher。管理口令换 token 校验，五个页签：名单 / 题库 / 组卷 / 考试管理 / 成绩统计。 */
import { useEffect, useState } from 'react';
import { adminApi, TEACHER_TOKEN_KEY } from '../../lib/formalApi';
import '../../styles/formal.css';
import StudentsTab from './StudentsTab';
import BankTab from './BankTab';
import PapersTab from './PapersTab';
import ExamsTab from './ExamsTab';
import StatsTab from './StatsTab';

const TABS = [
  ['students', '名单'],
  ['bank', '题库'],
  ['papers', '组卷'],
  ['exams', '考试管理'],
  ['stats', '成绩统计']
] as const;
type Tab = (typeof TABS)[number][0];

export default function TeacherApp() {
  const saved = localStorage.getItem(TEACHER_TOKEN_KEY) || '';
  const [input, setInput] = useState(saved);
  const [tok, setTok] = useState(saved);
  const [ok, setOk] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('students');

  useEffect(() => {
    if (!tok) {
      setOk(false);
      return;
    }
    let alive = true;
    void adminApi.students.list(tok).then(
      () => alive && setOk(true),
      () => alive && setOk(false)
    );
    return () => { alive = false; };
  }, [tok]);

  if (ok !== true) {
    return (
      <main className="sheet">
        <div className="page">
          <div className="cover">
            <div className="cover-kicker">教师端 · 统一考试管理</div>
            <h2>管理口令</h2>
            <p className="cover-sub">口令与部署时写入的 EXAM_ADMIN_TOKEN 一致，仅保存在本机浏览器。</p>
            <div style={{ maxWidth: 360, marginTop: 16 }}>
              <input
                className="tt"
                type="password"
                placeholder="粘贴管理口令"
                value={input}
                autoComplete="off"
                onChange={(e) => { setInput(e.target.value); setOk(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && input.trim()) { localStorage.setItem(TEACHER_TOKEN_KEY, input.trim()); setTok(input.trim()); } }}
              />
              {ok === false && input ? <div className="fm-note fm-bad" style={{ marginTop: 8 }}>口令不对或服务端未配置，请核对后重试。</div> : null}
              <div className="btn-row" style={{ marginTop: 14 }}>
                <button
                  className="btn btn--primary"
                  disabled={!input.trim()}
                  onClick={() => { localStorage.setItem(TEACHER_TOKEN_KEY, input.trim()); setTok(input.trim()); }}
                >
                  进入教师端
                </button>
                <a className="btn btn--ghost" href="#/list">返回练习卷</a>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="sheet">
      <div className="fm-strip">
        <b>教师端 · 统一考试管理</b>
        <span className="spacer" />
        <button className="btn btn--sm btn--ghost" onClick={() => { localStorage.removeItem(TEACHER_TOKEN_KEY); setTok(''); setOk(null); }}>退出本机口令</button>
      </div>
      <div className="tch-tabs">
        {TABS.map(([k, label]) => (
          <button key={k} className={'tch-tab' + (tab === k ? ' tch-tab--on' : '')} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === 'students' ? <StudentsTab tok={tok} /> : null}
      {tab === 'bank' ? <BankTab tok={tok} /> : null}
      {tab === 'papers' ? <PapersTab tok={tok} /> : null}
      {tab === 'exams' ? <ExamsTab tok={tok} gotoStats={() => setTab('stats')} /> : null}
      {tab === 'stats' ? <StatsTab tok={tok} /> : null}
    </main>
  );
}
