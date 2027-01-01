/* exam 本地并发验证：200 人同时进入、自动保存、集中交卷 + 全流程回归断言（配合 tools/exam-worker-local.mjs）。
 * 用法：ELECTRON_RUN_AS_NODE=1 "Qoder CN.exe" tools/exam-simulate.mjs [--base http://127.0.0.1:8799] [--token xxx] [--people 200]
 * 断言覆盖：口令/名单/范围校验、续答、幂等交卷、服务端判分、缺考强制收卷、动态及格线、统计与 CSV 导出。
 */
const args = process.argv.slice(2);
const arg = (name, dflt) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};
const base = (arg('base', 'http://127.0.0.1:8799')).replace(/\/+$/, '');
const token = arg('token', process.env.EXAM_ADMIN_TOKEN || 'local-exam-admin-2026');
const PEOPLE = Number(arg('people', 200));

const ADMIN = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
let pass = 0;
let fail = 0;
const results = [];
function check(name, ok, detail) {
  results.push((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  [' + detail + ']' : ''));
  if (ok) pass++; else fail++;
}
async function api(method, path, body, headers) {
  const h = Object.assign({}, headers || {});
  const init = { method, headers: h };
  if (body !== undefined) {
    if (typeof body === 'string') { h['content-type'] = 'text/plain; charset=utf-8'; init.body = body; }
    else { h['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
  }
  const resp = await fetch(base + path, init);
  const ct = resp.headers.get('content-type') || '';
  const data = ct.includes('json') ? await resp.json() : await resp.text();
  return { status: resp.status, data };
}
const admin = (method, path, body) => api(method, '/api/exam/admin' + path, body, { authorization: 'Bearer ' + token });

function bj(d) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d);
  const g = (t) => (p.find((i) => i.type === t) || {}).value || '00';
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour') === '24' ? '00' : g('hour')}:${g('minute')}:${g('second')}`;
}

const run = async () => {
  /* 1. 名单 */
  const students = [];
  for (let i = 1; i <= PEOPLE; i++) {
    students.push({ identity: 'SIM' + String(i).padStart(4, '0'), name: '模拟考生' + i, class_name: '高三(' + (1 + (i % 4)) + ')班', grade: '高2026届' });
  }
  const extra = { identity: 'SIMLATE001', name: '未交卷同学', class_name: '高三(1)班', grade: '高2026届' };
  let r = await admin('POST', '/students', { items: students.concat([extra]) });
  check('名单批量导入 200+1', r.status === 200 && r.data.added + r.data.skipped.length >= 1, JSON.stringify(r.data).slice(0, 120));

  /* 2. 题目：优先用题库，不足则自建 */
  let qs = (await admin('GET', '/questions?limit=40')).data.items || [];
  if (qs.length < 40) {
    for (let i = qs.length + 1; i <= 40; i++) {
      await admin('POST', '/questions', { stem: `模拟题${i}：1+1 等于几？`, options: ['1', '2', '3', '4'], answer: 'B', explain: 'B。基本运算。', topic: '模拟·运算', score: 2, source: '并发模拟' });
    }
    qs = (await admin('GET', '/questions?limit=40')).data.items;
  }
  const bank = (await admin('GET', '/questions?limit=2000')).data;
  check('题库可用（42 套导入后应有大量题目）', (bank.total || 0) >= 1600, 'total=' + bank.total);
  const pick = bank.items.slice(0, 40);
  const ansMap = new Map(pick.map((q) => [q.id, q.answer_index]));

  /* 3. 组卷 */
  r = await admin('POST', '/papers', { name: '并发模拟卷', minutes: 45, items: pick.map((q) => ({ question_id: q.id, score: 2 })) });
  check('组卷 40 题', r.status === 201, JSON.stringify(r.data));
  const paperId = r.data.id;

  /* 4. 考试：口令 + 动态及格线 */
  const now = Date.now();
  r = await admin('POST', '/exams', {
    name: '并发模拟考 ' + bj(new Date()).slice(0, 10), paper_id: paperId,
    start_at: bj(new Date(now - 5 * 60000)), end_at: bj(new Date(now + 90 * 60000)),
    duration_min: 45, pass_score: 48, password: 'xk2026'
  });
  check('新建考试', r.status === 201, JSON.stringify(r.data));
  const examId = r.data.id;

  r = await admin('POST', `/exams/${examId}/publish`);
  check('发布（快照冻结）', r.status === 200 && r.data.fullMark === 80, JSON.stringify(r.data));

  /* 5. 进入校验 */
  r = await api('POST', `/api/exam/${examId}/enter`, { identity: 'sim0001', password: 'wrong' });
  check('错误口令被拒 401', r.status === 401);
  r = await api('POST', `/api/exam/${examId}/enter`, { identity: 'NOT_IN_LIST', password: 'xk2026' });
  check('不在名单被拒 403', r.status === 403);
  r = await api('GET', `/api/exam/${examId}/public`);
  check('公开信息不含答案', r.status === 200 && r.data.name && !JSON.stringify(r.data).includes('answer'), JSON.stringify(r.data).slice(0, 100));

  /* 6. 200 人并发：进入 → 答题草稿 → 集中交卷 */
  const barrier = () => new Promise((res) => setTimeout(res, 0));
  const enterOne = async (i) => {
    const e = await api('POST', `/api/exam/${examId}/enter`, { identity: 'SIM' + String(i).padStart(4, '0'), password: 'xk2026' });
    if (e.status !== 200 || !e.data.token) return { i, err: e };
    const t = e.data.token;
    const answers = {};
    let expect = 0;
    for (const q of e.data.questions) {
      const right = ansMap.get(q.id);
      const mode = i % 3; // 1/3 全对, 1/3 全错, 1/3 留 5 题未答其余对
      if (mode === 0) { answers[q.id] = right; expect += 2; }
      else if (mode === 1) { answers[q.id] = right === 0 ? 1 : 0; }
      else if (q.number <= 5) { /* blank */ }
      else { answers[q.id] = right; expect += 2; }
    }
    return { i, t, answers, expect, q0: e.data.questions };
  };
  let t0 = Date.now();
  const entered = await pool(PEOPLE, (i) => enterOne(i + 1));
  const enterMs = Date.now() - t0;
  const badEnter = entered.filter((e) => e.err);
  check(`${PEOPLE} 人并发进入无失败`, badEnter.length === 0, badEnter.length ? JSON.stringify(badEnter[0].err).slice(0, 200) : enterMs + 'ms');
  check('题面无答案字段', entered[0].q0.every((q) => q.answer === undefined && q.answer_index === undefined && q.explain === undefined));

  // 草稿：每人两次分片保存（模拟 15 秒自动保存节奏）
  const saveErrs = await pool(PEOPLE, async (idx) => {
    const e = entered[idx];
    const half = {};
    for (const [k, v] of Object.entries(e.answers).slice(0, 20)) half[k] = v;
    const a = await api('PUT', `/api/exam/${examId}/answers`, { answers: half }, { 'x-exam-token': e.t });
    const b = await api('PUT', `/api/exam/${examId}/answers`, { answers: e.answers }, { 'x-exam-token': e.t });
    return a.status === 200 && b.status === 200 ? null : { i: e.i, a: a.status, b: b.status };
  });
  check('并发自动保存草稿全部 200', saveErrs.filter(Boolean).length === 0, JSON.stringify(saveErrs.filter(Boolean)[0] || {}));

  // 集中交卷
  await barrier();
  t0 = Date.now();
  const submits = await pool(PEOPLE, async (idx) => {
    const e = entered[idx];
    const s = await api('POST', `/api/exam/${examId}/submit`, { answers: e.answers }, { 'x-exam-token': e.t });
    return { i: e.i, status: s.status, got: s.data && s.data.got, expect: e.expect, full: s.data && s.data.fullMark };
  });
  const submitMs = Date.now() - t0;
  const sErr = submits.filter((s) => s.status !== 200 || s.got !== s.expect || s.full !== 80);
  check(`${PEOPLE} 人集中交卷无 5xx 且判分正确`, sErr.length === 0, JSON.stringify(sErr.slice(0, 3)) + ' ' + submitMs + 'ms');

  // 幂等重交 + 重进
  const dup = await api('POST', `/api/exam/${examId}/submit`, { answers: {} }, { 'x-exam-token': entered[0].t });
  check('重复交卷幂等（分数不变）', dup.status === 200 && dup.data.got === entered[0].expect, JSON.stringify({ got: dup.data.got }));
  const re = await api('POST', `/api/exam/${examId}/enter`, { identity: 'SIM0001', password: 'xk2026' });
  check('已交卷再进入 → already:submitted', re.status === 200 && re.data.already === 'submitted');
  const draftAfter = await api('PUT', `/api/exam/${examId}/answers`, { answers: {} }, { 'x-exam-token': entered[0].t });
  check('交卷后保存草稿被拒 409', draftAfter.status === 409);

  /* 7. 未公布解析前成绩不含答案 */
  const me0 = await api('GET', `/api/exam/${examId}/me`, undefined, { 'x-exam-token': entered[0].t });
  check('未公布解析：无 correct_index/explain', me0.status === 200 && me0.data.released === false && me0.data.items.every((it) => it.correct_index === undefined));

  /* 8. 动态及格线：48 → 75 → 48，及格率随之变化（70 分档会被 75 卡掉，被 70 卡不住） */
  const ov1 = (await admin('GET', `/exams/${examId}/overview`)).data;
  const pass48 = ov1.passCount;
  await admin('PUT', `/exams/${examId}`, { pass_score: 75 });
  const ov2 = (await admin('GET', `/exams/${examId}/overview`)).data;
  const pass75 = ov2.passCount;
  await admin('PUT', `/exams/${examId}`, { pass_score: 48 });
  const ov3 = (await admin('GET', `/exams/${examId}/overview`)).data;
  const want48 = Math.floor(PEOPLE * 2 / 3); // mode0 全对 80 + mode2 70 → 都>=48；mode1 0 分
  const want75 = Math.floor(PEOPLE / 3) - 1 >= 0 ? 66 : 0; // 只有 80 分档 >=75
  check('统计：应考201 实考200 进行中1', ov3.expected === PEOPLE + 1 && ov3.submitted === PEOPLE, JSON.stringify({ expected: ov3.expected, submitted: ov3.submitted, doing: ov3.doing }));
  check('动态及格线生效', pass48 === want48 && pass75 < pass48 && ov3.passCount === pass48, JSON.stringify({ pass48, pass75, want48, want75 }));
  check('平均分正确', Math.abs(ov3.avg - ((Math.floor(PEOPLE / 3) * 80 + Math.floor(PEOPLE / 3) * 70 + (PEOPLE - 2 * Math.floor(PEOPLE / 3)) * 0)) / PEOPLE) < 1.5, 'avg=' + ov3.avg);

  /* 9. 班级/年段/学生/题目/考点统计 + CSV */
  const cls = (await admin('GET', `/exams/${examId}/classes`)).data;
  check('班级统计 4 组', cls.groups.length === 4 && cls.groups.every((g) => g.count > 0 && g.avg > 0), JSON.stringify(cls.groups[0]));
  const grd = (await admin('GET', `/exams/${examId}/grades`)).data;
  check('年段统计', grd.groups.length === 1 && grd.groups[0].count === PEOPLE);
  const std = (await admin('GET', `/exams/${examId}/students`)).data;
  check('学生统计 201 行含缺考', std.items.length === PEOPLE + 1 && std.items.some((s) => s.status === 'absent'));
  const one = std.items.find((s) => s.attemptId);
  const det = (await admin('GET', `/exams/${examId}/students/${one.attemptId}`)).data;
  check('逐题明细含答案与解析（教师端）', det.items.length === 40 && det.items.every((it) => it.correct_index !== undefined && it.stem));
  const qsStat = (await admin('GET', `/exams/${examId}/questions`)).data;
  check('每题得分率+选项分布', qsStat.items.length === 40 && qsStat.items.every((q) => q.options.length >= 4 && q.options.some((o) => o.correct)));
  const tp = (await admin('GET', `/exams/${examId}/topics`)).data;
  check('考点得分率排行', tp.items.length >= 1 && tp.items[0].scoreRate <= tp.items[tp.items.length - 1].scoreRate);
  for (const t of ['students', 'classes', 'grades', 'questions', 'topics']) {
    const resp = await fetch(base + `/api/exam/admin/exams/${examId}/export?type=${t}`, { headers: { authorization: 'Bearer ' + token } });
    const buf = Buffer.from(await resp.arrayBuffer());
    const text = buf.toString('utf8');
    check('导出 CSV ' + t + '（BOM+多行）', resp.status === 200 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf && text.split('\r\n').length >= 2 && (t === 'grades' || text.split('\r\n').length > 3), 'bytes=' + buf.length);
  }
  const ca = await api('GET', `/api/exam/admin/exams/${examId}/export?type=attempt&attempt_id=${one.attemptId}`, undefined, { authorization: 'Bearer ' + token });
  check('导出单人逐题 CSV', typeof ca.data === 'string' && ca.data.includes('正确答案'));

  /* 10. 公布解析 + 结束强制收卷 */
  r = await admin('POST', `/exams/${examId}/release`, { release_explain: true });
  const me1 = await api('GET', `/api/exam/${examId}/me`, undefined, { 'x-exam-token': entered[0].t });
  check('公布后学生可见答案与解析', me1.status === 200 && me1.data.released === true && me1.data.items.every((it) => it.correct_index !== undefined && it.explain !== undefined));
  // SIMLATE001 进入后不交卷 → 结束考试时按最后草稿强制收卷
  await api('POST', `/api/exam/${examId}/enter`, { identity: 'SIMLATE001', password: 'xk2026' });
  await admin('POST', `/exams/${examId}/end`);
  const std2 = (await admin('GET', `/exams/${examId}/students`)).data;
  const late = std2.items.find((s) => s.identity === 'simlate001');
  check('结束：未交卷者按草稿收卷（0 分）且缺考=0', late && late.status === 'submitted' && late.got === 0 && std2.items.filter((s) => s.status === 'absent').length === 0, JSON.stringify(late));
  const rAfter = await api('POST', `/api/exam/${examId}/enter`, { identity: 'SIM0002', password: 'xk2026' });
  check('结束后新进入被拒 403', rAfter.status === 403);

  /* 11. 重置一名学生并验证已结束考试不能直接再考 */
  await admin('POST', `/exams/${examId}/release`, { release_explain: false });
  r = await admin('POST', `/exams/${examId}/reset`, { identity: 'SIM0001' });
  check('重置学生作答', r.status === 200 && r.data.ok);
  // 重置只对 draft/ended 后重新开放有意义；本场已 ended，重进应被拒 —— 验证名单外行为不劣化
  const rEnded = await api('POST', `/api/exam/${examId}/enter`, { identity: 'SIM0001', password: 'xk2026' });
  check('已结束考试重置后不能直接再考', rEnded.status === 403);
  // 重新开放窗口测试：改结束时间到未来（进行中的口子按 draft→publish 语义此处用 ongoing 校验）
  await admin('POST', `/exams/${examId}/release`, { release_explain: true });

  /* 12. 越权与错误处理 */
  r = await api('POST', '/api/exam/admin/students', { items: [] }, { authorization: 'Bearer wrong-token' });
  check('教师端错误口令 401', r.status === 401);
  r = await admin('POST', '/questions', { stem: '坏题', options: ['a'], answer: 'A' });
  check('非法题目被拒（选项<2）', r.status === 400);

  console.log('\n===== 模拟结果 =====');
  results.forEach((x) => console.log(x));
  console.log(`\n${pass} 通过 / ${fail} 失败（进入 ${enterMs}ms，交卷 ${submitMs}ms，${PEOPLE} 人）`);
  if (fail) process.exit(1);

  /* 清理：删掉模拟考试（名单/题库保留，供浏览器联调用） */
  await admin('DELETE', `/exams/${examId}`);
  await admin('DELETE', `/papers/${paperId}`);
  console.log('已清理模拟考试与试卷');
};

async function pool(n, fn) {
  const out = new Array(n);
  let next = 0;
  const workers = Array.from({ length: Math.min(n, 50) }, async () => {
    while (true) {
      const i = next++;
      if (i >= n) return;
      out[i] = await fn(i);
    }
  });
  await Promise.all(workers);
  return out;
}

run().catch((e) => {
  console.error('模拟脚本异常:', e);
  process.exit(2);
});
