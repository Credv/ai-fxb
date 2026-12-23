import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ApiError, fetchAsAdmin, fetchHistory, fetchSettingsAsAdmin, saveLate, saveLateHistory, saveSettings } from '../lib/api';
import { formatCnDate, formatCnDateShort, formatCnTime, previousDay, shanghaiToday } from '../lib/date';
import { parseList, toPasteText, type ParseResult } from '../lib/parse';
import type { HistoryEntry, LateData } from '../lib/types';

const TOKEN_KEY = 'late-admin-token-v1';

function storedToken(): string {
  try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}
function saveToken(t: string): void {
  try { sessionStorage.setItem(TOKEN_KEY, t); } catch { /* 存不进也不影响本次管理 */ }
}
function clearStoredToken(): void {
  try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* 忽略 */ }
}

function AdminGate(props: { error: string; busy: boolean; onSubmit: (token: string) => void }) {
  const [pw, setPw] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const t = pw.trim();
    if (!t || props.busy) return;
    props.onSubmit(t);
  }
  return (
    <div className="gate">
      <form className="gate__card" onSubmit={submit}>
        <img className="gate__logo" src="/late/logo.png" alt="厦门市信成火炬高级中学" />
        <div className="gate__school">厦门市信成火炬高级中学</div>
        <h1 className="gate__title">迟到名单 · 管理</h1>
        <p className="gate__hint">请输入管理口令</p>
        <div className="gate__form">
          <input
            className="gate__input"
            type="password"
            autoComplete="off"
            autoFocus
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="管理口令"
            aria-label="管理口令"
          />
          <button className="btn btn--primary" type="submit" disabled={!pw.trim() || props.busy}>
            {props.busy ? '验证中' : '进入'}
          </button>
        </div>
        {props.error ? <p className="gate__err">{props.error}</p> : null}
        <p className="gate__note">管理口令与查看口令不同，用于发布和覆盖名单。</p>
        <a className="gate__admin" href="/late/">← 返回名单页</a>
      </form>
    </div>
  );
}

