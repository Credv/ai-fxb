# exam 标准化改造计划（信考单选卷 · 教师端 / 学生端）

> 执行时间：2026-12-31 22:00 起
> 范围：只做信考单项选择题；练习模式（现有静态卷、可看解析）保持不动，新增正式考试模式。

## 一、已确认的决策

1. **正式卷来源**：给老师一个题库（预置信考 42 套题），老师可以自己上传题目、创建题目，再从题库组卷。
2. **及格线**：每场考试动态设置（`pass_score`），修改后统计结果实时按新及格线计算。
3. **题型范围**：本版只做信考单项选择题（信息技术学业水平考试范围）。操作题截图、Python 整题人工评、R2 存储、多老师权限留到后续版本。

## 二、总体结构

- 练习模式不动：现有 `#/list`、`#/cover/:id`、`#/exam/:id`、`#/result/:id` 仍用本地静态卷，答案和解析照旧打包。
- 新增正式考试模式：Worker 提供 `/api/exam/*`，数据存 D1；学生只拿到不含答案的题面，交卷后由服务端判分。
- 页面仍放在 `apps/exam`，沿用 hash 路由：
  - 学生：`#/formal/:examId`
  - 教师：`#/teacher`
- 本版只有单选题，判分简单（`pick === answer_index`），判分逻辑直接放 Worker，不新增共享包、不改练习用的 `Question.tsx`，正式考试用独立的单题渲染组件，降低对现有功能的风险。

## 三、数据模型（D1，绑定 `EXAM_DB`）

| 表 | 字段 | 说明 |
|---|---|---|
| `exam_students` | `id`、`identity`(唯一，学考身份标识)、`name`、`class_name`、`grade`、`active`、`created_at` | 教师导入的考生名单 |
| `exam_questions` | `id`、`type`('single')、`stem`、`options_json`、`answer_index`(0 基)、`explain`、`topic`、`score`、`source`、`created_at`、`updated_at` | 题库；预置信考 42 套 + 老师创建/上传 |
| `exam_papers` | `id`、`name`、`subtitle`、`minutes`、`full_mark`、`items_json`（顺序化的 `{questionId, score}`）、`created_at`、`updated_at` | 组好的卷；题目内容以题库为准 |
| `exams` | `id`、`name`、`paper_snapshot_json`（发布时冻结整卷题面+答案）、`start_at`、`end_at`、`duration_min`、`pass_score`、`password_hash`、`status`(draft/ongoing/ended/released)、`release_explain`、`scope_json`（年段/班级范围）、`created_at`、`updated_at` | 每场考试；发布后题库改动不影响已发布考试 |
| `exam_attempts` | `id`、`exam_id`、`student_id`、`identity`、`name`、`class_name`、`grade`（快照）、`token_hash`、`started_at`、`deadline_at`、`submitted_at`、`elapsed`、`answers_json`（自动保存草稿）、`grade_json`、`got`、`full_mark`、`status`(doing/submitted)、`updated_at`，`UNIQUE(exam_id, student_id)` | 一人一场一次作答 |
| `exam_answers` | `exam_id`、`attempt_id`、`student_id`、`question_id`、`number`、`topic`、`full`、`score`、`state`、`pick`、`correct_index`，主键 `(attempt_id, question_id)` | 交卷时展开，供统计查询 |

- **及格判定不落死**：查询时用 `got >= exams.pass_score` 计算，老师改及格线立刻生效。
- **卷子冻结**：考试发布时把试卷快照写进 `exams.paper_snapshot_json`；之后题库改题、删题不影响进行中的考试。

## 四、Worker 接口（`worker/exam.js`，`/api/exam/*`）

教师端统一用 `Authorization: Bearer <EXAM_ADMIN_TOKEN>`：

