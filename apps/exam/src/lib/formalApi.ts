/* 统一考试接口封装（/api/exam/*，对应 worker/exam.js）。
 * 学生端会话 token 与题目缓存、教师端管理口令都在这里收口；练习模式不用本文件。
 */

export type QPublic = { number: number; id: string; score: number; stem: string; options: string[] };
export type StudentInfo = { name: string; identity: string; class_name: string; grade: string };
export type ExamBrief = { id: string; name: string; minutes: number; fullMark: number };
export type PublicInfo = {
  name: string; status: string; startAt: string; endAt: string; durationMin: number;
  fullMark: number; questionCount: number; hasPassword: boolean; serverNow: string;
};
export type EnterOk = {
  token: string; attemptId: string; serverNow: string; deadlineAt: string; deadlineMs: number;
  student: StudentInfo; exam: ExamBrief; answers: Record<string, number>; questions: QPublic[];
};
export type EnterAlready = { already: 'submitted'; attemptId: string; forced?: boolean; student: StudentInfo };
export type ResultItem = {
  number: number; question_id: string; topic: string; full: number; score: number;
  state: 'correct' | 'wrong' | 'blank'; pick: number | null; stem?: string; options?: string[];
  correct_index?: number; explain?: string;
};
export type MeResult = {
  attemptId: string; status: 'doing' | 'submitted'; name: string; class_name: string; grade: string;
  got: number; fullMark: number; passScore: number; passed: boolean | null; elapsed: number;
  startedAt?: string; submittedAt?: string; serverNow: string; released: boolean; examStatus: string;
  items: ResultItem[];
};

const SES_PREFIX = 'exam-formal-session-v1:';
const CACHE_PREFIX = 'exam-formal-cache-v1:';

export type FormalSession = { token: string; attemptId: string; deadlineMs: number; offsetMs: number };

export function loadSession(examId: string): FormalSession | null {
  try {
    const s = JSON.parse(localStorage.getItem(SES_PREFIX + examId) || '');
    return s && s.token ? (s as FormalSession) : null;
  } catch {
    return null;
  }
}
export function saveSession(examId: string, s: FormalSession) {
  localStorage.setItem(SES_PREFIX + examId, JSON.stringify(s));
}
export function clearSession(examId: string) {
  localStorage.removeItem(SES_PREFIX + examId);
  sessionStorage.removeItem(CACHE_PREFIX + examId);
  localStorage.removeItem(SES_PREFIX + examId + ':draft');
}
/** 断网本地草稿（进入考试后每次编辑同步写，恢复后补传） */
export function saveLocalDraft(examId: string, answers: Record<string, number>) {
  try { localStorage.setItem(SES_PREFIX + examId + ':draft', JSON.stringify(answers)); } catch { /* 满了就放弃本地冗余 */ }
}
export function loadLocalDraft(examId: string): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SES_PREFIX + examId + ':draft') || '{}'); } catch { return {}; }
}
/** 进入成功后把公开题面缓存到 sessionStorage，刷新页面免重复 enter */
export function cacheQuestions(examId: string, data: EnterOk) {
  try { sessionStorage.setItem(CACHE_PREFIX + examId, JSON.stringify(data)); } catch { /* 同上 */ }
}
export function readCache(examId: string): EnterOk | null {
  try {
    const c = JSON.parse(sessionStorage.getItem(CACHE_PREFIX + examId) || '');
    return c && c.token && Array.isArray(c.questions) ? (c as EnterOk) : null;
  } catch {
    return null;
  }
}

