/* 教师端 · 组卷：从题库勾题成卷（可调顺序与每题分值），支持改名、替换题目、删除未被考试引用的卷。 */
import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminPaper, type AdminQuestion } from '../../lib/formalApi';

type Item = { question_id: string; score: number };
type Editor = { id?: string; name: string; minutes: number; items: Item[] };

export default function PapersTab({ tok }: { tok: string }) {
  const [papers, setPapers] = useState<AdminPaper[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [pool, setPool] = useState<AdminQuestion[]>([]);
  const [poolTotal, setPoolTotal] = useState(0);
  const [pq, setPq] = useState('');
  const [ptopic, setPtopic] = useState('');
  const [topics, setTopics] = useState<{ topic: string; n: number }[]>([]);
  const [msg, setMsg] = useState('');

  const reload = useCallback(() => {
    void adminApi.papers.list(tok).then((d) => setPapers(d.items), (e) => setMsg('加载失败：' + (e as Error).message));
  }, [tok]);
  useEffect(reload, [reload]);

  const reloadPool = useCallback(() => {
    void adminApi.questions.list(tok, { q: pq.trim() || undefined, topic: ptopic || undefined, limit: 60, offset: 0 }).then(
      (d) => { setPool(d.items); setPoolTotal(d.total); setTopics(d.facets.topics); },
      (e) => setMsg('题库加载失败：' + (e as Error).message)
    );
  }, [tok, pq, ptopic]);
  useEffect(() => { if (editor) reloadPool(); }, [editor, reloadPool]);

  const qmap = new Map(pool.map((q) => [q.id, q]));
  const fullMark = editor ? Math.round(editor.items.reduce((t, it) => t + it.score, 0) * 100) / 100 : 0;

  function toggle(q: AdminQuestion) {
    if (!editor) return;
    setEditor(editor.items.some((it) => it.question_id === q.id)
      ? { ...editor, items: editor.items.filter((it) => it.question_id !== q.id) }
      : { ...editor, items: [...editor.items, { question_id: q.id, score: q.score }] });
  }
  function move(i: number, dir: -1 | 1) {
    if (!editor) return;
    const j = i + dir;
    if (j < 0 || j >= editor.items.length) return;
    const items = [...editor.items];
    [items[i], items[j]] = [items[j], items[i]];
    setEditor({ ...editor, items });
  }

  async function openEdit(id: string) {
    try {
      const d = await adminApi.papers.get(tok, id);
      setEditor({ id, name: d.paper.name, minutes: d.paper.minutes, items: d.paper.items.map((x) => ({ question_id: x.question_id, score: x.score })) });
      if (d.questions.length) setPool((old) => mergeById(old, d.questions));
    } catch (e) {
      setMsg('打开失败：' + (e as Error).message);
    }
  }

  async function save() {
    if (!editor) return;
    if (!editor.name.trim() || !editor.items.length) { setMsg('卷名与题目都不能为空'); return; }
    try {
      if (editor.id) await adminApi.papers.update(tok, editor.id, { name: editor.name, minutes: editor.minutes, items: editor.items });
      else await adminApi.papers.create(tok, { name: editor.name, minutes: editor.minutes, items: editor.items });
      setEditor(null);
      reload();
    } catch (e) {
      setMsg('保存失败：' + (e as Error).message);
    }
  }

  return (
    <>
      <div className="tch-panel">
        <h3>试卷列表（{papers.length}） <button className="btn btn--sm btn--primary" style={{ marginLeft: 10 }} onClick={() => setEditor({ name: '', minutes: 40, items: [] })}>新建试卷</button></h3>
        {msg ? <div className="fm-note">{msg}</div> : null}
        <table className="ft">
          <thead><tr><th>卷名</th><th className="num">题数</th><th className="num">满分</th><th className="num">建议时长</th><th>创建时间</th><th style={{ width: 150 }}>操作</th></tr></thead>
          <tbody>
            {papers.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td className="num">{p.items.length}</td>
                <td className="num">{p.full_mark}</td>
                <td className="num">{p.minutes} 分</td>
                <td className="muted">{p.created_at}</td>
                <td>
                  <button className="btn btn--sm btn--ghost" onClick={() => void openEdit(p.id)}>编辑</button>
                  <button className="btn btn--sm btn--ghost" onClick={() => { if (window.confirm(`删除试卷「${p.name}」？被考试引用的卷会被服务端拒绝删除。`)) void adminApi.papers.remove(tok, p.id).then(reload, (e) => setMsg((e as Error).message)); }}>删除</button>
                </td>
              </tr>
            ))}
            {!papers.length ? <tr><td colSpan={6} className="muted">还没有试卷；先在题库导入或新建题目，再来组卷。</td></tr> : null}
          </tbody>
        </table>
      </div>

      {editor ? (
        <div className="tch-editor">
          <div className="tch-tools">
            <input className="tt" style={{ width: 260 }} placeholder="卷名" value={editor.name} onChange={(e) => setEditor({ ...editor, name: e.target.value })} />
            <label className="fl" style={{ margin: 0 }}>时长(分)</label>
            <input className="tt" type="number" min={5} max={300} style={{ width: 90 }} value={editor.minutes} onChange={(e) => setEditor({ ...editor, minutes: Number(e.target.value) })} />
            <span className="muted">已选 {editor.items.length} 题 · 满分 {fullMark}</span>
            <span className="spacer" style={{ marginLeft: 'auto' }} />
            <button className="btn btn--sm btn--primary" onClick={() => void save()}>保存</button>
            <button className="btn btn--sm" onClick={() => setEditor(null)}>关闭</button>
          </div>

          {editor.items.length ? (
            <div className="pick-list" style={{ marginBottom: 12, maxHeight: 220 }}>
              {editor.items.map((it, i) => {
                const qq = qmap.get(it.question_id);
                return (
                  <div className="pick-item" key={it.question_id}>
                    <span className="num" style={{ width: 26, textAlign: 'right' }}>{i + 1}.</span>
                    <span className="stem">{qq ? qq.stem : it.question_id}</span>
                    <input className="score" type="number" min={0.5} step={0.5} value={it.score} onChange={(e) => { const items = [...editor.items]; items[i] = { ...it, score: Number(e.target.value) }; setEditor({ ...editor, items }); }} />
                    <button onClick={() => move(i, -1)}>↑</button>
                    <button onClick={() => move(i, 1)}>↓</button>
                    <button onClick={() => setEditor({ ...editor, items: editor.items.filter((x) => x.question_id !== it.question_id) })}>移</button>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="tch-tools">
            <input className="tt" placeholder="搜题干/考点" value={pq} onChange={(e) => setPq(e.target.value)} style={{ width: 200 }} />
            <select className="tt" value={ptopic} onChange={(e) => setPtopic(e.target.value)}>
              <option value="">全部考点</option>
              {topics.map((t) => <option key={t.topic} value={t.topic}>{t.topic}（{t.n}）</option>)}
            </select>
            <span className="muted">题库命中 {poolTotal}，显示前 {pool.length}</span>
          </div>
          <div className="pick-list">
            {pool.map((qq) => (
              <label className="pick-item" key={qq.id}>
                <input type="checkbox" checked={editor.items.some((it) => it.question_id === qq.id)} onChange={() => toggle(qq)} />
                <span className="stem">{qq.stem}</span>
                <span className="muted">{qq.topic}</span>
                <span className="num">{qq.score} 分</span>
              </label>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

function mergeById(old: AdminQuestion[], add: AdminQuestion[]): AdminQuestion[] {
  const m = new Map(old.map((q) => [q.id, q]));
  for (const q of add) m.set(q.id, q);
  return [...m.values()];
}