- 名单：`GET /api/exam/admin/students`、`POST`（单条/批量粘贴导入）、`PUT/DELETE /api/exam/admin/students/:id`
- 题库：`GET /api/exam/admin/questions`（按考点/来源/关键词筛选）、`POST`（新建）、`PUT/DELETE /api/exam/admin/questions/:id`、`POST /api/exam/admin/questions/import`（JSON/CSV 批量上传）
- 组卷：`GET/POST /api/exam/admin/papers`、`GET/PUT/DELETE /api/exam/admin/papers/:id`
- 考试：`GET/POST /api/exam/admin/exams`、`PUT /api/exam/admin/exams/:id`、`POST /api/exam/admin/exams/:id/publish`、`POST .../end`（按最后草稿强制收卷）、`POST .../release`（公布解析）、`POST .../reset`（重置某学生作答）
- 统计：`GET /api/exam/admin/exams/:id/overview`、`/classes`、`/grades`、`/students`、`/students/:attemptId`（逐题丢分与作答）、`/questions`（每题得分率、选项分布）、`/topics`（考点薄弱排行）、`/export`（CSV，按学生/班级/年段）

学生端用 `x-exam-token` 会话头：

- `POST /api/exam/:id/enter`：校验学考身份标识在名单内、考试时间窗、口令（如有），创建或恢复作答，返回 token、`deadlineAt`、公开题面（无答案/解析）。
- `PUT /api/exam/:id/answers`：保存草稿（15 秒一次 + 切后台/交卷前冲刷），超时拒收。
- `POST /api/exam/:id/submit`：服务端判分并写 `exam_answers`，幂等。
- `GET /api/exam/:id/me`：返回成绩与逐题对错；`release_explain` 开启后才附带正确答案与解析。

安全：`EXAM_ADMIN_TOKEN` 为 Worker secret；学生会话 token 随机生成、只存哈希；口令存哈希；所有时间以服务端北京时间与 `deadlineAt = min(started_at + duration, exam.end_at)` 为准。

## 五、页面

### 学生端

- `#/formal/:examId`（`views/FormalEntry.tsx`）：输入学考身份标识 + 考试口令 → 考试须知 → 开始考试；token 存 `localStorage`（`exam-formal-session-v1:<examId>`），同设备可续答；已交卷直接进成绩页。
- `#/formal/:examId/exam`（`views/FormalExam.tsx`）：独立单选作答界面（单选卡片 + 答题卡 + 倒计时 + 自动保存状态），断网保留本地草稿恢复后补传，超时自动交卷。
- `#/formal/:examId/result`（`views/FormalResult.tsx`）：总分、及格与否、逐题对错；未公布解析前不显示答案与解析，公布后显示错题、正确答案、解析。

### 教师端（`#/teacher`，token 登录，存 `sessionStorage`）

1. **名单**：粘贴或导入 CSV（学考身份标识、姓名、班级、年段），查重、启停、筛选。
2. **题库**：
   - 列表按考点/来源/关键词筛选，显示题干预览、答案、解析。
   - 新建/编辑单选题：题干、2–6 个选项、正确答案、解析、考点、分值（默认 2）、来源。
   - 批量上传：JSON 数组模板（`stem`、`options`、`answer`、`explain`、`topic`、`score`、`source`；`answer` 填 A/B/C/D，服务端转下标）和 CSV 模板（题干, 选项A..选项D, 正确答案, 解析, 考点, 分值）。
   - 预置题库：`tools/exam-bank-push.mjs` 把现有 42 套信考题（1680 题，含考点/答案/解析）导入 `exam_questions`。
3. **组卷**：从题库勾选题目（可按考点筛选）、调整顺序与每题分值，保存为试卷，显示满分和题量。
4. **考试**：新建（选卷、起止时间、时长、**及格线动态设置**、口令、年段/班级范围）、发布、结束并强制收卷、公布解析、重置某学生作答。
5. **成绩**：
   - 总览：应考/实考/进行中/缺考、平均分、及格率、分数段。
   - 按班级、按年段：人数、平均分、及格率、薄弱考点。
   - 按学生：得分、是否及格、用时；点开逐题对错、丢分题、作答与正确答案。
   - 按题目 / 按考点：每题得分率、错误选项分布、考点薄弱排行。
   - 导出 CSV（带 BOM）。

## 六、统计口径

- 应考人数：范围内且 `active=1` 的名单人数；实考：已交卷人数；进行中：已进入未交卷；缺考：结束后的剩余人数。
- 及格率 = `got >= pass_score` 的已交卷人数 / 已交卷人数（同时显示参考率 = 实考 / 应考）。
- 单题得分率 = 该题平均得分 / 该题满分；考点得分率 = 该考点全部题目得分合计 / 满分合计，由低到高列薄弱考点。
- 选择题选项分布：各选项选择人数占比，标出正确答案。

