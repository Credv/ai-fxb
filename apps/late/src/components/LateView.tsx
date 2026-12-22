import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { ApiError, fetchLate } from '../lib/api';
import { formatCnDate, shanghaiClock, shanghaiToday } from '../lib/date';
import type { LateData } from '../lib/types';

const PASS_KEY = 'late-view-pass-v1';
const REFRESH_MS = 60_000;

type Phase = 'locked' | 'loading' | 'ready' | 'error';

function storedPass(): string {
  try { return sessionStorage.getItem(PASS_KEY) || ''; } catch { return ''; }
}
function savePass(p: string): void {
  try { sessionStorage.setItem(PASS_KEY, p); } catch { /* 存不进也不影响本次查看 */ }
}
function clearStoredPass(): void {
  try { sessionStorage.removeItem(PASS_KEY); } catch { /* 忽略 */ }
}

function ViewGate(props: { error: string; busy: boolean; onSubmit: (pass: string) => void }) {
  const [pw, setPw] = useState('');
  function submit(e: FormEvent) {
    e.preventDefault();
    const p = pw.trim();
    if (!p || props.busy) return;
    props.onSubmit(p);
  }
  return (
    <div className="gate">
      <form className="gate__card" onSubmit={submit}>
        <img className="gate__logo" src="/late/logo.png" alt="厦门市信成火炬高级中学" />
        <div className="gate__school">厦门市信成火炬高级中学</div>
        <h1 className="gate__title">今日迟到名单</h1>
        <p className="gate__hint">请输入查看口令</p>
        <div className="gate__form">
          <input
            className="gate__input"
            type="password"
            autoComplete="off"
            autoFocus
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            placeholder="查看口令"
            aria-label="查看口令"
          />
          <button className="btn btn--primary" type="submit" disabled={!pw.trim() || props.busy}>
            {props.busy ? '验证中' : '查看'}
          </button>
        </div>
        {props.error ? <p className="gate__err">{props.error}</p> : null}
        <p className="gate__note">口令只保存在本标签页，关闭后需要重新输入。</p>
        <a className="gate__admin" href="#admin">管理入口</a>
      </form>
    </div>
  );
}

