/* 教师端 · 题库：检索/分页、单题编辑（2~6 选项、正确答案、解析）、JSON/CSV 批量上传。 */
import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminQuestion } from '../../lib/formalApi';

const PAGE = 30;
type Draft = { id?: string; stem: string; options: string[]; answer: number; explain: string; topic: string; score: number; source: string };
const BLANK: Draft = { stem: '', options: ['', '', '', ''], answer: 0, explain: '', topic: '', score: 2, source: '' };

export default function BankTab({ tok }: { tok: string }) {
  const [items, setItems] = useState<AdminQuestion[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState('');
  const [source, setSource] = useState('');
  const [facets, setFacets] = useState<{ topics: { topic: string; n: number }[]; sources: { source: string; n: number }[] }>({ topics: [], sources: [] });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [importText, setImportText] = useState('');
  const [importSource, setImportSource] = useState('');
  const [msg, setMsg] = useState('');

  const reload = useCallback(() => {
    void adminApi.questions.list(tok, { q: q.trim() || undefined, topic: topic || undefined, source: source || undefined, limit: PAGE, offset }).then(
      (d) => { setItems(d.items); setTotal(d.total); setFacets(d.facets); },
      (e) => setMsg('加载失败：' + (e as Error).message)
    );
  }, [tok, q, topic, source, offset]);

  useEffect(reload, [reload]);

  async function saveDraft() {
    if (!draft) return;
    const body = {
      stem: draft.stem, options: draft.options.filter((o) => o.trim() !== ''),
      answer_index: draft.answer, explain: draft.explain, topic: draft.topic, score: draft.score, source: draft.source
    };
    try {
      if (draft.id) await adminApi.questions.update(tok, draft.id, body);
      else await adminApi.questions.create(tok, body);
      setDraft(null);
      reload();
    } catch (e) {
      setMsg('保存失败：' + (e as Error).message);
    }
  }

  async function doImport() {
    const text = importText.trim();
    if (!text) return;
    const looksJson = text.startsWith('[') || text.startsWith('{');
    try {
      const r = looksJson
        ? await adminApi.questions.import(tok, { format: 'json', items: JSON.parse(text), source: importSource || undefined })
        : await adminApi.questions.import(tok, { format: 'csv', text, source: importSource || undefined });
      setMsg(`导入完成：新增 ${r.added}，按题干去重更新 ${r.updated}${r.failedCount ? '，失败 ' + r.failedCount + '（' + r.failed.slice(0, 3).join('；') + '）' : ''}`);
      setImportText('');
      reload();
    } catch (e) {
      setMsg('导入失败：' + (e as Error).message);
    }
  }

  const page = Math.floor(offset / PAGE) + 1;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  return (
    <>
      <div className="tch-panel">
        <h3>批量上传题目</h3>
        <div className="tch-hint">
          支持 <b>JSON 数组</b>（字段 stem/options/answer/explain/topic/score/source，answer 可写字母或序号）或 <b>CSV 文本</b>（带表头：题干,选项A,选项B,选项C,选项D,正确答案,解析,考点,分值,来源）。
          题干完全相同的题目会更新而不是重复新增。42 套信考选择题可用 tools/exam-bank-push.mjs 一次性导入。
        </div>
        <textarea className="tt" rows={4} placeholder={'题干,选项A,选项B,选项C,选项D,正确答案,解析,考点,分值,来源\n1+1 等于几?,1,2,3,4,B,基本运算,运算,2,自测'} value={importText} onChange={(e) => setImportText(e.target.value)} style={{ width: '100%', fontFamily: 'var(--mono)', fontSize: 12.5 }} />
        <div className="btn-row" style={{ marginTop: 8 }}>
          <input className="tt" style={{ width: 200 }} placeholder="来源标签（可选）" value={importSource} onChange={(e) => setImportSource(e.target.value)} />
          <button className="btn btn--primary btn--sm" disabled={!importText.trim()} onClick={() => void doImport()}>上传</button>
          {msg ? <span className="muted">{msg}</span> : null}
        </div>
      </div>

      <div className="tch-panel">
        <h3>题库（{total} 题） <button className="btn btn--sm btn--primary" style={{ marginLeft: 10 }} onClick={() => setDraft({ ...BLANK })}>新建题目</button></h3>
        <div className="tch-tools">
          <input className="tt" placeholder="搜题干/考点" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} style={{ width: 200 }} />
          <select className="tt" value={topic} onChange={(e) => { setTopic(e.target.value); setOffset(0); }}>
            <option value="">全部考点</option>
            {facets.topics.map((t) => <option key={t.topic} value={t.topic}>{t.topic}（{t.n}）</option>)}
          </select>
          <select className="tt" value={source} onChange={(e) => { setSource(e.target.value); setOffset(0); }}>
            <option value="">全部来源</option>
            {facets.sources.map((s) => <option key={s.source} value={s.source}>{s.source}（{s.n}）</option>)}
          </select>
        </div>
        <table className="ft">
          <thead><tr><th style={{ width: 52 }}>分值</th><th>题干</th><th style={{ width: 110 }}>考点</th><th style={{ width: 90 }}>答案</th><th style={{ width: 130 }}>来源</th><th style={{ width: 110 }}>操作</th></tr></thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td className="num">{it.score}</td>
                <td className="ft-sticky-col">{it.stem}</td>
                <td>{it.topic}</td>
                <td className="num">{String.fromCharCode(65 + it.answer_index)}</td>
                <td>{it.source}</td>
                <td>
                  <button className="btn btn--sm btn--ghost" onClick={() => setDraft({ id: it.id, stem: it.stem, options: it.options, answer: it.answer_index, explain: it.explain, topic: it.topic, score: it.score, source: it.source })}>编辑</button>
                  <button className="btn btn--sm btn--ghost" onClick={() => { if (window.confirm('删除该题？已发布考试的快照不受影响。')) void adminApi.questions.remove(tok, it.id).then(reload); }}>删除</button>
                </td>
              </tr>
            ))}
            {!items.length ? <tr><td colSpan={6} className="muted">题库为空，可先批量上传。</td></tr> : null}
          </tbody>
        </table>
        <div className="tch-pager">
          <button className="btn btn--sm" disabled={offset <= 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>上一页</button>
          <span>{page} / {pages}</span>
          <button className="btn btn--sm" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>下一页</button>
        </div>
      </div>

      {draft ? (
        <div className="mask" onClick={() => setDraft(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560, width: '94%' }}>
            <h3>{draft.id ? '编辑题目' : '新建题目'}</h3>
            <textarea className="tt" rows={3} placeholder="题干（每空题面直接写，暂无填空题型）" value={draft.stem} onChange={(e) => setDraft({ ...draft, stem: e.target.value })} style={{ width: '100%', fontFamily: 'inherit' }} />
            <div style={{ marginTop: 10 }}>
              {draft.options.map((op, i) => (
                <div className="tch-opt-row" key={i}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input type="radio" name="bk-ans" checked={draft.answer === i} onChange={() => setDraft({ ...draft, answer: i })} />
                    <span className="tch-opt-key">{String.fromCharCode(65 + i)}</span>
                  </label>
                  <input className="tt" value={op} placeholder={`选项 ${String.fromCharCode(65 + i)}`} onChange={(e) => { const os = [...draft.options]; os[i] = e.target.value; setDraft({ ...draft, options: os }); }} />
                  {draft.options.length > 2 && i === draft.options.length - 1 ? (
                    <button className="btn btn--sm btn--ghost" onClick={() => setDraft({ ...draft, options: draft.options.slice(0, -1) })}>删</button>
                  ) : null}
                </div>
              ))}
              {draft.options.length < 6 ? <button className="btn btn--sm" onClick={() => setDraft({ ...draft, options: [...draft.options, ''] })}>加选项</button> : null}
            </div>
            <div className="field-grid">
              <div><label className="fl">考点</label><input className="tt" value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })} /></div>
              <div><label className="fl">分值</label><input className="tt" type="number" min={0.5} step={0.5} value={draft.score} onChange={(e) => setDraft({ ...draft, score: Number(e.target.value) })} /></div>
              <div><label className="fl">来源</label><input className="tt" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value })} /></div>
            </div>
            <div style={{ marginTop: 8 }}><label className="fl">解析</label><textarea className="tt" rows={2} value={draft.explain} onChange={(e) => setDraft({ ...draft, explain: e.target.value })} style={{ width: '100%', fontFamily: 'inherit' }} /></div>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn btn--primary btn--sm" disabled={!draft.stem.trim() || draft.options.filter((o) => o.trim()).length < 2} onClick={() => void saveDraft()}>保存</button>
              <button className="btn btn--sm" onClick={() => setDraft(null)}>取消</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