async function req<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; keepalive?: boolean } = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const resp = await fetch(path, {
      method: init.method || (init.body !== undefined ? 'POST' : 'GET'),
      headers: { ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(init.headers || {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: ctrl.signal,
      keepalive: init.keepalive
    });
    const ct = resp.headers.get('content-type') || '';
    const data = ct.includes('json') ? await resp.json() : { message: await resp.text() };
    if (!resp.ok) {
      const e = new Error((data && data.message) || ('请求失败（' + resp.status + '）'));
      (e as Error & { code?: string }).code = data && data.error;
      throw e;
    }
    return data as T;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('网络超时，请稍后重试');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- 学生端 ---------- */
export const studentApi = {
  public: (examId: string) => req<PublicInfo>(`/api/exam/${examId}/public`),
  enter: (examId: string, identity: string, password: string) =>
    req<EnterOk | EnterAlready>(`/api/exam/${examId}/enter`, { body: { identity, password } }),
  saveDraft: (examId: string, token: string, answers: Record<string, number>, keepalive = false) =>
    req<{ ok: boolean; savedAt: string }>(`/api/exam/${examId}/answers`, { method: 'PUT', body: { answers }, headers: { 'x-exam-token': token }, keepalive }),
  submit: (examId: string, token: string, answers: Record<string, number>) =>
    req<MeResult>(`/api/exam/${examId}/submit`, { body: { answers }, headers: { 'x-exam-token': token } }),
  me: (examId: string, token: string) => req<MeResult>(`/api/exam/${examId}/me`, { headers: { 'x-exam-token': token } })
};

/* ---------- 教师端 ---------- */
export type AdminStudent = { id: string; identity: string; name: string; class_name: string; grade: string; active: number; created_at: string };
export type AdminQuestion = {
  id: string; stem: string; options: string[]; answer_index: number; explain: string;
  topic: string; score: number; source: string; updated_at: string;
};
export type AdminPaper = { id: string; name: string; subtitle: string; minutes: number; full_mark: number; items: { question_id: string; score: number }[]; created_at: string };
export type AdminExam = {
  id: string; name: string; paper_id: string; start_at: string; end_at: string; duration_min: number;
  pass_score: number; status: string; release_explain: number; full_mark: number; has_password: number;
  scope: { grades: string[]; classes: string[] }; submitted: number; doing: number;
};
export type Overview = {
  exam: { id: string; name: string; status: string; passScore: number; fullMark: number; startAt: string; endAt: string; releaseExplain: boolean };
  expected: number; submitted: number; doing: number; absent: number;
  avg: number; max: number; min: number; passCount: number; passRate: number; attendRate: number;
  bands: { label: string; n: number }[];
};
export type GroupStat = { name: string; count: number; avg: number; max: number; min: number; passRate: number; weakTopics: { topic: string; rate: number }[] };
export type StudentStat = { attemptId: string | null; name: string; identity: string; class_name: string; grade: string; status: string; got: number | null; full_mark: number; elapsed: number; submitted_at: string; passed: boolean | null };
export type QuestionStat = { number: number; question_id: string; topic: string; full: number; scoreRate: number; answered: number; correct: number; wrong: number; blank: number; stemPreview: string; options: { letter: string; n: number; pct: number; correct: boolean }[]; blankPct: number };
export type TopicStat = { topic: string; questions: number; sum: number; full: number; scoreRate: number };

function adminReq<T>(tok: string, path: string, init: { method?: string; body?: unknown } = {}) {
  return req<T>('/api/exam/admin' + path, { ...init, headers: { authorization: 'Bearer ' + tok } });
}

export const adminApi = {
  students: {
    list: (tok: string, q: { q?: string; grade?: string; class?: string } = {}) => {
      const sp = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
      return adminReq<{ items: AdminStudent[]; facets: { grades: { grade: string; n: number }[]; classes: { class_name: string; n: number }[] }; total: number }>(tok, '/students?' + sp);
    },
    add: (tok: string, items: { identity: string; name: string; class_name?: string; grade?: string }[]) =>
      adminReq<{ added: number; skipped: string[] }>(tok, '/students', { method: 'POST', body: { items } }),
    update: (tok: string, id: string, patch: Partial<AdminStudent>) => adminReq<{ ok: boolean }>(tok, '/students/' + id, { method: 'PUT', body: patch }),
    remove: (tok: string, id: string) => adminReq<{ ok: boolean }>(tok, '/students/' + id, { method: 'DELETE' })
  },
  questions: {
    list: (tok: string, q: { q?: string; topic?: string; source?: string; limit?: number; offset?: number } = {}) => {
      const sp = new URLSearchParams();
      for (const [k, v] of Object.entries(q)) if (v) sp.set(k, String(v));
      return adminReq<{ items: AdminQuestion[]; total: number; facets: { topics: { topic: string; n: number }[]; sources: { source: string; n: number }[] } }>(tok, '/questions?' + sp);
    },
    create: (tok: string, q: Record<string, unknown>) => adminReq<{ id: string }>(tok, '/questions', { method: 'POST', body: q }),
    update: (tok: string, id: string, q: Record<string, unknown>) => adminReq<{ ok: boolean }>(tok, '/questions/' + id, { method: 'PUT', body: q }),
    remove: (tok: string, id: string) => adminReq<{ ok: boolean }>(tok, '/questions/' + id, { method: 'DELETE' }),
    import: (tok: string, body: { format: 'json'; items: Record<string, unknown>[]; source?: string } | { format: 'csv'; text: string; source?: string }) =>
      adminReq<{ added: number; updated: number; failed: string[]; failedCount: number }>(tok, '/questions/import', { method: 'POST', body })
  },
  papers: {
    list: (tok: string) => adminReq<{ items: AdminPaper[] }>(tok, '/papers'),
    get: (tok: string, id: string) => adminReq<{ paper: AdminPaper & { items: { question_id: string; score: number }[] }; questions: AdminQuestion[] }>(tok, '/papers/' + id),
    create: (tok: string, p: { name: string; minutes: number; items: { question_id: string; score: number }[] }) =>
      adminReq<{ id: string }>(tok, '/papers', { method: 'POST', body: p }),
    update: (tok: string, id: string, p: Record<string, unknown>) => adminReq<{ ok: boolean }>(tok, '/papers/' + id, { method: 'PUT', body: p }),
    remove: (tok: string, id: string) => adminReq<{ ok: boolean }>(tok, '/papers/' + id, { method: 'DELETE' })
  },
  exams: {
    list: (tok: string) => adminReq<{ items: AdminExam[] }>(tok, '/exams'),
    get: (tok: string, id: string) => adminReq<{ exam: AdminExam & { snapshot: unknown }; papers: { id: string; name: string; full_mark: number }[]; attempts: { id: string; name: string; identity: string; class_name: string; grade: string; status: string; got: number; full_mark: number; elapsed: number; started_at: string; submitted_at: string; deadline_at: string }[] }>(tok, '/exams/' + id),
    create: (tok: string, e: Record<string, unknown>) => adminReq<{ id: string }>(tok, '/exams', { method: 'POST', body: e }),
    update: (tok: string, id: string, e: Record<string, unknown>) => adminReq<{ ok: boolean }>(tok, '/exams/' + id, { method: 'PUT', body: e }),
    remove: (tok: string, id: string) => adminReq<{ ok: boolean }>(tok, '/exams/' + id, { method: 'DELETE' }),
    publish: (tok: string, id: string) => adminReq<{ ok: boolean; fullMark: number }>(tok, `/exams/${id}/publish`, { method: 'POST', body: {} }),
    end: (tok: string, id: string) => adminReq<{ ok: boolean }>(tok, `/exams/${id}/end`, { method: 'POST', body: {} }),
    release: (tok: string, id: string, on: boolean) => adminReq<{ ok: boolean }>(tok, `/exams/${id}/release`, { method: 'POST', body: { release_explain: on } }),
    reset: (tok: string, id: string, who: { attempt_id?: string; identity?: string }) => adminReq<{ ok: boolean }>(tok, `/exams/${id}/reset`, { method: 'POST', body: who })
  },
  stats: {
    overview: (tok: string, id: string) => adminReq<Overview>(tok, `/exams/${id}/overview`),
    classes: (tok: string, id: string) => adminReq<{ groups: GroupStat[] }>(tok, `/exams/${id}/classes`),
    grades: (tok: string, id: string) => adminReq<{ groups: GroupStat[] }>(tok, `/exams/${id}/grades`),
    students: (tok: string, id: string) => adminReq<{ passScore: number; items: StudentStat[] }>(tok, `/exams/${id}/students`),
    student: (tok: string, id: string, attemptId: string) =>
      adminReq<{ attempt: { id: string; name: string; identity: string; class_name: string; got: number; full_mark: number; elapsed: number }; passScore: number; passed: boolean | null; items: ResultItem[] }>(tok, `/exams/${id}/students/${attemptId}`),
    questions: (tok: string, id: string) => adminReq<{ letters: string[]; items: QuestionStat[] }>(tok, `/exams/${id}/questions`),
    topics: (tok: string, id: string) => adminReq<{ items: TopicStat[] }>(tok, `/exams/${id}/topics`)
  },
  /** CSV 导出要带 Authorization 头，只能 fetch 成 blob 再触发下载 */
  async downloadCsv(tok: string, examId: string, type: string, extra: Record<string, string> = {}) {
    const sp = new URLSearchParams({ type, ...extra });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const resp = await fetch(`/api/exam/admin/exams/${examId}/export?` + sp, { headers: { authorization: 'Bearer ' + tok }, signal: ctrl.signal });
      if (!resp.ok) throw new Error('导出失败（' + resp.status + '）');
      const cd = resp.headers.get('content-disposition') || '';
      const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
      const blob = await resp.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = m ? decodeURIComponent(m[1]) : 'export.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } finally {
      clearTimeout(timer);
    }
  }
};

export const TEACHER_TOKEN_KEY = 'exam-teacher-token-v1';

/** 北京时间展示（后端给的都是「YYYY-MM-DD HH:mm:ss」字符串，直接展示即可；此处仅供把 ms 时间戳转成北京展示串） */
export function bjText(ms: number): string {
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms)).replace(/\//g, '-');
}

export function hhmmss(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return (h > 0 ? String(h) + ':' : '') + String(m).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
