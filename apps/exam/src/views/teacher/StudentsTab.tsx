/* 教师端 · 名单：粘贴导入（每行 身份标识,姓名,班级,年段）、检索筛选、改/停用/删除。 */
import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminStudent } from '../../lib/formalApi';

type Facets = { grades: { grade: string; n: number }[]; classes: { class_name: string; n: number }[] };

export default function StudentsTab({ tok }: { tok: string }) {
  const [items, setItems] = useState<AdminStudent[]>([]);
  const [facets, setFacets] = useState<Facets>({ grades: [], classes: [] });
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [grade, setGrade] = useState('');
  const [cls, setCls] = useState('');
  const [paste, setPaste] = useState('');
  const [msg, setMsg] = useState('');
  const [editing, setEditing] = useState<AdminStudent | null>(null);

  const reload = useCallback(() => {
    void adminApi.students.list(tok, { q: q.trim() || undefined, grade: grade || undefined, class: cls || undefined }).then(
      (d) => { setItems(d.items); setFacets(d.facets); setTotal(d.total); setMsg(''); },
      (e) => setMsg('加载失败：' + (e as Error).message)
    );
  }, [tok, q, grade, cls]);

  useEffect(reload, [reload]);

  async function importPaste() {
    const lines = paste.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    const out: { identity: string; name: string; class_name?: string; grade?: string }[] = [];
    for (const line of lines) {
      const cells = line.split(/[,\t，、]/).map((s) => s.trim());
      if (cells.length < 2 || !cells[0] || !cells[1]) { setMsg('有行缺少身份标识或姓名：' + line.slice(0, 30)); return; }
      out.push({ identity: cells[0], name: cells[1], class_name: cells[2] || '', grade: cells[3] || '' });
    }
    try {
      const r = await adminApi.students.add(tok, out);
      setMsg(`导入完成：新增/更新 ${r.added} 人${r.skipped.length ? '，跳过 ' + r.skipped.join('、') : ''}`);
      setPaste('');
      reload();
    } catch (e) {
      setMsg('导入失败：' + (e as Error).message);
    }
  }

  async function saveEdit() {
    if (!editing) return;
    try {
      await adminApi.students.update(tok, editing.id, {
        name: editing.name, class_name: editing.class_name, grade: editing.grade, active: editing.active
      });
      setEditing(null);
      reload();
    } catch (e) {
      setMsg('保存失败：' + (e as Error).message);
    }
  }

  async function remove(s: AdminStudent) {
    if (!window.confirm(`删除「${s.name}（${s.identity}）」？已交过的答卷不受影响，但该生不能再进入考试。`)) return;
    await adminApi.students.remove(tok, s.id).then(reload, (e) => setMsg('删除失败：' + (e as Error).message));
  }

  return (
    <>
      <div className="tch-panel">
        <h3>批量导入名单</h3>
        <div className="tch-hint">每行一人：<code>身份标识,姓名,班级,年段</code>（支持逗号/顿号/Tab 分隔）。身份标识重复时更新原记录；小写归一后判重。</div>
        <textarea className="tt" rows={5} placeholder={'GK20260001,张三,高三(1)班,高2026届\nGK20260002,李四,高三(2)班,高2026届'} value={paste} onChange={(e) => setPaste(e.target.value)} style={{ width: '100%', fontFamily: 'inherit' }} />
        <div className="btn-row" style={{ marginTop: 10 }}>
          <button className="btn btn--primary btn--sm" disabled={!paste.trim()} onClick={() => void importPaste()}>导入</button>
          {msg ? <span className="muted">{msg}</span> : null}
        </div>
      </div>

      <div className="tch-panel">
        <h3>在册名单（{total} 人）</h3>
        <div className="tch-tools">
          <input className="tt" placeholder="搜身份标识/姓名" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 200 }} />
          <select className="tt" value={grade} onChange={(e) => setGrade(e.target.value)}>
            <option value="">全部年段</option>
            {facets.grades.map((g) => <option key={g.grade} value={g.grade}>{g.grade}（{g.n}）</option>)}
          </select>
          <select className="tt" value={cls} onChange={(e) => setCls(e.target.value)}>
            <option value="">全部班级</option>
            {facets.classes.map((c) => <option key={c.class_name} value={c.class_name}>{c.class_name}（{c.n}）</option>)}
          </select>
          <button className="btn btn--sm" onClick={reload}>刷新</button>
        </div>
        <table className="ft">
          <thead><tr><th>身份标识</th><th>姓名</th><th>班级</th><th>年段</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id}>
                <td className="num">{s.identity}</td>
                <td>{s.name}</td>
                <td>{s.class_name}</td>
                <td>{s.grade}</td>
                <td>{s.active ? <span className="badge badge--ok">在册</span> : <span className="badge badge--warn">已停用</span>}</td>
                <td>
                  <button className="btn btn--sm btn--ghost" onClick={() => setEditing({ ...s })}>编辑</button>
                  <button className="btn btn--sm btn--ghost" onClick={() => void remove(s)}>删除</button>
                </td>
              </tr>
            ))}
            {!items.length ? <tr><td colSpan={6} className="muted">没有匹配的学生，可先批量导入。</td></tr> : null}
          </tbody>
        </table>
      </div>

      {editing ? (
        <div className="mask" onClick={() => setEditing(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
            <h3>编辑学生</h3>
            <div className="field-grid">
              {([['姓名', 'name'], ['班级', 'class_name'], ['年段', 'grade']] as const).map(([label, key]) => (
                <div key={key}>
                  <label className="fl">{label}</label>
                  <input className="tt" value={String(editing[key] ?? '')} onChange={(e) => setEditing({ ...editing, [key]: e.target.value })} />
                </div>
              ))}
              <div>
                <label className="fl">身份标识（不可改）</label>
                <input className="tt" value={editing.identity} disabled />
              </div>
            </div>
            <label className="fl" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={!!editing.active} onChange={(e) => setEditing({ ...editing, active: e.target.checked ? 1 : 0 })} /> 在册（停用后不能进入考试）
            </label>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn btn--primary btn--sm" onClick={() => void saveEdit()}>保存</button>
              <button className="btn btn--sm" onClick={() => setEditing(null)}>取消</button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
