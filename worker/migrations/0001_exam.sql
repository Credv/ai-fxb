-- exam 标准化改造：信考单选正式考试（D1 数据库 EXAM_DB）建表 SQL
-- 时间字段一律存服务端北京时间字符串「YYYY-MM-DD HH:mm:ss」，字符串序即时间序。
-- 执行方式见 README「一次性配置」；本迁移可重复执行（IF NOT EXISTS）。

CREATE TABLE IF NOT EXISTS exam_students (
  id TEXT PRIMARY KEY,
  identity TEXT NOT NULL UNIQUE,            -- 学考身份标识（入库前统一去空格转小写）
  name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_questions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'single',      -- 本版只有单选题
  stem TEXT NOT NULL,
  options_json TEXT NOT NULL,               -- 字符串数组
  answer_index INTEGER NOT NULL,            -- 0 基正确项下标
  explain TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  score REAL NOT NULL DEFAULT 2,
  source TEXT NOT NULL DEFAULT '',          -- 来源，如「信考42套·第01套」或老师自定义
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_exam_questions_topic ON exam_questions (topic);
CREATE INDEX IF NOT EXISTS idx_exam_questions_source ON exam_questions (source);

CREATE TABLE IF NOT EXISTS exam_papers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL DEFAULT 40,
  full_mark REAL NOT NULL DEFAULT 0,
  items_json TEXT NOT NULL,                 -- 顺序化 [{question_id, score}]
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  paper_id TEXT NOT NULL DEFAULT '',
  paper_snapshot_json TEXT NOT NULL DEFAULT '', -- 发布时冻结整卷（题面+答案+解析）
  start_at TEXT NOT NULL,
  end_at TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 40,
  pass_score REAL NOT NULL DEFAULT 0,       -- 动态及格线，改后统计即时按新值
  password_hash TEXT NOT NULL DEFAULT '',   -- 进场口令哈希（空=无口令）
  status TEXT NOT NULL DEFAULT 'draft',     -- draft / ongoing / ended / released
  release_explain INTEGER NOT NULL DEFAULT 0,
  scope_json TEXT NOT NULL DEFAULT '{}',    -- {grades:[],classes:[]}，空为全体
  full_mark REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exam_attempts (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  identity TEXT NOT NULL,                   -- 名单快照
  name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  grade TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL DEFAULT '',      -- 当前会话令牌哈希（重进会轮换）
  started_at TEXT,
  deadline_at TEXT,
  submitted_at TEXT,
  elapsed INTEGER NOT NULL DEFAULT 0,       -- 秒
  answers_json TEXT NOT NULL DEFAULT '{}',  -- 自动保存草稿 {question_id: pick}
  grade_json TEXT NOT NULL DEFAULT '',      -- 交卷时逐题判分明细（仅服务端用）
  got REAL NOT NULL DEFAULT 0,
  full_mark REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'doing',     -- doing / submitted
  updated_at TEXT NOT NULL,
  UNIQUE (exam_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_exam_attempts_exam ON exam_attempts (exam_id, status);

CREATE TABLE IF NOT EXISTS exam_answers (
  exam_id TEXT NOT NULL,
  attempt_id TEXT NOT NULL,
  student_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  number INTEGER NOT NULL,                  -- 卷内题号（1 基）
  topic TEXT NOT NULL DEFAULT '',
  full REAL NOT NULL,                       -- 该题满分
  score REAL NOT NULL,                      -- 该题得分
  state TEXT NOT NULL,                      -- correct / wrong / blank
  pick INTEGER,                             -- 学生选项下标，未答为 NULL
  correct_index INTEGER NOT NULL,
  PRIMARY KEY (attempt_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_exam_answers_exam_q ON exam_answers (exam_id, question_id);
CREATE INDEX IF NOT EXISTS idx_exam_answers_exam_topic ON exam_answers (exam_id, topic);
