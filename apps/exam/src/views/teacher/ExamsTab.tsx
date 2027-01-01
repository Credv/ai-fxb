/* 教师端 · 考试管理：建考（草稿）→ 发布（快照冻结）→ 结束 → 公布解析；口令/范围/及格线可调，重置单人作答。 */
import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminExam, type AdminPaper } from '../../lib/formalApi';

type Draft = {
  id?: string; name: string; paper_id: string; start_at: string; end_at: string;
  duration_min: number; pass_score: number; password: string; grades: string; classes: string;
};
const BLANK: Draft = { name: '', paper_id: '', start_at: '', end_at: '', duration_min: 40, pass_score: 0, password: '', grades: '', classes: '' };

/** datetime-local 值 ↔ 服务端北京时间串（两端都按北京时间理解，直接换 T/补秒） */
const toLocal = (s?: string) => (s ? s.replace(' ', 'T').slice(0, 16) : '');
const toStamp = (s: string) => (s ? (s.length === 16 ? s + ':00' : s).replace('T', ' ') : '');

const STATUS_LABEL: Record<string, [string, string]> = {
  draft: ['草稿', ''], ongoing: ['进行中', 'badge--ok'], ended: ['已结束', 'badge--warn'], released: ['已公布解析', 'badge--acc']
};