## 七、文件清单

新增：

- `apps/exam/PLAN.md`（本计划）
- `worker/exam.js`：`/api/exam/*` 全部接口与判分
- `worker/migrations/0001_exam.sql`：建表 SQL
- `apps/exam/src/lib/formalApi.ts`：学生/教师接口封装（含超时与统一错误）
- `apps/exam/src/views/FormalEntry.tsx`、`FormalExam.tsx`、`FormalResult.tsx`
- `apps/exam/src/views/teacher/`：`TeacherApp.tsx`、名单/题库/组卷/考试/统计子视图
- `tools/exam-bank-push.mjs`：42 套信考题导入题库
- `tools/exam-simulate.mjs`：200 人并发联调脚本

修改：

- `wrangler.jsonc`：增加 `d1_databases` 绑定 `EXAM_DB`
- `worker/index.js`：`/api/exam` 前缀分发到 `worker/exam.js`（`/api/late` 不动）
- `apps/exam/src/App.tsx`：增加 `#/formal/...` 与 `#/teacher` 路由、标题
- `apps/exam/src/views/List.tsx`：底部/角落加“统一考试入口”链接（不干扰练习列表）
- `README.md`、`产品说明书.md`：补充教师端/学生端使用与一次性配置说明

不改：`Question.tsx`、`grade.ts`、现有 `data/`、`store.ts`、`submit.ts` 等练习逻辑。

## 八、执行顺序（今晚 22:00 起）

1. **骨架与库**：写迁移 SQL、`wrangler.jsonc`、`worker/exam.js` 路由骨架；本地 D1 建表跑通。
2. **教师 API**：名单导入、题库 CRUD/批量上传、组卷、考试发布/结束/公布、动态及格线与统计查询。
3. **学生 API**：进入、取公开题面、自动保存、交卷判分、查成绩/解析。
4. **学生端页面**：FormalEntry / FormalExam / FormalResult，接入路由与续答、断网补传、超时交卷。
5. **教师端页面**：登录、名单、题库（建题/上传/导入）、组卷、考试管理、总览/班级/年段/学生/题目/考点统计、CSV 导出。
6. **导入与联调**：导入 42 套题库；本地造 200 人并发脚本验证自动保存与集中交卷；内置浏览器走完整教师端 + 学生端流程。
7. **回归与文档**：`npm run typecheck`、`npm run build:exam`，确认练习模式全部入口正常；更新 README/产品说明书。
8. **上线准备**：需要 Cloudflare 侧一次性配置（创建 D1、写入 binding id、设置 `EXAM_ADMIN_TOKEN`、执行远端迁移、推送题库）。本地和代码完成后，如 wrangler 已登录可直接执行；否则给出后台操作步骤和命令，部署与 git 提交推送另行确认。

## 九、验收标准

- 老师能从题库选题组卷，也能新建/批量上传题目；42 套信考题已进入题库。
- 老师建考试时可动态填及格线，修改后总览/班级/年段统计的及格率随之变化。
- 学生凭预置学考身份标识 + 口令进入，只能答一次；刷新/断网可续答；交卷后立即出分；未公布解析看不到答案。
- 老师可按学生、班级、年段查看及格率与平均分，能定位每个学生丢分题和每个考点的薄弱程度。
- 模拟 200 人同时作答、集中交卷无 5xx、无重复作答、统计正确。
- 练习模式功能与页面无回归；typecheck/build 通过。

## 十、默认值与注意点

- 及格线：表单必填，默认按满分 60% 预填，老师可随时改（建议值 60/120，以实际考试为准）。
- 学考身份标识：按文本处理（去空格、不区分大小写），唯一；同一场考试同一标识只能一份作答。
- 42 套信考卷目前在练习端公开了答案，正式考试若直接用它们只能作摸底/开卷；要防提前看答案，请老师用“新建题目/上传题目”建私有题组卷。
- 后台管理员第一版为单个共享口令 `EXAM_ADMIN_TOKEN`。
