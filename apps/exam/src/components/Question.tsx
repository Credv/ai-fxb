import { useCallback, useMemo, useState } from 'react';
import PyRun from './PyRun';
import type { Answer, Shot } from '../lib/store';
import { blankKey, shrinkImage } from '../lib/store';
import type { ItemResult } from '../lib/grade';
import type { IpTask, PythonTask, Question, SheetTask, SingleChoice } from '../lib/types';

export type Mode = 'edit' | 'review';

type Props = {
  q: Question;
  number: number;
  mode: Mode;
  ans?: Answer;
  result?: ItemResult;
  /** 到点后所有作答入口关掉，只留查看 */
  locked?: boolean;
  /** 专项练习卷：作答时提供查看答案与查看解析入口 */
  allowReveal?: boolean;
  onEdit: (id: string, patch: Answer) => void;
};

function letter(i: number) {
  return String.fromCharCode(65 + i);
}

/** 题干里用三个反引号夹住的部分按程序原文排版，缩进与空格照原样保留 */
function Rich({ text }: { text: string }) {
  const lines = (s: string) => s.replace(/^(?:\r?\n)+/, '').replace(/(?:\r?\n)+$/, '');
  return (
    <>
      {text.split('```').map((part, i) =>
        i % 2 === 1 ? (
          <pre className="code-read" key={i}>
            {lines(part)}
          </pre>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

function assetUrl(file: string) {
  return `/exam/data/${encodeURIComponent(file)}`;
}

function extOf(file: string) {
  const e = file.split('.').pop() || '';
  return e.toLowerCase();
}

export default function Question(props: Props) {
  const { q, number, mode, ans, result, locked, allowReveal, onEdit } = props;
  const cls = [
    'q',
    mode === 'review' && result ? (result.state === 'right' || result.state === 'partial' ? 'q--right' : result.state === 'wrong' ? 'q--wrong' : '') : ''
  ].join(' ');

  return (
    <article className={cls} id={`q-${number}`}>
      <header className="q-head">
        <span className="q-no">{number}</span>
        <span className="q-kind">{kindName(q)}</span>
        <span className="q-mark">{q.score} 分</span>
        {mode === 'review' && result ? <Verdict r={result} /> : null}
      </header>

      <div className="q-stem">
        <Rich text={stem(q)} />
      </div>

      {q.type === 'single' ? <Choices q={q} ans={ans} mode={mode} locked={locked} onEdit={onEdit} /> : null}
      {q.type === 'single' && mode === 'edit' && allowReveal ? <Reveal q={q} /> : null}
      {q.type === 'ip' ? <IpBody q={q} ans={ans} mode={mode} locked={locked} onEdit={onEdit} /> : null}
      {q.type === 'python' ? <PythonBody q={q} ans={ans} mode={mode} locked={locked} onEdit={onEdit} /> : null}
      {q.type === 'sheet' ? <SheetBody q={q} ans={ans} mode={mode} locked={locked} onEdit={onEdit} /> : null}

      {mode === 'review' && result ? <Review q={q} r={result} /> : null}
    </article>
  );
}

function kindName(q: Question) {
  return q.type === 'single'
    ? '单项选择题'

      : q.type === 'ip'
        ? '网络参数设置'
        : q.type === 'python'
          ? '程序设计'
          : '电子表格操作';
}

function stem(q: Question) {
  if (q.type === 'single') return q.stem;
  return q.stem;
}

function Verdict({ r }: { r: ItemResult }) {
  if (r.state === 'pending') return <span className="q-mark">这部分成绩由教师评定</span>;
  if (r.state === 'blank') return <span className="q-mark">未作答</span>;
  return (
    <span className={r.score === r.full ? 'tag-ok' : r.state === 'partial' ? 'q-mark' : 'tag-bad'}>
      {r.score === r.full ? '本题得分' : r.state === 'partial' ? `得 ${r.score} 分` : '本题不得分'}
    </span>
  );
}

/* ---------- 单选 / 判断 ---------- */

function Choices({
  q,
  ans,
  mode,
  locked,
  onEdit
}: {
  q: SingleChoice;
  ans?: Answer;
  mode: Mode;
  locked?: boolean;
  onEdit: Props['onEdit'];
}) {
  const options = q.options;
  const pick = ans?.pick ?? -1;
  const right = q.answer;

  return (
    <ul className="opts">
      {options.map((text, i) => {
        const on = pick === i;
        const mark = mode === 'review' && i === right;
        return (
          <li key={i}>
            <label
              className={[
                'opt',
                on ? 'opt--on' : '',
                mode === 'review' && on && !mark ? 'opt--miss' : '',
                mark ? 'opt--right' : ''
              ].join(' ')}
            >
              <input
                type="radio"
                name={q.id}
                checked={on}
                disabled={mode === 'review' || locked}
                onChange={() => onEdit(q.id, { pick: i })}
              />
              <span className="opt-key">{letter(i)}</span>
              <span>{text}</span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- 答题时查看答案与解析（专项练习卷） ---------- */

function Reveal({ q }: { q: SingleChoice }) {
  const [answerOpen, setAnswerOpen] = useState(false);
  const [explainOpen, setExplainOpen] = useState(false);
  return (
    <div className="reveal">
      <div className="btn-row">
        <button
          type="button"
          className="btn btn--sm"
          aria-expanded={answerOpen}
          onClick={() => setAnswerOpen((v) => !v)}
        >
          {answerOpen ? '收起答案' : '查看答案'}
        </button>
        <button
          type="button"
          className="btn btn--sm"
          aria-expanded={explainOpen}
          onClick={() => setExplainOpen((v) => !v)}
        >
          {explainOpen ? '收起解析' : '查看解析'}
        </button>
      </div>
      {answerOpen || explainOpen ? (
        <p className="ref-answer">
          正确答案：<code>{letter(q.answer)}</code>　{q.options[q.answer]}
        </p>
      ) : null}
      {explainOpen ? (
        <div className="why">
          <b>答题解析：</b>
          <div>
            <Rich text={q.explain} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- 网络参数 ---------- */

function IpBody({
  q,
  ans,
  mode,
  locked,
  onEdit
}: {
  q: IpTask;
  ans?: Answer;
  mode: Mode;
  locked?: boolean;
  onEdit: Props['onEdit'];
}) {
  const values = ans?.values ?? {};
  return (
    <>
      <div className="table-scroll">
        <table className="opts">
          <thead>
            <tr>
              <th>计算机</th>
              <th>IP 地址</th>
              <th>子网掩码</th>
              <th>网关</th>
              <th>DNS</th>
            </tr>
          </thead>
          <tbody>
            {q.given.map((g) => (
              <tr key={g.name}>
                <td>{g.name}</td>
                <td>{g.ip}</td>
                <td>{g.mask}</td>
                <td>{g.gateway}</td>
                <td>{g.dns}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="field-grid">
        {q.fields.map((f) => (
          <div key={f.key}>
            <label className="fl" htmlFor={`${q.id}-${f.key}`}>
              {f.label}
            </label>
            <input
              className="tt"
              id={`${q.id}-${f.key}`}
              autoComplete="off"
              spellCheck={false}
              disabled={mode === 'review' || locked}
              value={values[f.key] ?? ''}
              placeholder={mode === 'edit' ? '' : undefined}
              onChange={(e) => onEdit(q.id, { values: { ...values, [f.key]: e.target.value } })}
            />
          </div>
        ))}
      </div>
    </>
  );
}

/* ---------- 截图提交 ---------- */

/** 表格式操作的凭据一律用截图交：表格题和程序题共用这一处，措辞与上限保持一致 */
function Shots({
  q,
  ans,
  mode,
  locked,
  onEdit,
  title,
  hint
}: {
  q: Question;
  ans?: Answer;
  mode: Mode;
  locked?: boolean;
  onEdit: Props['onEdit'];
  title: string;
  hint: string;
}) {
  const shots = ans?.shots ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pickFiles(files: FileList | null) {
    if (!files || !files.length) return;
    setBusy(true);
    setError('');
    const next: Shot[] = [];
    for (const f of Array.from(files)) {
      try {
        next.push(await shrinkImage(f));
      } catch (e) {
        setError(e instanceof Error ? e.message : '图片读取失败');
      }
    }
    onEdit(q.id, { shots: [...shots, ...next].slice(0, 6) });
    setBusy(false);
  }

  return (
    <>
      <div className="proof-t">
        {title}
        {mode === 'review' ? '' : '（最多 6 张）'}
      </div>
      <div className="proof-list">
        {shots.map((s, i) => (
          <div className="thumb" key={i}>
            {s.data ? <img src={s.data} alt={s.name} /> : <span className="muted">图片未保存</span>}
            {mode === 'edit' && !locked ? (
              <button
                title="移除这张截图"
                onClick={() => onEdit(q.id, { shots: shots.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            ) : null}
          </div>
        ))}
        {!shots.length && mode === 'edit' ? <span className="muted">尚未添加截图</span> : null}
        {!shots.length && mode === 'review' ? <span className="muted">未提交截图</span> : null}
      </div>
      {mode === 'edit' && !locked ? (
        <div className="btn-row" style={{ marginTop: 9 }}>
          <label className="btn btn--sm">
            {busy ? <i className="spin" /> : null}添加截图
            <input
              type="file"
              accept="image/png,image/jpeg"
              multiple
              hidden
              disabled={busy}
              onChange={(e) => {
                void pickFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <span className="muted">{hint}</span>
        </div>
      ) : null}
      {error ? <div className="err-tip">{error}</div> : null}
    </>
  );
}

/* ---------- 程序设计 ---------- */

function PythonBody({
  q,
  ans,
  mode,
  locked,
  onEdit
}: {
  q: PythonTask;
  ans?: Answer;
  mode: Mode;
  locked?: boolean;
  onEdit: Props['onEdit'];
}) {
  const code = ans?.code ?? q.starter ?? '';
  const values = ans?.values ?? {};
  const blanks = q.blanks ?? [];

  const edit = useCallback(
    (next: string) => onEdit(q.id, { code: next }),
    [onEdit, q.id]
  );

  // 卷面上印的输入（「…」里的内容）拿来预填运行输入框，学生不必再照抄一遍
  const asked = /输入[「“]([^」”]+)[」”]/.exec(q.stem);
  const stdin = asked ? asked[1] : q.demo?.[0]?.stdin ?? '';

  // 没填的空留着 ____，运行按钮靠它判断「还没填完」；阅读题的程序本来就没有 ____，直接可跑
  let slot = -1;
  const runnable = (q.program ?? '').replace(/____/g, () => {
    slot += 1;
    return (values[blankKey(slot)] ?? '').trim() || '____';
  });

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const ta = e.currentTarget;
    if (e.key === 'Tab') {
      e.preventDefault();
      const s = ta.selectionStart;
      const t = ta.selectionEnd;
      const next = code.slice(0, s) + '    ' + code.slice(t);
      edit(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = s + 4;
      });
    } else if (e.key === 'Enter') {
      // Python 靠缩进，回车后把上一行的缩进带下来，学生不必再数空格
      const s = ta.selectionStart;
      const lineStart = code.lastIndexOf('\n', s - 1) + 1;
      const indent = /^[ \t]*/.exec(code.slice(lineStart, s))?.[0] ?? '';
      const colon = /:\s*$/.test(code.slice(lineStart, s));
      const pad = colon ? indent + '    ' : indent;
      if (!pad) return;
      e.preventDefault();
      const next = code.slice(0, s) + '\n' + pad + code.slice(ta.selectionEnd);
      edit(next);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = s + 1 + pad.length;
      });
    }
  }

  return (
    <>
      {q.program ? <pre className="code-read">{q.program}</pre> : null}
      {q.requirements?.length ? (
        <ol className="steps">
          {q.requirements.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      ) : null}
      {q.assets?.length ? <Assets files={q.assets} /> : null}

      {blanks.length ? (
        <div className="blanks">
          <p className="blanks-tip">把答案填在相应的空内，一个空只填一处内容。</p>
          {blanks.map((b, i) => {
            const key = blankKey(i);
            const lines = b.answer.split('\n').length;
            return (
              <div className="blank" key={key}>
                <span className="blank-t">{b.label}</span>
                {lines > 1 ? (
                  <textarea
                    rows={Math.min(8, lines)}
                    spellCheck={false}
                    disabled={mode === 'review' || locked}
                    value={values[key] ?? ''}
                    onChange={(e) => onEdit(q.id, { values: { ...values, [key]: e.target.value } })}
                  />
                ) : (
                  <input
                    type="text"
                    spellCheck={false}
                    autoComplete="off"
                    disabled={mode === 'review' || locked}
                    value={values[key] ?? ''}
                    onChange={(e) => onEdit(q.id, { values: { ...values, [key]: e.target.value } })}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="ide">
          <div className="ide-bar">
            <span className="env">程序编写</span>
            <span className="muted">Python 3</span>
          </div>
          <textarea
            spellCheck={false}
            readOnly={mode === 'review' || locked}
            value={code}
            onChange={(e) => edit(e.target.value)}
            onKeyDown={onKey}
          />
        </div>
      )}

      {mode === 'edit' && !locked ? (
        <PyRun
          program={blanks.length ? runnable : code}
          blocked={
            blanks.length
              ? runnable.includes('____')
                ? '先把上面的空填完整，再运行'
                : undefined
              : code.trim()
                ? undefined
                : '先在上面的框里写好程序，再运行'
          }
          stdin={stdin}
        />
      ) : null}

      {blanks.length ? null : (
        <div className="proof">
          <Shots
            q={q}
            ans={ans}
            mode={mode}
            locked={locked}
            onEdit={onEdit}
            title="程序与运行结果截图"
            hint="程序运行通过后，把程序与运行结果一并截图记入答卷"
          />
        </div>
      )}
    </>
  );
}

/* ---------- 电子表格 ---------- */

function SheetBody({
  q,
  ans,
  mode,
  locked,
  onEdit
}: {
  q: SheetTask;
  ans?: Answer;
  mode: Mode;
  locked?: boolean;
  onEdit: Props['onEdit'];
}) {
  return (
    <>
      <ol className="steps">
        {q.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {q.expected ? (
        <p className="note-strip">完成后的结果：{q.expected}</p>
      ) : null}
      <Assets files={q.assets} />

      <div className="proof">
        <Shots
          q={q}
          ans={ans}
          mode={mode}
          locked={locked}
          onEdit={onEdit}
          title="操作结果截图"
          hint="截图保存的是屏幕上的表格画面"
        />
        {mode === 'edit' ? (
          <textarea
            className="tt"
            style={{ marginTop: 9, minHeight: 60 }}
            placeholder={q.steps.length ? '需要向教师说明的情况，可留空' : ''}
            disabled={locked}
            value={ans?.note ?? ''}
            onChange={(e) => onEdit(q.id, { note: e.target.value })}
          />
        ) : ans?.note ? (
          <p className="muted">说明：{ans.note}</p>
        ) : null}
      </div>
    </>
  );
}

function Assets({ files }: { files: { file: string; label: string; note?: string }[] }) {
  return (
    <div className="files">
      {files.map((a) => (
        <a className="file-btn" key={a.file} href={assetUrl(a.file)} download={a.file}>
          <span className={'ext ext--' + extKind(a.file)}>{extOf(a.file).toUpperCase()}</span>
          <span>{a.label}</span>
        </a>
      ))}
    </div>
  );
}

function extKind(f: string) {
  const e = extOf(f);
  if (e === 'xlsx' || e === 'xls') return 'xlsx';
  if (e === 'py') return 'py';
  return 'csv';
}

/* ---------- 讲评 ---------- */

function Review({ q, r }: { q: Question; r: ItemResult }) {
  const right = useMemo(() => rightText(q), [q]);
  return (
    <>
      {r.points.length ? (
        <div className="verdict">
          <div className="table-scroll">
            <table className="opts">
              <thead>
                <tr>
                  <th>{r.type === 'python' ? '作答空' : '设置项'}</th>
                  <th>考生答案</th>
                  <th>得分</th>
                </tr>
              </thead>
              <tbody>
                {r.points.map((p, i) => (
                  <tr key={i}>
                    <td>{p.label}</td>
                    <td>
                      <span className={p.ok ? 'tag-ok' : 'tag-bad'}>{p.ok ? '符合' : '不符'}</span> <code>{clip(p.got ?? '')}</code>
                    </td>
                    <td className="q-mark">
                      {p.score} / {p.full}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {q.topic ? (
        <p className="muted" style={{ marginTop: 9 }}>
          考点：{q.topic}
        </p>
      ) : null}
      {right ? <p className="ref-answer">正确答案：{right}</p> : null}
      {q.type === 'python' && q.answer ? (
        <>
          <p className="ref-answer">{q.blanks?.length ? '完整程序' : '参考程序'}</p>
          <pre className="code-read">{q.answer}</pre>
        </>
      ) : null}
      <div className="why">
        <b>答题解析：</b>
        <div>
          <Rich text={q.explain} />
        </div>
      </div>
    </>
  );
}

function clip(s: string) {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > 60 ? one.slice(0, 60) + '…' : one || '—';
}

function rightText(q: Question): string {
  if (q.type === 'single') return letter(q.answer);
  if (q.type === 'ip') return q.answers.map((a) => a.value).join('　');
  if (q.type === 'python') return (q.blanks ?? []).map((b) => b.label + '：' + b.answer.replace(/\n+/g, ' / ')).join('　');
  return '';
}