export default function ExamsTab({ tok, gotoStats }: { tok: string; gotoStats: () => void }) {
  const [items, setItems] = useState<AdminExam[]>([]);
  const [papers, setPapers] = useState<AdminPaper[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof adminApi.exams.get>> | null>(null);
  const [msg, setMsg] = useState('');

  const reload = useCallback(() => {
    void Promise.all([adminApi.exams.list(tok), adminApi.papers.list(tok)]).then(
      ([e, p]) => { setItems(e.items); setPapers(p.items); },
      (err) => setMsg('加载失败：' + (err as Error).message)
    );
  }, [tok]);
  useEffect(reload, [reload]);

  const paperMap = new Map(papers.map((p) => [p.id, p]));

  function fillFromPaper(paperId: string) {
    const p = paperMap.get(paperId);
    if (!p || !draft || draft.id) return;
    const full = p.full_mark || 0;
    setDraft({ ...draft, paper_id: paperId, pass_score: Math.round(full * 0.6), duration_min: p.minutes || draft.duration_min });
  }

  async function save() {
    if (!draft) return;
    if (!draft.name.trim() || !draft.paper_id || !draft.start_at || !draft.end_at) { setMsg('名称、试卷、起止时间都必填'); return; }
    const body: Record<string, unknown> = {
      name: draft.name, paper_id: draft.paper_id, start_at: toStamp(draft.start_at), end_at: toStamp(draft.end_at),
      duration_min: draft.duration_min, pass_score: draft.pass_score,
      scope: { grades: splitList(draft.grades), classes: splitList(draft.classes) }
    };
    if (draft.password !== '※' ) body.password = draft.password; // ※ = 保持原口令不改
    try {
      if (draft.id) await adminApi.exams.update(tok, draft.id, body);
      else await adminApi.exams.create(tok, body);
      setDraft(null);
      reload();
    } catch (e) {
      setMsg('保存失败：' + (e as Error).message);
    }
  }

  function openEdit(e: AdminExam) {
    setDraft({
      id: e.id, name: e.name, paper_id: e.paper_id, start_at: toLocal(e.start_at), end_at: toLocal(e.end_at),
      duration_min: e.duration_min, pass_score: e.pass_score, password: e.has_password ? '※' : '', grades: (e.scope.grades || []).join('、'), classes: (e.scope.classes || []).join('、')
    });
  }

  async function act(fn: () => Promise<unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    try {
      await fn();
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function resetOne(id: string) {
    const who = window.prompt('重置谁的本场作答？输入学考身份标识（该生答卷与成绩将被删除，可重新进入作答）');
    if (!who) return;
    await act(() => adminApi.exams.reset(tok, id, { identity: who.trim().toLowerCase() }));
  }

  function studentLink(id: string) {
    return new URL(`#/formal/${id}`, location.href).href;
  }

  return (
    <>
      <div className="tch-panel">
        <h3>考试列表 <button className="btn btn--sm btn--primary" style={{ marginLeft: 10 }} onClick={() => setDraft({ ...BLANK, paper_id: papers[0]?.id || '' })}>新建考试</button></h3>
        {msg ? <div className="fm-note">{msg}</div> : null}
        <table className="ft">
          <thead><tr><th>考试</th><th>状态</th><th>窗口（北京）</th><th className="num">限时/及格线/满分</th><th className="num">交卷/进行</th><th style={{ minWidth: 300 }}>操作</th></tr></thead>
          <tbody>
            {items.map((e) => {
              const [label, cls] = STATUS_LABEL[e.status] || [e.status, ''];
              return (
                <tr key={e.id}>
                  <td>
                    {e.name}
                    {e.has_password ? <span className="badge" style={{ marginLeft: 6 }}>口令</span> : null}
                    <div className="muted">卷：{paperMap.get(e.paper_id)?.name || e.paper_id || '未选'}</div>
                  </td>
                  <td><span className={'badge ' + cls}>{label}</span></td>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>{e.start_at.slice(5, 16)} ~ {e.end_at.slice(5, 16)}</td>
                  <td className="num">{e.duration_min} 分 / {e.pass_score} / {e.full_mark || (paperMap.get(e.paper_id)?.full_mark ?? '?')}</td>
                  <td className="num">{e.submitted}/{e.doing}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn btn--sm btn--ghost" onClick={() => void adminApi.exams.get(tok, e.id).then(setDetail, (x) => setMsg((x as Error).message))}>详情</button>
                    {e.status === 'draft' ? <button className="btn btn--sm btn--ghost" onClick={() => openEdit(e)}>编辑</button> : null}
                    {e.status === 'draft' ? <button className="btn btn--sm btn--ghost" onClick={() => void act(() => adminApi.exams.publish(tok, e.id), '发布后题目快照冻结（题库再改不影响本场），学生即可进入作答。确认发布？')}>发布</button> : null}
                    {e.status === 'draft' ? <button className="btn btn--sm btn--ghost" onClick={() => { navigator.clipboard?.writeText(studentLink(e.id)); alert('学生考试链接已复制：\n' + studentLink(e.id)); }}>复制链接</button> : null}
                    {e.status === 'ongoing' ? <button className="btn btn--sm btn--ghost" onClick={() => void act(() => adminApi.exams.end(tok, e.id), '结束后学生不能再进入；未交卷者按最后草稿强制收卷。确认结束？')}>结束</button> : null}
                    {e.status !== 'draft' ? <button className="btn btn--sm btn--ghost" onClick={() => void act(() => adminApi.exams.release(tok, e.id, !e.release_explain))}>{e.release_explain ? '收起解析' : '公布解析'}</button> : null}
                    {e.status !== 'draft' ? <button className="btn btn--sm btn--ghost" onClick={() => void resetOne(e.id)}>重置学生</button> : null}
                    {e.status !== 'ongoing' ? <button className="btn btn--sm btn--ghost" onClick={() => void act(() => adminApi.exams.remove(tok, e.id), '删除考试会连同样卷作答记录一并删除，不可恢复。确认删除？')}>删除</button> : null}
                    {e.status !== 'draft' ? <button className="btn btn--sm btn--ghost" onClick={gotoStats}>看统计</button> : null}
                  </td>
                </tr>
              );
            })}
            {!items.length ? <tr><td colSpan={6} className="muted">还没有考试：先组卷，再新建考试并发布。</td></tr> : null}
          </tbody>
        </table>
      </div>

      {draft ? (
        <div className="tch-editor">
          <h3 style={{ margin: '0 0 6px', fontSize: 15 }}>{draft.id ? '编辑考试（草稿）' : '新建考试'}</h3>
          <div className="field-grid">
            <div><label className="fl">考试名称<span className="req">*</span></label><input className="tt" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
            <div>
              <label className="fl">试卷<span className="req">*</span></label>
              <select className="tt" value={draft.paper_id} onChange={(e) => fillFromPaper(e.target.value)}>
                <option value="">选择已组好的卷</option>
                {papers.map((p) => <option key={p.id} value={p.id}>{p.name}（{p.items.length} 题 · {p.full_mark} 分）</option>)}
              </select>
            </div>
            <div><label className="fl">开始时间（北京）<span className="req">*</span></label><input className="tt" type="datetime-local" value={draft.start_at} onChange={(e) => setDraft({ ...draft, start_at: e.target.value })} /></div>
            <div><label className="fl">结束时间（北京）<span className="req">*</span></label><input className="tt" type="datetime-local" value={draft.end_at} onChange={(e) => setDraft({ ...draft, end_at: e.target.value })} /></div>
            <div><label className="fl">个人限时（分钟）</label><input className="tt" type="number" min={1} max={300} value={draft.duration_min} onChange={(e) => setDraft({ ...draft, duration_min: Number(e.target.value) })} /></div>
            <div><label className="fl">及格线（分）<span className="req">*</span></label><input className="tt" type="number" min={0} value={draft.pass_score} onChange={(e) => setDraft({ ...draft, pass_score: Number(e.target.value) })} /></div>
            <div><label className="fl">考试口令<span className="fl-hint">编辑时 ※=保持不变，清空=取消口令</span></label><input className="tt" value={draft.password} placeholder="留空=无口令" onChange={(e) => setDraft({ ...draft, password: e.target.value })} /></div>
            <div><label className="fl">限定年段（顿号分隔，空=全部）</label><input className="tt" value={draft.grades} placeholder="高2026届" onChange={(e) => setDraft({ ...draft, grades: e.target.value })} /></div>
            <div><label className="fl">限定班级（顿号分隔，空=全部）</label><input className="tt" value={draft.classes} placeholder="高三(1)班、高三(2)班" onChange={(e) => setDraft({ ...draft, classes: e.target.value })} /></div>
          </div>
          <div className="tch-hint">说明：学生须在窗口内进入；进入后按「个人限时」与「结束时间」取先到者为截止，超时自动收卷。发布后不能换卷。</div>
          <div className="btn-row">
            <button className="btn btn--primary btn--sm" onClick={() => void save()}>保存</button>
            <button className="btn btn--sm" onClick={() => setDraft(null)}>取消</button>
          </div>
        </div>
      ) : null}

      {detail ? (
        <div className="tch-panel">
          <h3>{detail.exam.name} · 作答明细（{detail.attempts.length}）
            <button className="btn btn--sm btn--ghost" style={{ marginLeft: 8 }} onClick={() => setDetail(null)}>关闭</button>
            <span className="muted" style={{ fontWeight: 400, marginLeft: 10 }}>入口：<code style={{ userSelect: 'all' }}>{studentLink(detail.exam.id)}</code></span>
          </h3>
          <table className="ft">
            <thead><tr><th>姓名</th><th>身份标识</th><th>班级</th><th>状态</th><th className="num">得分</th><th className="num">用时</th><th>开始/截止</th></tr></thead>
            <tbody>
              {detail.attempts.map((a) => (
                <tr key={a.id}>
                  <td>{a.name}</td>
                  <td className="num">{a.identity}</td>
                  <td>{a.class_name}</td>
                  <td>{a.status === 'submitted' ? <span className="badge badge--ok">已交卷</span> : <span className="badge badge--warn">进行中</span>}</td>
                  <td className="num">{a.status === 'submitted' ? a.got : '—'}/{a.full_mark}</td>
                  <td className="num">{a.elapsed ? Math.round(a.elapsed / 60) + ' 分' : ''}</td>
                  <td className="muted">{a.started_at} / {a.deadline_at}</td>
                </tr>
              ))}
              {!detail.attempts.length ? <tr><td colSpan={7} className="muted">还没有学生进入本场作答。</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}

function splitList(s: string): string[] {
  return s.split(/[、,，;；\s]+/).map((x) => x.trim()).filter(Boolean);
}