function AdminEditor(props: {
  token: string;
  onLogout: () => void;
  onUnauthorized: (msg: string) => void;
}) {
  const { token, onLogout, onUnauthorized } = props;
  const [date, setDate] = useState(shanghaiToday);
  const [text, setText] = useState('');
  const [current, setCurrent] = useState<LateData | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [loadingCur, setLoadingCur] = useState(false);
  const [saved, setSaved] = useState<LateData | null>(null);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [history, setHistory] = useState<HistoryEntry[] | null>(null);
  const [viewing, setViewing] = useState<LateData | null>(null);
  const [viewingDate, setViewingDate] = useState('');
  const [showYesterday, setShowYesterday] = useState(false);
  const [settingLoaded, setSettingLoaded] = useState(false);
  const [settingBusy, setSettingBusy] = useState(false);
  const [settingInfo, setSettingInfo] = useState('');
  const [yesterdayDate] = useState(() => previousDay(shanghaiToday()));
  const [yText, setYText] = useState('');
  const [yLoaded, setYLoaded] = useState(false);
  const [yBusy, setYBusy] = useState(false);
  const [ySaved, setYSaved] = useState<LateData | null>(null);
  const [yErr, setYErr] = useState('');
  const [yInfo, setYInfo] = useState('');

  const handleError = useCallback((e: unknown): boolean => {
    if (e instanceof ApiError && e.status === 401) {
      onUnauthorized('管理口令不对，请重新输入');
      return true;
    }
    setErr(e instanceof ApiError ? e.message : '网络异常，请检查网络后重试');
    return false;
  }, [onUnauthorized]);

  const loadCurrent = useCallback(async (fill: boolean) => {
    setLoadingCur(true);
    setErr('');
    try {
      const cur = await fetchAsAdmin(token);
      setCurrent(cur);
      if (fill) {
        if (cur) {
          setDate(cur.date);
          setText(toPasteText(cur.classes));
          setInfo('已把当前已发布内容载入编辑框');
        } else {
          setInfo('当前还没有已发布的数据');
        }
      }
    } catch (e) {
      handleError(e);
    } finally {
      setLoadingCur(false);
    }
  }, [token, handleError]);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(await fetchHistory(token));
    } catch (e) {
      handleError(e);
      setHistory((prev) => prev ?? []);
    }
  }, [token, handleError]);

  const loadSettings = useCallback(async () => {
    try {
      const s = await fetchSettingsAsAdmin(token);
      setShowYesterday(s.showYesterday);
      setSettingLoaded(true);
    } catch (e) {
      handleError(e);
    }
  }, [token, handleError]);

  const loadYesterday = useCallback(async () => {
    try {
      const y = await fetchAsAdmin(token, yesterdayDate);
      setYText(y ? toPasteText(y.classes) : '');
      setYInfo(y ? `已载入昨日名单：${y.classes.length} 个班 · 共 ${y.total} 人` : '昨日暂无名单记录，可粘贴后更正');
      setYLoaded(true);
    } catch (e) {
      handleError(e);
    }
  }, [token, yesterdayDate, handleError]);

  useEffect(() => {
    void loadCurrent(false);
    void loadHistory();
    void loadSettings();
    void loadYesterday();
  }, [loadCurrent, loadHistory, loadSettings, loadYesterday]);

  async function toggleYesterday(next: boolean) {
    if (settingBusy) return;
    setSettingBusy(true);
    setErr('');
    setSettingInfo('');
    try {
      const s = await saveSettings(token, { showYesterday: next });
      setShowYesterday(s.showYesterday);
      setSettingInfo(s.showYesterday ? '已开启：展示页将在今日下方同时显示昨日名单（昨日无记录时不显示）。' : '已关闭：展示页只显示今日名单。');
    } catch (e) {
      handleError(e);
    } finally {
      setSettingBusy(false);
    }
  }

  async function openHistory(date: string) {
    setViewingDate(date);
    setErr('');
    try {
      const d = await fetchAsAdmin(token, date);
      if (!d) {
        setViewing(null);
        setErr(`${formatCnDate(date)} 没有找到记录`);
        return;
      }
      setViewing(d);
    } catch (e) {
      handleError(e);
    } finally {
      setViewingDate('');
    }
  }

  function fillFromHistory(d: LateData) {
    setDate(d.date);
    setText(toPasteText(d.classes));
    setSaved(null);
    setErr('');
    setInfo(`已把 ${formatCnDate(d.date)} 的名单载入编辑框`);
  }

  const parsed: ParseResult = useMemo(
    () => (text.trim() ? parseList(text) : { classes: [], errors: [], warnings: [] }),
    [text]
  );
  const emptyPublish = !text.trim();
  const total = parsed.classes.reduce((n, c) => n + c.students.length, 0);
  const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const canPublish = !busy && !yBusy && dateOk && (emptyPublish || (parsed.classes.length > 0 && parsed.errors.length === 0));

  const yParsed: ParseResult = useMemo(
    () => (yText.trim() ? parseList(yText) : { classes: [], errors: [], warnings: [] }),
    [yText]
  );
  const yEmpty = !yText.trim();
  const yTotal = yParsed.classes.reduce((n, c) => n + c.students.length, 0);
  const canCorrectYesterday = yLoaded && !yBusy && !busy && (yEmpty || (yParsed.classes.length > 0 && yParsed.errors.length === 0));

  async function publish() {
    if (!canPublish) return;
    setBusy(true);
    setErr('');
    setSaved(null);
    setInfo('');
    try {
      const classes = emptyPublish ? [] : parsed.classes.map((c) => ({ name: c.name, students: c.students }));
      const res = await saveLate(token, { date, classes });
      setSaved(res);
      setCurrent(res);
      void loadHistory();
    } catch (e) {
      handleError(e);
    } finally {
      setBusy(false);
    }
  }

  async function correctYesterday() {
    if (!canCorrectYesterday) return;
    setYBusy(true);
    setYErr('');
    setYSaved(null);
    setYInfo('');
    try {
      const classes = yEmpty ? [] : yParsed.classes.map((c) => ({ name: c.name, students: c.students }));
      const res = await saveLateHistory(token, { date: yesterdayDate, classes });
      setYSaved(res);
      setYText(toPasteText(res.classes));
      void loadHistory();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        onUnauthorized('管理口令不对，请重新输入');
      } else {
        setYErr(e instanceof ApiError ? e.message : '网络异常，请检查网络后重试');
      }
    } finally {
      setYBusy(false);
    }
  }

  return (
    <div className="page">
      <article className="sheet sheet--admin">
        <div className="corner-logo">
          <img src="/late/logo.png" alt="厦门市信成火炬高级中学" />
        </div>

        <header className="sheet__head">
          <div className="sheet__school">厦门市信成火炬高级中学</div>
          <h1 className="sheet__title sheet__title--admin">迟到名单 · 管理</h1>
          <div className="sheet__date">粘贴 9 点拿到的名单，发布后立即生效（无需重新部署）</div>
        </header>

        <div className="current-box">
          <div>
            <b>当前已发布：</b>
            {current === undefined
              ? '读取中…'
              : current
                ? `${formatCnDate(current.date)} · ${current.classes.length} 个班 · 共 ${current.total} 人（更新于 ${formatCnTime(current.updatedAt)}）`
                : '尚未发布任何名单'}
          </div>
          <button className="btn btn--ghost" type="button" disabled={loadingCur || busy} onClick={() => { void loadCurrent(true); }}>
            {loadingCur ? '读取中…' : '载入到编辑框'}
          </button>
        </div>

        <div className="setting-box">
          <div className="setting-box__text">
            <b>展示昨日名单</b>
            <span>开启后，展示页标题改为「近期迟到名单」，上方显示今日、下方显示昨日，按人数动态分配高度；昨日没有记录时不显示昨日。</span>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              checked={showYesterday}
              disabled={!settingLoaded || settingBusy}
              onChange={(e) => { void toggleYesterday(e.target.checked); }}
              aria-label="展示昨日名单"
            />
            <span className="switch__track"><span className="switch__thumb" /></span>
          </label>
        </div>
        {settingInfo ? <div className="admin-msg admin-msg--ok setting-info">{settingInfo}</div> : null}

        <div className="admin-field">
          <label className="admin-label" htmlFor="late-date">日期（北京时间）</label>
          <input
            id="late-date"
            className="admin-input admin-input--date"
            type="date"
            value={date}
            onChange={(e) => { setDate(e.target.value); setSaved(null); }}
          />
        </div>

        <div className="admin-field">
          <label className="admin-label" htmlFor="late-text">粘贴迟到名单（每行一个班）</label>
          <textarea
            id="late-text"
            className="admin-textarea"
            value={text}
            spellCheck={false}
            placeholder={'高一（1）班 合计（10）人：薛平、陈丽、高雄\n高一七班 夏琳奇\n高一 一班张思耀'}
            onChange={(e) => { setText(e.target.value); setSaved(null); setInfo(''); }}
          />
          <p className="admin-hint">
            支持多种写法并自动整理成「高一（1）班 合计（N）人：姓名、姓名」：带冒号或不带冒号（如「高一七班 夏琳奇」「高一 一班张思耀」「高一一班黄子轩」都可以）；同一班分多行会自动合并、姓名去重；「合计（N）人」按实际姓名重新统计。若今日无人迟到，留空直接发布即可。
          </p>
        </div>

        {!emptyPublish ? (
          <div className="admin-field">
            <div className="admin-label">识别结果预览：{parsed.classes.length} 个班 · 共 {total} 人</div>
            {parsed.errors.length ? (
              <div className="admin-msg admin-msg--err">
                {parsed.errors.map((m, i) => <div key={i}>{m}</div>)}
              </div>
            ) : null}
            {parsed.warnings.length ? (
              <div className="admin-msg admin-msg--warn">
                {parsed.warnings.map((m, i) => <div key={i}>{m}</div>)}
              </div>
            ) : null}
            {parsed.classes.length ? (
              <div className="preview-list">
                {parsed.classes.map((c, i) => (
                  <div className="preview-item" key={c.name + '-' + i}>
                    <b>{c.name}</b> 合计（{c.students.length}）人：{c.students.length ? c.students.join('、') : '（无姓名）'}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="admin-actions">
          <button className="btn btn--primary" type="button" disabled={!canPublish} onClick={() => { void publish(); }}>
            {busy ? '发布中…' : emptyPublish ? '发布（今日无人迟到）' : `发布更新（${parsed.classes.length} 个班 · ${total} 人）`}
          </button>
          <button
            className="btn btn--ghost"
            type="button"
            disabled={!text || busy}
            onClick={() => { setText(''); setSaved(null); setErr(''); setInfo(''); }}
          >
            清空
          </button>
          <a className="btn btn--ghost" href="/late/" target="_blank" rel="noreferrer">打开展示页 ↗</a>
        </div>

        {err ? <div className="admin-msg admin-msg--err">{err}</div> : null}
        {info ? <div className="admin-msg admin-msg--warn">{info}</div> : null}
        {saved ? (
          <div className="admin-msg admin-msg--ok">
            已发布：{formatCnDate(saved.date)} · {saved.classes.length} 个班 · 共 {saved.total} 人（更新于 {formatCnTime(saved.updatedAt)}）。展示页每 60 秒自动刷新，无需重新部署。
          </div>
        ) : null}

        <div className="yesterday-block">
          <div className="admin-field">
            <label className="admin-label" htmlFor="late-yesterday-text">
              昨日迟到名单粘贴区域
              <span className="admin-label__sub">{formatCnDateShort(yesterdayDate)} · 只更正昨日展示，不影响今日名单</span>
            </label>
            {yInfo ? <p className="admin-hint admin-hint--status">{yInfo}</p> : null}
            <textarea
              id="late-yesterday-text"
              className="admin-textarea"
              value={yText}
              spellCheck={false}
              disabled={!yLoaded || yBusy}
              placeholder={yLoaded ? '粘贴需要更正的昨日迟到名单；若昨日无人迟到可留空后点下方按钮' : '正在读取昨日名单…'}
              onChange={(e) => { setYText(e.target.value); setYSaved(null); setYErr(''); setYInfo(''); }}
            />
            <p className="admin-hint">
              昨日名单有误时在这里粘贴正确内容，写法与上方相同；留空后点击下方按钮表示昨日无人迟到。更正只更新昨日历史记录，不会改动今日已发布名单。
            </p>
          </div>

          {!yEmpty ? (
            <div className="admin-field">
              <div className="admin-label">昨日识别结果预览：{yParsed.classes.length} 个班 · 共 {yTotal} 人</div>
              {yParsed.errors.length ? (
                <div className="admin-msg admin-msg--err">
                  {yParsed.errors.map((m, i) => <div key={i}>{m}</div>)}
                </div>
              ) : null}
              {yParsed.warnings.length ? (
                <div className="admin-msg admin-msg--warn">
                  {yParsed.warnings.map((m, i) => <div key={i}>{m}</div>)}
                </div>
              ) : null}
              {yParsed.classes.length ? (
                <div className="preview-list">
                  {yParsed.classes.map((c, i) => (
                    <div className="preview-item" key={c.name + '-' + i}>
                      <b>{c.name}</b> 合计（{c.students.length}）人：{c.students.length ? c.students.join('、') : '（无姓名）'}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="admin-actions">
            <button className="btn btn--primary" type="button" disabled={!canCorrectYesterday} onClick={() => { void correctYesterday(); }}>
              {yBusy ? '更正中…' : yEmpty ? '更正昨日为无人迟到' : `更正昨日名单（${yParsed.classes.length} 个班 · ${yTotal} 人）`}
            </button>
            <button
              className="btn btn--ghost"
              type="button"
              disabled={!yText || yBusy}
              onClick={() => { setYText(''); setYSaved(null); setYErr(''); setYInfo(''); }}
            >
              清空昨日
            </button>
          </div>
          {yErr ? <div className="admin-msg admin-msg--err">{yErr}</div> : null}
          {ySaved ? (
            <div className="admin-msg admin-msg--ok">
              已更正昨日：{formatCnDate(ySaved.date)} · {ySaved.classes.length} 个班 · 共 {ySaved.total} 人（更新于 {formatCnTime(ySaved.updatedAt)}）。展示页每 60 秒自动刷新。
            </div>
          ) : null}
        </div>

        <div className="admin-field history-block">
          <div className="admin-label">
            历史记录{history === null ? '（读取中…）' : history.length ? `（共 ${history.length} 天）` : ''}
          </div>
          {history && history.length === 0 ? (
            <p className="admin-hint">暂无历史记录。每天发布的名单会自动归档；跨天后展示页自动隐藏并清空前一天内容，但历史记录仍保留，可随时调出。</p>
          ) : null}
          {history && history.length > 0 ? (
            <div className="history-list">
              {history.map((h) => (
                <div className="history-item" key={h.date}>
                  <span className="history-item__date">{formatCnDate(h.date)}</span>
                  <span className="history-item__meta">{h.classes} 个班 · 共 {h.total} 人</span>
                  <button
                    className="btn btn--ghost history-item__btn"
                    type="button"
                    disabled={viewingDate === h.date}
                    onClick={() => { void openHistory(h.date); }}
                  >
                    {viewingDate === h.date ? '调出中…' : viewing && viewing.date === h.date ? '已调出' : '调出'}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          {viewing ? (
            <div className="history-view">
              <div className="history-view__head">
                <span>
                  <b>{formatCnDate(viewing.date)}</b> · {viewing.classes.length} 个班 · 共 {viewing.total} 人
                  {viewing.updatedAt ? `（更新于 ${formatCnTime(viewing.updatedAt)}）` : ''}
                </span>
                <span className="history-view__actions">
                  <button className="linkbtn" type="button" onClick={() => fillFromHistory(viewing)}>载入编辑框</button>
                  <button className="linkbtn" type="button" onClick={() => setViewing(null)}>关闭</button>
                </span>
              </div>
              {viewing.classes.length === 0 ? (
                <p className="admin-hint">当日无人迟到。</p>
              ) : (
                <div className="preview-list">
                  {viewing.classes.map((c, i) => (
                    <div className="preview-item" key={c.name + '-' + i}>
                      <b>{c.name}</b> 合计（{c.students.length}）人：{c.students.length ? c.students.join('、') : '（无姓名）'}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        <footer className="sheet__foot">
          <span>管理口令只保存在本标签页，关闭后需要重新输入。</span>
          <span className="sheet__tools">
            <a href="/late/">返回名单页</a>
            <button type="button" className="linkbtn" onClick={onLogout}>退出管理</button>
          </span>
        </footer>
      </article>
    </div>
  );
}

export function AdminPage() {
  const [phase, setPhase] = useState<'locked' | 'checking' | 'edit'>(() => (storedToken() ? 'checking' : 'locked'));
  const [token, setToken] = useState(storedToken);
  const [gateErr, setGateErr] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (phase !== 'checking') return;
    let alive = true;
    const t = storedToken();
    if (!t) {
      setPhase('locked');
      return;
    }
    fetchAsAdmin(t)
      .then(() => {
        if (!alive) return;
        setToken(t);
        setPhase('edit');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        if (e instanceof ApiError && e.status === 401) {
          clearStoredToken();
          setToken('');
          setGateErr('管理口令不对，请重新输入');
        } else {
          setGateErr(e instanceof ApiError ? e.message : '网络异常，请检查网络后重试');
        }
        setPhase('locked');
      });
    return () => { alive = false; };
  }, [phase]);

  const submitGate = useCallback(async (t: string) => {
    setGateErr('');
    setChecking(true);
    try {
      await fetchAsAdmin(t);
      saveToken(t);
      setToken(t);
      setPhase('edit');
    } catch (e) {
      if (e instanceof ApiError && e.status === 503) setGateErr('服务端尚未配置完成（KV 或口令密钥）');
      else if (e instanceof ApiError && e.status === 401) setGateErr('管理口令不对');
      else if (e instanceof ApiError) setGateErr(e.message);
      else setGateErr('网络异常，请检查网络后重试');
    } finally {
      setChecking(false);
    }
  }, []);

  const logout = useCallback((msg?: string) => {
    clearStoredToken();
    setToken('');
    setGateErr(msg || '');
    setPhase('locked');
  }, []);

  const unauthorized = useCallback((msg: string) => {
    clearStoredToken();
    setToken('');
    setGateErr(msg);
    setPhase('locked');
  }, []);

  if (phase === 'checking') {
    return (
      <div className="state">
        <img className="state__logo" src="/late/logo.png" alt="" />
        <p>正在验证管理口令…</p>
      </div>
    );
  }

  if (phase === 'locked') {
    return <AdminGate error={gateErr} busy={checking} onSubmit={(t) => { void submitGate(t); }} />;
  }

  return <AdminEditor token={token} onLogout={() => logout()} onUnauthorized={unauthorized} />;
}
