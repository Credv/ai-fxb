import { useId, useState } from 'react';
import { runPython } from '../lib/pyrun';

type Props = {
  /** 要运行的程序 */
  program: string;
  /** 不能运行时要说明的原因，例如还有空没填 */
  blocked?: string;
  /** 卷面上写明的输入，预填到输入框 */
  stdin?: string;
};

export default function PyRun({ program, blocked, stdin }: Props) {
  const field = useId();
  const [input, setInput] = useState(stdin ?? '');
  const [busy, setBusy] = useState(false);
  const [used, setUsed] = useState(false);
  const [done, setDone] = useState(false);
  const [out, setOut] = useState('');
  const [err, setErr] = useState('');
  const [ranKey, setRanKey] = useState('');

  async function go() {
    if (busy || blocked) return;
    setBusy(true);
    setOut('');
    setErr('');
    const key = program + '\n\u0001' + input;
    const r = await runPython(program, input);
    setOut(r.out);
    setErr(r.err);
    setUsed(true);
    setDone(true);
    setRanKey(key);
    setBusy(false);
  }

  // 程序和输入改过之后，上面那份结果就对不上眼下了，得标出来，不然学生会抄旧答案
  const stale = done && !busy && ranKey !== program + '\n\u0001' + input;

  return (
    <div className="pyrun">
      <div className="pyrun-bar">
        <button className="btn btn--sm" onClick={go} disabled={busy || !!blocked}>
          {busy ? (used ? '正在运行' : '正在准备运行环境') : '运行程序'}
        </button>
        <span className="muted">{blocked || '结果仅供核对，最终以机房环境为准'}</span>
      </div>
      <div className="pyrun-in">
        <label className="fl" htmlFor={field}>
          运行时输入
        </label>
        <textarea
          id={field}
          rows={2}
          spellCheck={false}
          placeholder="每行对应一次输入，没有输入要求就留空"
          value={input}
          disabled={busy}
          onChange={(e) => setInput(e.target.value)}
        />
      </div>
      {done ? (
        <div className="pyout-box">
          <div className="pyout-title">
            运行结果
            {stale ? <span className="pyout-stale">这是改动前的结果，重新运行后才是现在的</span> : null}
          </div>
          {out ? <pre className="pyout">{out.replace(/\n+$/, '')}</pre> : null}
          {err ? <pre className="pyout pyout--bad">{err}</pre> : null}
          {!out && !err ? <pre className="pyout">（没有任何输出）</pre> : null}
        </div>
      ) : null}
    </div>
  );
}