function ClassNames(props: { students: string[] }) {
  const { students } = props;
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const seqRef = useRef<HTMLSpanElement | null>(null);
  const [mq, setMq] = useState<{ shift: number; gap: number; dur: number } | null>(null);

  // 宽屏单行卡片里学生姓名放不下时,只让姓名部分循环横向滚动(复制一份实现无缝衔接)
  useEffect(() => {
    const wrap = wrapRef.current;
    const seq = seqRef.current;
    if (!wrap || !seq) return;
    const measure = () => {
      if (!window.matchMedia('(min-width: 1100px)').matches) {
        setMq(null);
        return;
      }
      const need = seq.scrollWidth;
      const avail = wrap.clientWidth;
      if (need <= avail + 1) {
        setMq(null);
        return;
      }
      const gap = Math.max(24, Math.round(seq.getBoundingClientRect().height * 2.2));
      const shift = Math.ceil(need + gap);
      const dur = Math.max(5, Math.min(60, Math.round((shift / 42) * 10) / 10));
      setMq((prev) => (prev && prev.shift === shift && prev.gap === gap && prev.dur === dur ? prev : { shift, gap, dur }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    ro.observe(seq);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [students]);

  const style = mq
    ? ({ '--shift': `${mq.shift}px`, '--gap': `${mq.gap}px`, '--dur': `${mq.dur}s` } as CSSProperties)
    : undefined;

  const seq = (
    <>
      {students.map((s, j) => (
        <span key={j}>
          {j > 0 ? '、' : ''}
          <span className="late-class__student">{s}</span>
        </span>
      ))}
    </>
  );

  return (
    <span className={mq ? 'late-class__names late-class__names--scroll' : 'late-class__names'} ref={wrapRef}>
      <span className={mq ? 'late-class__track' : 'late-class__track late-class__track--still'} style={style}>
        <span className="late-class__seq" ref={seqRef}>{seq}</span>
        {mq ? <span className="late-class__seq late-class__seq--clone" aria-hidden="true">{seq}</span> : null}
      </span>
    </span>
  );
}

function BoardClock() {
  const [text, setText] = useState(() => shanghaiClock());
  // 每秒对齐全秒边界读取计算机当前时间(按北京时间显示),标签页恢复可见时立即校准
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      window.clearTimeout(timer);
      setText(shanghaiClock());
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
    };
    const onVisible = () => { if (!document.hidden) tick(); };
    tick();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);
  return (
    <div className="sheet__clock" role="timer" aria-label={`当前时间 ${text}`}>
      <span className="sheet__clock-time" aria-hidden="true">
        {Array.from(text).map((ch, i) => (
          <span key={i} className={ch === ':' ? 'sheet__clock-sep' : 'sheet__clock-cell'}>{ch}</span>
        ))}
      </span>
    </div>
  );
}

function LateBoard(props: { data: LateData | null; today: string; onLogout: () => void }) {
  const { data, today } = props;
  // 只展示日期为今天的名单;新的一天还没发布时,昨天的数据自动隐藏(服务端会把它归档)
  const current = data && data.date === today ? data : null;
  const shownDate = current ? current.date : today;
  const hasList = !!current && current.classes.length > 0;
  const total = current ? current.total : 0;
  const sheetRef = useRef<HTMLElement | null>(null);
  const sorted = useMemo(
    () => (current ? [...current.classes].sort((a, b) => b.students.length - a.students.length) : []),
    [current]
  );

  // 宽屏大屏下如果名单超出屏高，逐步缩小 --fit 让整份名单保持一屏显示
  useEffect(() => {
    if (!hasList) return;
    const fit = () => {
      const sheet = sheetRef.current;
      if (!sheet) return;
      if (!window.matchMedia('(min-width: 1100px)').matches) {
        sheet.style.removeProperty('--fit');
        return;
      }
      let f = 1;
      sheet.style.setProperty('--fit', '1');
      while (f > 0.51 && document.documentElement.scrollHeight > window.innerHeight + 1) {
        f = Math.round((f - 0.03) * 100) / 100;
        sheet.style.setProperty('--fit', String(f));
      }
    };
    fit();
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
    };
  }, [data, today, hasList]);

  return (
    <div className="page page--board">
      <article className="sheet" ref={sheetRef}>
        <div className="corner-logo">
          <img src="/late/logo.png" alt="厦门市信成火炬高级中学" />
        </div>

        <header className="sheet__head">
          <div className="sheet__headmain">
            <div className="sheet__school">厦门市信成火炬高级中学</div>
            <h1 className="sheet__title">今日迟到名单</h1>
          </div>
          <BoardClock />
        </header>

        {!hasList ? (
          <div className="empty">
            <div className="empty__title">{current ? '今日无人迟到' : '今日暂无迟到名单'}</div>
            <p className="empty__sub">名单发布后会在这里显示，页面每分钟自动刷新。</p>
          </div>
        ) : null}

        {hasList ? (
          <>
            <div className="summary">
              <span className="summary__total">今日共 <b>{total}</b> 人迟到</span>
              <span className="summary__dot">·</span>
              <span>涉及 <b>{current!.classes.length}</b> 个班级</span>
            </div>
            <div className="classes">
              {sorted.map((c, i) => (
                <div className="late-class" key={c.name + '-' + i}>
                  <div className="late-class__line">
                    <span className="late-class__name">{c.name}</span>
                    <span className="late-class__count"> 合计（{c.students.length}）人</span>
                    <span className="late-class__colon">：</span>
                    <ClassNames students={c.students} />
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}

        <footer className="sheet__foot">
          <span className="sheet__footdate">{formatCnDate(shownDate)}</span>
          <span className="sheet__tools">
            <a href="#admin">管理</a>
            <button type="button" className="linkbtn" onClick={props.onLogout}>退出</button>
          </span>
        </footer>
      </article>
    </div>
  );
}

export function LateView() {
  const [phase, setPhase] = useState<Phase>(() => (storedPass() ? 'loading' : 'locked'));
  const [data, setData] = useState<LateData | null>(null);
  const [error, setError] = useState('');
  const [gateErr, setGateErr] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [today, setToday] = useState(() => shanghaiToday());

  const passRef = useRef(storedPass());
  const aliveRef = useRef(true);
  const busyRef = useRef(false);

  const load = useCallback(async (pass: string, silent: boolean) => {
    if (busyRef.current) return;
    busyRef.current = true;
    if (!silent) setPhase('loading');
    try {
      const d = await fetchLate(pass);
      if (!aliveRef.current) return;
      setData(d);
      setError('');
      setGateErr('');
      setToday(shanghaiToday());
      setPhase('ready');
    } catch (e) {
      if (!aliveRef.current) return;
      if (e instanceof ApiError && e.status === 401) {
        passRef.current = '';
        clearStoredPass();
        setGateErr(e.message || '口令不对');
        setPhase('locked');
      } else if (!silent) {
        setError(e instanceof ApiError ? e.message : '网络异常，请检查网络后重试');
        setPhase('error');
      }
      // 静默刷新失败沿用当前显示,不打断正在看的大屏
    } finally {
      busyRef.current = false;
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    const p = passRef.current;
    if (p) void load(p, false);
    return () => { aliveRef.current = false; };
  }, [load]);

  useEffect(() => {
    if (phase !== 'ready') return;
    const tick = () => {
      setToday(shanghaiToday());
      if (document.visibilityState === 'visible' && passRef.current) void load(passRef.current, true);
    };
    const id = window.setInterval(tick, REFRESH_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [phase, load]);

  async function submitPass(p: string) {
    if (verifying) return;
    setGateErr('');
    setVerifying(true);
    try {
      const d = await fetchLate(p);
      passRef.current = p;
      savePass(p);
      setData(d);
      setError('');
      setToday(shanghaiToday());
      setPhase('ready');
    } catch (e) {
      if (e instanceof ApiError && e.status === 503) setGateErr('服务端尚未配置完成（KV 或口令密钥）');
      else setGateErr(e instanceof ApiError ? e.message : '网络异常，请检查网络后重试');
    } finally {
      setVerifying(false);
    }
  }

  function logout() {
    passRef.current = '';
    clearStoredPass();
    setData(null);
    setGateErr('');
    setPhase('locked');
  }

  if (phase === 'locked') {
    return <ViewGate error={gateErr} busy={verifying} onSubmit={(p) => { void submitPass(p); }} />;
  }

  if (phase === 'loading') {
    return (
      <div className="state">
        <img className="state__logo" src="/late/logo.png" alt="" />
        <p>正在加载名单…</p>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="state">
        <img className="state__logo" src="/late/logo.png" alt="" />
        <p className="state__err">{error}</p>
        <div className="state__actions">
          <button className="btn btn--primary" type="button" onClick={() => { if (passRef.current) void load(passRef.current, false); }}>重试</button>
          <button className="btn btn--ghost" type="button" onClick={logout}>切换口令</button>
        </div>
      </div>
    );
  }

  return <LateBoard data={data} today={today} onLogout={logout} />;
}
