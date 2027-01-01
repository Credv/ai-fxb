# AI 窗口

一个**本地优先**的个人 AI 情报控制台（3D 科幻 HUD）：打开即保留上一次的历史记录，并在后台静默同步当日最新信息，今日新增条目自动标记 **NEW**。内容按「AI 汇总 → 前沿技术 → 模型排行 → 商机雷达 → 就业形势」呈现。

线上 https://3ecat.me 现在有五个入口：

- `/` —— 个人简历站（`apps/resume`）
- `/ai-fxb/` —— 本控制台（`apps/console`）
- `/learn` —— 教资冲刺台（`apps/learn`，三科备考内容加密，打开就要密码）
- `/exam` —— 信息技术模拟考（`apps/exam`，五十八份卷按信考单项选择题 42 套、信考python训练六套、模拟试卷十套排开，共 2169 道单选、166 道程序题，交卷当场判理论题与程序题，编写题与表格题留给教师；支持整卷和考前速记打印。叠加了**统一考试**：`#/formal/:examId` 服务端判分的正式考试 + `#/teacher` 教师端，详见「统一考试」一节）
- `/late/` —— 今日迟到名单（`apps/late`，口令查看；管理页粘贴 9 点拿到的名单即发布，数据存 Cloudflare KV，无需重新部署）

五者共用一个仓库、一次构建、一个域名（Cloudflare Workers 静态资产托管 + 一个只服务 `/api/late` 的 Worker，push 即部署）。

## 特点

- **几乎无后端**：页面都是静态产物，构建工具是 Vite + React 18 + TypeScript（npm workspaces 单仓库：`packages/core` 共享核心 + `apps/resume` + `apps/console` + `apps/learn` + `apps/exam` + `apps/late`）。three.js 从 npm 取，按需动态加载，不再 vendored 进仓库。`apps/learn` 不依赖 `@ai-fxb/core`，它没有 API 调用，是纯内容站；`apps/exam` 同样不依赖 `@ai-fxb/core`：练习模式照旧不发任何网络请求（只有表格题的素材 `.xls` 是学生主动点下载才取的静态文件，素材为 Excel 97-2003 格式，考试机上的 Excel 2003 可直接打开）；统一考试（`#/formal`、`#/teacher`）才调 `/api/exam/*`。动态接口有两个：`/late/` 的 `GET/PUT /api/late`（`worker/index.js` + Workers KV，仅存当天迟到名单，校验口令后才返回）与统一考试的 `/api/exam/*`（`worker/exam.js` + D1，见「统一考试」一节）。
- **公开快照模式**：站长每天定时用自己的 Key 生成一次数据快照（GitHub Actions → `apps/console/public/data/snapshot.json` → 站点自动部署），任何访客打开 https://3ecat.me/ai-fxb/ 无需配置即可查看，页面显示「数据截至」时间；访客自己的 Key 永不参与。
- **`/learn` 是教资冲刺台**：漳州高中信息技术教资三科笔试，含分章讲义、练习、错题本、120 分钟限时模拟和本地进度。整站要密码，不再保留试讲、学生相处、知识地图页面。详见「教资冲刺台（`/learn`）」。
- 浏览器直接调用大模型 API（可选，自选 Key 才启用）：内置千问(阿里云百炼)、DeepSeek、OpenAI、Claude(Anthropic) 与自定义 OpenAI 兼容网关五档预设，切换即自动填地址与默认模型；千问档支持 `enable_search` 联网检索。
- **API Key 只保存在你自己浏览器的 localStorage**，不进入代码、不进入构建产物、不上传任何服务器；站长的 Key 只存在 GitHub Actions Secret 里。
- **历史保留 + NEW 标记**：每次拉取与缓存按稳定 id 合并，未见过的条目标 NEW 并置顶，历史保留 21 天。
- **静默同步**：每天首次打开自动后台拉取（可在设置关闭），不阻塞已缓存内容的展示。
- 板块：AI 汇总、前沿技术（原理解读卡片）、模型排行（综合总榜 + 逻辑推理/代码/视频/图像/语音多模态五个细分榜，条形图对比；数据抓取自独立第三方评测 Artificial Analysis 的公开榜单，真实分数与出处，不靠模型编造）、商机雷达（AI 赛道 / 国家政策 / 本地机会三类融合、按赛道标签区分；每条给「第一步 + 3–5 步上手路径 + 起步投入」）、就业形势（广州 / 深圳 / 厦门 / 漳州 四城的 AI 与软件数据类在招岗位，含所需技术、薪资与需求依据）。
- **AI 大事件（news）暂时下线**：内容与 AI 汇总重叠，每天省一次请求。数据、面板与 `NewsPanel` 都保留着，把它加回 `apps/console/src/lib/store.ts` 的 `LIVE_KINDS`（以及 `generate-snapshot.mjs` 里的 newsRes 段）即恢复。
- **情报蛛网（暂未开放）**：把当天快照的条目按内容分流成三条分支（情报 = 汇总 / 技术 = 前沿技术 + 模型排行 / 商机 = 商机雷达 + 就业形势）的动画视图，点任意条目直接进详情。画面用的是 MIT 授权的第三方动画层（`apps/console/src/net/vendor/spider/`，改动清单见其 `NOTICE.md`），**数据全部来自本站快照**：分数只有模型排行给得出真实比值，其余条目一律显示「未打分」，不做任何估算。入口开关在 `apps/console/src/components/Shell.tsx` 的 `SHOW_NET_TAB`，改成 `true` 即恢复。
- 每条消息分两层：卡片只显示精炼文案，点开进详情弹窗看完整来龙去脉，原文出处与原文链接在卡片和弹窗内都可见。
- 3D 控制台背景：轻量 WebGL 星域 + 数据链路，软件渲染 / 低帧率自动降级为静态或关闭，手机/触屏走低配参数（运行时按 `pointer:coarse` 与视口宽度判定），可在设置手动开关。three.js 不在首屏请求（见「说明」）。
- 移动端适配：≤640px 下导航等分吸顶、筛选横向滑动、弹窗变底部抽屉、输入框 16px 防 iOS 自动放大。
- 可搜索的模型选择器（拉取并缓存可用模型列表）、可配置超时与地区、可读的错误提示。

## 本地运行

需要 **Node 20+**（Vite 5 不支持 Node 16；本机装在 `D:\tools\node20`）。

```bash
cd /d D:\ai-fxb
npm install            # 首次
npm run build          # core → 简历 → 控制台 → 教资冲刺台 → 模拟考 → 拼装到 dist/
npm run preview        # 起本地静态服务器,默认 0.0.0.0:5178
```

- 简历 → http://127.0.0.1:5178/
- AI 窗口 → http://127.0.0.1:5178/ai-fxb/
- 教资冲刺台 → http://127.0.0.1:5178/learn/ （打开就是锁屏，要密码。改内容后先 `npm run learn:data`，见「教资冲刺台（`/learn`）」）
- 模拟考 → http://127.0.0.1:5178/exam/ （五十八份卷按信考单项选择题、信考python训练、模拟试卷排开在 `#/list`，理论题与程序题按卷面标准答案当场给分，编写题与表格题交截图等教师评定；`#/print` 选择并打印完整试卷，`#/print/knowledge-review` 打印考前速记；旧版知识点汇总 `#/print/knowledge` 页面仍在但已无入口，只能用这个地址直达）
- 迟到名单 → http://127.0.0.1:5178/late/ （查看口令 `dev-view`；管理页 `/late/#admin`，管理口令 `dev-admin`。本地预览的数据只存在内存里，重启即清空）

或直接双击 `启动.bat`（Windows），自动装依赖、构建、起服务并打开浏览器。

改代码时不必每次全量构建，用开发服务器（带热更新）：

```bash
npm run dev:console         # 控制台 http://127.0.0.1:5178/ai-fxb/
npm run dev:resume          # 简历   http://127.0.0.1:3000/
npm run dev:learn           # 教资冲刺台 http://127.0.0.1:5179/learn/  (起服务不要密码,但页面解不开——密文得先重加密)
AIFXB_LEARN_PASSWORD=xxx npm run dev:learn:private   # 先重加密内容再起服务,要看真东西用这条
npm run dev:exam            # 模拟考 http://127.0.0.1:5180/exam/
npm run dev:late            # 迟到名单 http://127.0.0.1:5181/late/  (本地口令默认 dev-view / dev-admin)
```

> 五条 dev 服务的端口各不相同（5178 / 3000 / 5179 / 5180 / 5181，写在各自 app 的 `vite.config.ts` 里），且都只服务自己那个 app——`/learn` 的开发地址不带 5178。要走**和线上一样的五条路由**（简历在 `/`、控制台在 `/ai-fxb/`、教资冲刺台在 `/learn/`、模拟考在 `/exam/`、迟到名单在 `/late/`），用 `npm run build && npm run preview`。`dev:late` 与 `preview` 都在本地用内存 KV 跑同一个 `worker/index.js`，接口行为与线上一致。

`packages/core` 被两个 app 直接引用源码之外的编译产物，改动后先 `npm run build:core`。

### 手机 / 平板

`npm run preview` 默认监听 `0.0.0.0:5178`，启动日志会打印三条路由的本机地址和局域网地址。手机连**同一个 WiFi**，打开日志里的 `http://<本机局域网IP>:5178/ai-fxb/` 即可，界面已按小屏重排。

- 若手机打不开，多半是 Windows 防火墙拦了入站，需要给该端口放行；只想给本机用可以 `set HOST=127.0.0.1 && npm run preview` 收回监听。
- API Key 存在各设备浏览器自己的 localStorage 里，手机上要重新填一次；局域网里其他设备只能拿到静态页面，拿不到你的 Key。
- **教资冲刺台手机上解不开局域网地址**（只能 `127.0.0.1` 或线上 https）：解密用的 WebCrypto 只在安全上下文里存在，手机走 `http://192.168.x.x` 时浏览器根本没有 `crypto.subtle`，页面会直接说明这个原因而不是卡在「密码不对」。要在手机上看，走线上地址。

## 首次使用

**只是看内容**：直接打开 https://3ecat.me/ai-fxb/ 即可，默认显示站长每日更新的公开快照，无需任何配置。

**想用自己的 Key 实时生成**（可选）：

1. 地址栏加 `?admit=true` 打开（如 https://3ecat.me/ai-fxb/?admit=true），才会显示右上角「设置」按钮、模型/token 芯片与各板块「生成」按钮；普通访客看不到配置和生成入口（默认看公开快照，生成需要 Key，访客用不上）。
2. 选服务商（千问 / DeepSeek / OpenAI / Claude / 自定义），地址与默认模型会自动填；再填对应服务商的 API Key。
3. 选择模型（可点「拉取模型」获取可用列表）。
4. 保存后即可生成内容，此后你的设备不再读取公开快照，改为你自己的数据与静默同步。

> 网络提示：千问与 DeepSeek 国内可直连；OpenAI 的 `api.openai.com` 在国内通常连不上、Anthropic 对部分地区返回 403，这两档需可出海的网络环境。Key 始终只存本机浏览器。

## 每日快照（站长侧）

- `tools/generate-snapshot.mjs`：用环境变量里的 Key 跑一轮五个看板生成（sum / tech / ops 三类 / jobs 四城两组），与旧快照合并（保留历史 21 天、标 NEW、最新在前）后写 `apps/console/public/data/snapshot.json`。一轮共 **7 次大模型调用**（sum 1 + tech 1 + ops 3 + jobs 2；rank 走第三方镜像、零 token），单项失败保留旧数据继续，不会把快照打空。它直接复用 `@ai-fxb/core` 的提示词与归一化规则，所以跑之前要先 `npm run build:core`（workflow 里已串好）。
- **就业形势分两组请求**：`core.JOB_GROUPS` 把广州/深圳、厦门/漳州各分成一组，一组一次调用（单城一次要 4 次太贵）；每组的 schema 只列本组城市，否则模型会把别城岗位也带回来、两次调用重复花钱。合并按城市分组分别做，避免第二组把第一组刚标的 NEW 冲掉；`itemId` 对 jobs 用「标题+链接+城市」而不是日期，同一岗位明天还在招不会天天重新标 NEW。
- **AI 大事件不再生成**：`snap` 里不再写 news。实测当时快照 350,855 B 里 news 占 60,716 B（17%），去掉后访客首屏少下载这么多；排行拆成国际/国内两组并换到日更镜像后（25 → 86 → 90 条）当前快照 469,679 B。恢复方式见「功能」里的说明。
- **占位条目一律丢弃**：模型联网没查到时会写「模型发布待核实 / 来源：内部检索限制」这种空壳凑数（实测 sum 看板 24 条里 5 条是这种，还因为日期最新顶在最前面）。`core.isPlaceholderItem()` 统一判定（标题含待核实/未检索到、来源含检索限制、无链接且正文只在说查不到），在四处入口各过滤一遍：`normalizeSum/Tech/News/Ops/Jobs`、`mergeBucketItems`（旧数据和新数据都过）、前端读快照与读本机缓存、`generate-snapshot.mjs` 的日志。过滤后为 0 条按失败处理，保留旧数据，不会把板块打空。生成请求同时带 `search_options.forced_search`（强制联网），接口不认这个参数时整轮自动回退成仅 `enable_search`。
- `tools/purge-placeholder.mjs`：零 token 清理已写进快照的占位条目（`--check` 只报告，发现即退出码 1）。存量清理用它，之后每天由生成脚本自己保证。
- **模型排行不由模型生成**：让模型"联网检索榜单"时它会连榜单名一起编（实测出现过虚构的 LMArena 版本、不存在的模型、把自家 Qwen 排第一），所以排行改为直接抓 Artificial Analysis 的公开数据，按厂商把每个赛道拆成**国际前 10 + 国内前 5** 两组，整榜替换，零 token。AA 官网的数据接口现在要登录用户 key（镜像 `meta.note` 原文："AA arena API now requires a logged-in user key"），匿名直连不可行，于是每个赛道配一条**数据源链**（按顺序取第一个成功的）：
  - 综合总榜 → `liberum57/ai-leaderboard-data` 的 `data/leaderboard.json`（实测 `updated_at_utc` 到当天，98 个模型，带 `tags.is_chinese`）；
  - 逻辑推理 + 视频/图像/语音三榜 → `Maicarons/artificial-analysis-leaderboards`，先读 `data/latest.json` 拿到当日目录再取榜（实测 `meta.original_date` 2026-12-08，`llms.json` 703 个模型）；
  - 代码编程 + 以上任一路失败时的兜底 → 旧镜像 `EvanZhouDev/ai-model-index`（最后一次提交 2026-11-04，之后停更）。
  抓取一律先试 `raw.githubusercontent.com`，本机实测这条路会 `ECONNRESET`，失败即改走 `api.github.com/repos/.../contents`（未登录限 60 次/小时，够一轮排行用）。上游标了 `is_chinese` 的条目直接采用它给的区域（`InclusionAI`、`StepFun` 这类正则认不出来的厂商靠这个），没标的才按厂商名推（阿里/通义/Qwen、DeepSeek、Kimi/月之暗面、智谱/Z AI、MiniMax、字节/Seed、百度、腾讯、小米/MiMo、阶跃、讯飞、商汤、昆仑、生数/Vidu、快手/可灵、爱诗、百川、零一万物、蚂蚁），厂商归属没把握的（Fish Audio、Video Rebirth、Sand.ai）一律算国际——宁可少算国内，不把没核实的厂商写成中国厂商。
- **排行的滞后提示**：镜像哪天更新不由我们决定，所以把滞后天数摆到台面上。`core.rankLagDays(数据日期)` 算出每条榜滞后几天，超过 `core.RANK_STALE_DAYS`（3 天）就在榜名右边那颗日期胶囊上转成警示色并写「滞后 N 天」，面板顶部再出一条横幅点名是哪几榜停更、提示以官网当日页面为准；统计栏多出一格「最旧一榜 滞后 N 天」，横幅只在真有滞后榜时出现。实测当前 6 榜共 **90 条、30 个国内模型上榜**（每榜都齐 国际 10 + 国内 5），各榜数据日期：综合总榜 2026-12-10（滞后 0 天）、逻辑推理/视频/图像/语音 2026-12-08（滞后 2 天）、代码编程 2026-11-04（滞后 36 天，唯一触发横幅的一榜——日更镜像的 `coding_index` 全是 null，代码榜目前只能来自停更镜像的 `livecodebench.json`，0–1 准确率按百分比显示）。代码编程旧上游 `llm/aa-coding.json` 自 2026-11-04 起是空榜（0 个模型），已不再请求。少于 4 个榜抓取成功则保留旧数据。可用 `AIFXB_RANK_MIRROR` 覆盖兜底镜像的 raw 基址（现在是不带 `/data` 的仓库根，仅影响兜底那一路）；`AIFXB_RANK_ONLY=1` 只重抓排行、其余四个看板整批沿用旧快照（含 `generated_at`），本机补排行数据零 token。
- `.github/workflows/update-snapshot.yml`：每天北京时间 **00:00 自动运行一次**（cron `0 16 * * *` UTC），先装依赖并编译 core，再生成快照，有变化才 commit+push，推送即触发线上重新构建部署。也可在 Actions 页面手动触发。注意 GitHub 的定时触发只保证「每天一次」、不保证准点（实测延迟过 27 分钟和 4 小时 22 分），所以放在零点：即使延后几小时也仍在夜里跑完。
- 前置条件：仓库 Settings → Secrets and variables → Actions 里添加 `DASHSCOPE_API_KEY`（百炼 API Key）。Key 只存在 Secret 里，不进入仓库任何文件。
- 本地手动跑一次：
  ```bash
  npm run build:core
  AIFXB_API_KEY=sk-xxx node tools/generate-snapshot.mjs
  ```

## 凭据与抓包

全站没有后端，所以「Key 会不会被抓走」这件事只有三个面：**请求发到哪**、**Key 放在请求的哪个位置**、**谁有机会读到它**。

- **本站只有三个出站请求**：`服务商 /chat/completions`（或 `/messages`）、`服务商 /models`、本站 `data/snapshot.json`。前两个由访客浏览器直接发给服务商，第三个不带任何凭据。没有"先把 Key 交给我们服务器再转发"这一步，Cloudflare 边缘、本站日志里自然也不会有它。
- **Key 只进请求头，不进 URL**：`Authorization: Bearer …`（Anthropic 档为 `x-api-key`）。查询串会被代理日志、Referer 链路和浏览器历史原样抄走，头不会。
- **头是 TLS 加密的**：证书由浏览器自己校验，链路上没有中间服务器解密，抓包只能看到连了哪个域名，看不到头部内容。
- **站长的 Key 只活在构建期**：GitHub Actions 从仓库 Secret 读进环境变量 → Node 脚本发一次服务商请求 → 产物只剩一份静态 JSON。它不进仓库文件、不进构建产物、不进日志（脚本只打印错误与 token 计数，且 GitHub 会自动掩码 Secret）。
- **自定义网关强制 https**：`baseUrlError()` 只接受 `https://`，以及本机回环的 `http://127.0.0.1|localhost|::1`（流量不出网卡）。填明文公网地址会在「保存 / 测试连接 / 拉取模型」三处都被拦下，并把原因写在提示里，不会静默把 Key 发出去。
- **模型输出不能执行脚本**：控制台组件不用 `innerHTML` / `dangerouslySetInnerHTML`，返回文本一律经 React 转义，堵掉"用一段回答把用户 localStorage 里的 Key 读走"这条 XSS 路径。

**诚实的边界**：localStorage 不是保险箱。同一台电脑上的恶意软件、装了读 DOM 的浏览器扩展、以及企业里装了受信任根证书的 TLS 拦截代理，都可能看到明文 Key——这是浏览器直连方案的固有前提，不是我们能"配置"掉的。所以默认路径是**快照模式：访客不提供任何 Key**，凭据根本不进入这条链路；要用自己的 Key 就别在公用或被监控的设备上开。

## 部署

线上是 **Cloudflare Workers 的「静态资产」项目**（不是 Pages —— 概览页那句「Metrics 不适用于仅包含静态资产的 Workers」就是证据），Git 绑定与自定义域 `3ecat.me` 都挂在这个 Worker 上。它靠仓库根的 **`wrangler.jsonc`** 知道要上传哪个目录、脚本入口与 KV 绑定：

```jsonc
{
  "name": "ai-fxb",
  "main": "worker/index.js",
  "assets": { "directory": "./dist", "not_found_handling": "none", "binding": "ASSETS" },
  "kv_namespaces": [{ "binding": "LATE_KV", "id": "<你的 KV Namespace ID>" }]
}
```

- `/api/late` 走 `worker/index.js`（迟到名单读写，见「今日迟到名单」），其余路径命中 `dist/` 里的静态文件由 assets 直接返回，不经过 Worker 脚本。
- `LATE_KV` 的 Namespace ID 已填进仓库里的 `wrangler.jsonc`（命名空间 `xchj-late`）；两个口令 Secret 还需按「今日迟到名单」一节在 Cloudflare 后台配置，否则 `/api/late` 返回 503（静态页面不受影响）。

Cloudflare 侧需要且只需要两个字段（设置 → 构建 → 构建设置）：

- **构建命令（Build command）**：`npm run build` —— 先产出 `dist/`，否则 `wrangler deploy` 会因为目录不存在而失败
- **部署命令（Deploy command）**：保持 `npx wrangler deploy` —— 它读上面的 `wrangler.jsonc`，没有这份配置就会报「detection logic has been run in the root of a workspace」
- **Node 版本**：仓库根 `.node-version` 已写 `20`，CF 会读它选运行时（构建日志里 `nodejs@20.20.2` 就是它生效）
- 没有「输出目录」这个字段可填：Workers 项目的资产目录只认 `wrangler.jsonc`

`scripts/assemble.mjs` 把五个 app 的产物拼成发布目录：`apps/resume/dist` → `dist/`（根路由），`apps/console/dist` → `dist/ai-fxb/`，`apps/learn/dist` → `dist/learn/`，`apps/exam/dist` → `dist/exam/`，`apps/late/dist` → `dist/late/`，并带上根目录的 `_headers`。产物不入库（`.gitignore` 已忽略 `dist/`）。子路径完全由各 app 的 vite `base` 决定，`wrangler.jsonc` 不用改。

## 教资冲刺台（`/learn`）

只保留一件事：**漳州高中信息技术教师资格三科笔试**。打开就是锁屏，输入密码才解得开。

- 科目：301 综合素质（中学）、302 教育知识与能力（中学）、415 信息技术学科知识与教学能力（高级中学）。
- 功能：三科冲刺总览、26 章讲义、85 道配套练习、即时判分与解析、参考答案与评分点、错题本、三科各一套 120 分钟限时模拟。
- 进度：章节完成、选择题结果、开放题自评、答案草稿和模拟成绩只保存在当前浏览器 localStorage（`learn-cert-progress-v1`），不传服务器；清除浏览器数据会一并清除。
- 日期边界：截至 2026-11-28，2027 年上半年福建报名、漳州考区和笔试日期均未公布。页面目标写“2027 上半年，按 4 月做准备”，并提示以官方公告为准；福建 2026 上半年笔试是 3 月 7 日，不能据此推定 2027 也在 4 月。
- 模拟卷按近年常见题量编排，不是真题，也不代表 2027 官方承诺。三科大纲与福建公告链接放在页内“官方来源”。

原来的公开课件区、学生版，以及私密区里的试讲准备、学生相处、知识地图都已移除。**旧链接不留死链**：

- `#/c/<课件号>`、`#/s/<课件号>`、`#/private` → 回到教资冲刺台。
- `#/prep`、`#/students`、`#/map`、`#/private/<旧视图>` → 统一落到 `#/cert`。
- `/learn/student/...` → 由 `apps/learn/public/student/index.html` 跳转桩并回 `/learn/`。

教资内容走**构建时加密**：

- 仓库是 **public**，而站点没有后端，所以“输密码才能看”不能写成前端判断——那样等于没锁。
- 明文只存在本地：`apps/learn/content/private/cert.json`（已被 `.gitignore` 忽略，永远不会进仓库）。
- `tools/build-learn-content.mjs` 只接收这一份文件，用 PBKDF2-SHA256（210 000 次迭代）派生密钥，再以 AES-256-GCM 加密，写出唯一入库产物 `apps/learn/public/data/content.json`。
- 浏览器端 `src/lib/crypto.ts` 同样派生再解密。密码不对时 GCM 认证标签校验失败，什么都解不出来。
- 密码只从环境变量 `AIFXB_LEARN_PASSWORD` 读，不写进任何文件、不设 CI Secret。云端构建只搬运已加密的 `content.json`。
- 解锁状态放 `sessionStorage`（`learn-pw-v1`），关掉标签页就没了；点“退出”立即清掉。
- 页面骨架与固定说明文字在 public 仓库中可见；加密保护的是具体学习内容、参考答案和个人计划，不是“有这个页面”这件事。

改内容与发布：

```bash
cd /d D:\ai-fxb
# 1. 改 apps/learn/content/private/cert.json
npm run learn:check   # 校验三科题量、答案、章节引用与写作字数
set AIFXB_LEARN_PASSWORD=<你的密码> && npm run learn:data   # 本地重新加密
npm run build:learn && node scripts/assemble.mjs && npm run preview   # 本地验证 /learn/
git add apps/learn/public/data/content.json && git commit && git push
```

忘了跑 `learn:data` 会导致线上仍是旧内容：构建和推送都成功，但入库密文没变。脚本只接受 `cert.json`，防止已移除的旧页面再次被加密发布。

**明文丢了怎么办**：`content/private/` 从未入库，换机器或删过就没了。线上密文仍可解密阅读，但要修改内容需要先解回明文；加密脚本只负责加密方向。

## 今日迟到名单（`/late/`）

厦门市信成火炬高级中学的「今日迟到名单」公示页：白色纸张样式，右上角是学校 logo 角标，标题默认「今日迟到名单」（开启展示昨日后改为「近期迟到名单」）加当天日期，下面按班级列出「高一（1）班 合计（N）人：姓名、姓名」。**查看要口令**（名单含学生真实姓名，不在公开页面里裸奔）。

**宽屏 / 户外 LED 大屏适配**：窗口宽度 ≥1100px 时自动切成大屏版式——整页铺满屏幕、字号随屏宽屏高放大、名单按宽度分 2 / 3 / 4 列排布（≥2300px 三列、≥3300px 四列）；名单始终按班级人数从多到少排序。宽屏页眉右侧（校徽左边）显示放大的红色时钟（时:分:秒，每秒读取电脑当前时间换算成北京时间并自增，对齐整秒跳变，切回页面立即校准，各位数字固定等宽不抖动），日期改在页脚左下角以灰色显示（带星期），原来的「数据更新于…每 60 秒自动刷新」提示已去掉。宽屏下每个班单行显示，班级名与「合计（N）人」固定，学生姓名字号比班级名更大，放不下时该条姓名部分自动循环横向滚动（两端停顿、渐变提示还有内容），放得下则静止显示；名单行数多到超出一屏时会自动逐步缩小字号与行距（`--fit`）保持整份名单一屏显示。1080p 下 14 个班两列单行正好铺满；手机与平板仍是原来的窄卡片样式（姓名自动换行）。LED 屏用浏览器全屏（F11）打开 `/late/` 即可。

**每天 9 点拿到迟到名单后怎么更新（秒级生效，不需要重新部署）**：

1. 打开 `https://3ecat.me/late/#admin`（浏览页右下角也有「管理」入口），输入**管理口令**；
2. 把 9 点拿到的名单直接粘贴进编辑框，格式就是现成的通知格式，每行一个班：
   ```
   高一（1）班 合计（10）人：薛平、陈丽、高雄、xx、xx
   高二（2）班 合计（2）人：xx、xx
   ```
   标题行「今日迟到名单：」会跳过；不带冒号也能识别（如 `高一七班 夏琳奇`、`高一 一班张思耀`、`高一一班黄子轩`）；班级写法自动统一成「高一（1）班」（高一1班 / 高一一班 / 高一(1)班 / 高一 一班 / 高二十二班 都能认）；同一班分多行粘贴会自动合并并去重；姓名后紧跟的入校时间（如 `李仕星 7.58分入校`、`高心宸 7.51  分入校`、`胡琳涵 8.00分 入校`、`陈宇豪 7点33分入校`）会跟随该同学显示、不算作单独一人；姓名中间用多个空格排版的（如 `林  晨`、`胡  斌`、`王  森`）会合并成一个姓名；「合计（N）人」会自动按实际列出的姓名人数重算，原文写的合计与姓名数对不上时预览里会给出黄色警告；今日无人迟到就留空直接发布；
3. 看一眼识别结果预览，点「发布更新」——数据写入 Cloudflare KV，展示页最多 60 秒自动刷新出来（刷新页面立即看到），**不触发 Cloudflare 重新构建**。

**跨天自动清空并留存昨日记录**：名单按天归档，存 KV 键 `late:hist:YYYY-MM-DD`。到了新的一天（按北京时间），展示页只显示当天名单，昨天及更早的名单不再出现在大屏上，而是自动归档保存；接口读取 `late:current` 时如果发现日期已不是今天，也会先把旧名单写入历史再清掉 `late:current` 并返回 404。没有任何当天数据时显示「今日暂无迟到名单」，当天名单为空时显示「今日无人迟到」。历史记录随时可以调出：管理页「历史记录」列出有记录的每一天（班级数、总人数、更新时间），点「调出」可查看当天完整名单，点「载入编辑框」可把历史名单填回编辑框再修改发布；脚本可用 `GET /api/late?date=YYYY-MM-DD` 调取任意一天的记录。展示页每 60 秒静默刷新一次，切回标签页时也会立即刷新，适合挂在教室大屏上。

**昨日名单有误可单独更正**：管理页有「昨日迟到名单粘贴区域」（打开时自动载入昨日已有名单），粘贴正确内容后点「更正昨日名单」即可；留空点击按钮表示「昨日无人迟到」。更正通过 `PUT /api/late/history` 只更新昨日历史记录（`late:hist:YYYY-MM-DD`），**不会改动今日已发布名单**；展示页 60 秒内（刷新立即）同步更正后的昨日内容。

**近期 + 昨日同屏展示（可选开关）**：管理页「展示昨日名单」开关（默认关闭，设置存 KV 键 `late:settings`）打开后，展示页标题改为「近期迟到名单」，**上方为今日、下方为昨日**；每段标题行显示日期、星期与人数（如「12月23日 星期三 迟到 5 人」「12月22日 星期二 迟到 27 人」），下面直接展示该日自己的班级名单。两段高度按各自迟到人数动态分配比例（如今日 5 人、昨日 27 人时今日占小部分、昨日占大部分），昨日有数据时始终保留最小高度；昨日名单沿用与今日一致的红边样式，通过日期标题区分，昨日没有名单记录（或记录为空）时不显示昨日区块（标题仍为「近期迟到名单」）。宽屏下两段名单共用 2 / 3 / 4 列排布，并随 `--fit` 自动缩放保持一屏显示；手机端自动上下排列。管理页保存开关后会提示状态，展示页 60 秒内同步（刷新立即看到）。同时提供 `GET / PUT /api/late/settings` 接口（`PUT` 请求体 `{"showYesterday": true|false}`）。

也可以用脚本直接推（同样不触发重新部署）：

```bash
curl -X PUT https://3ecat.me/api/late \
  -H "Authorization: Bearer <管理口令>" -H "Content-Type: application/json" \
  --data '{"date":"2026-12-22","classes":[{"name":"高一（1）班","students":["薛平","陈丽"]}]}'
```

**接口与口令**（`worker/index.js`，当天名单存 KV 键 `late:current`，每日历史存 `late:hist:YYYY-MM-DD`，展示设置存 `late:settings`）：

| 方法与路径 | 鉴权 | 说明 |
| --- | --- | --- |
| `GET /api/late` | 请求头 `x-late-pass: <查看口令>`，或 `Authorization: Bearer <管理口令>` | 返回当天 `{ date, classes, total, updatedAt }`；如果存的不是今天的名单，自动归档到历史并清空，返回 404；口令错 401 |
| `GET /api/late?date=YYYY-MM-DD` | 同上 | 调取指定日期的历史记录；格式不对 400，没有记录 404 |
| `GET /api/late/history` | 同上 | 返回 `{ dates: [{ date, classes, total, updatedAt }] }`，按日期从新到旧 |
| `GET /api/late/settings` | 同上 | 返回 `{ showYesterday }`（默认 `false`） |
| `PUT /api/late/settings` | `Authorization: Bearer <管理口令>` | 保存展示设置，请求体 `{ showYesterday: true\|false }` |
| `PUT /api/late`（`POST` 同） | `Authorization: Bearer <管理口令>` | 校验后写入 KV：当天记到 `late:current`，同时写入/更新该日 `late:hist:YYYY-MM-DD`；若之前 `late:current` 是别的日期，先归档旧日期再覆盖；`date` 必须是 `YYYY-MM-DD`，每个班最多 200 个姓名；请求体上限 64 KB |

- 口令在服务端用 SHA-256 摘要做定长比较，查看口令只能读、管理口令可读可写；两个口令都只从 Worker Secret 读，不进仓库、不进前端产物。
- 查看口令存 `sessionStorage`（`late-view-pass-v1`），关掉标签页即失效；管理口令同理（`late-admin-token-v1`）。页面不提供「记住口令」。
- 接口响应一律 `Cache-Control: no-store`；`/api/late` 不命中静态资产，由 `wrangler.jsonc` 的 `main: worker/index.js` 处理，其余请求由 `assets` 目录 `dist/` 直接托管。

**首次部署要做的一次性配置**（在 Cloudflare 后台，照做一次即可）：

1. **创建 KV 命名空间**：Cloudflare 后台 → Storage & Databases → KV → Create a namespace，名称 `xchj-late`，其 **Namespace ID** 已填进仓库根 `wrangler.jsonc` 的 `kv_namespaces[0].id`（绑定名是 `LATE_KV`，不要改）；
2. **设置两个 Worker Secret**：Cloudflare 后台 → Workers & Pages → `ai-fxb` → Settings → Variables and Secrets，分别添加加密变量 `LATE_VIEW_PASSWORD`（查看口令）和 `LATE_ADMIN_TOKEN`（管理口令）。**两个口令要设成不同的值**；
3. 把含 `wrangler.jsonc` 与 `worker/index.js` 的代码推到 `main`，云端构建会自动部署 Worker 脚本与 `/late/` 页面。之后更新名单只需第 1 节里的粘贴+发布，不再依赖 GitHub。

本地调试：`npm run dev:late` 或 `npm run preview` 都会在本地用内存 KV 跑同一个 worker，默认查看口令 `dev-view`、管理口令 `dev-admin`，可用环境变量 `LATE_VIEW_PASSWORD` / `LATE_ADMIN_TOKEN` 覆盖。

### 机房内网版（免安装 exe，`192.168.200.199:8080`）

机房电脑不装 Node 也能跑：`npm run build:lan`（先有 `apps/late/dist`）会把 `lan/server.mjs` + `worker/index.js` 用 esbuild 打成一个脚本，再用 Node 20 的 SEA 注入进 `node.exe` 副本，产出 `release-lan/迟到名单机房版/`（已 gitignore，不入库）：

```
迟到名单机房版/
├─ late-server.exe          # 单文件服务（约 67MB，无需安装 Node）
├─ www/late/                # 迟到名单前端构建产物
├─ 启动服务.bat              # 前台运行服务（关闭窗口即停止，适合临时用）
├─ 更新迟到名单.bat           # 打开本机管理页 http://127.0.0.1:8080/late/#admin（服务没开时先自动启动）
├─ 安装开机自启.bat           # 右键以管理员身份运行：注册计划任务 LateListLAN，开机即启动（SYSTEM，不需登录桌面）
├─ 卸载开机自启.bat           # 移除计划任务并停止服务
└─ 说明.txt                  # 给机房电脑旁的纸质说明
```

- 整个文件夹拷到机房电脑（如 `C:\迟到名单内网版\`），右键「安装开机自启.bat」→ 以管理员身份运行即可；访问 `http://192.168.200.199:8080/late/`。若 Windows 防火墙弹窗，允许专用网络。
- 内网版与线上用**同一份 `worker/index.js`**（相同的口令校验、输入校验与返回格式），区别只是 KV 换成本机 `data/late.json` 文件，重启不丢；静态页面 `www/late/` 与线上同一次构建的产物。
- 在服务器本机用 `127.0.0.1:8080` 更新，改的就是 `192.168.200.199:8080` 展示的同一份数据（同一进程、同一个数据文件）；在局域网其他电脑上更新则直接打开 `http://192.168.200.199:8080/late/#admin`。
- 首次启动自动生成 `config.json`：`viewPassword`（查看口令）、`adminToken`（管理口令）、`port`（默认 8080），并在控制台打印；改完后重启服务生效。端口可用 `late-server.exe --port N` 临时覆盖。
- 无代号签名警告：exe 是用官方 `node.exe` 注入 SEA blob 得到的，Windows SmartScreen 可能提示未知发布者，选「仍要运行」即可。

## 统一考试（`/exam` 正式考试 + 教师端）

模拟考原来只有「本机自判」的练习模式；`#/formal` 与 `#/teacher` 是加在其上的**统一考试**：题目、判分、时限全部由服务端控制，练习模式各页（`#/list` `#/cover` `#/exam` `#/result` `#/print`）不受影响。本版只做信考单项选择题。

- **学生端 `#/formal/:examId`**：入口（学考身份标识 + 考试口令 → 考试须知 → 开始）→ 答题（15 秒自动保存、断网/刷新同设备续答、倒计时到点自动交卷）→ 成绩（当场总分与逐题对错，老师公布解析后可见答案与讲解）。会话 token 存 `localStorage`，题目缓存存 `sessionStorage`。
- **教师端 `#/teacher`**：管理口令登录后五个页签——名单（粘贴批量导入/筛选/停用）、题库（单题编辑 + JSON/CSV 批量上传，42 套信考题共 1619 题已可一键导入）、组卷（勾题排序、每题改分值）、考试管理（建考草稿→发布快照冻结→结束→公布解析→重置单人→删除）、成绩统计（总览/班级/年段/学生/题目/考点 + 六类 CSV 导出，及格线动态调整即时重算）。
- **服务端 `worker/exam.js`（`/api/exam/*`）**：挂在现有 Worker 上，数据存 D1（SQLite）：`exam_students / exam_questions / exam_papers / exams / exam_attempts / exam_answers` 六表（`worker/migrations/0001_exam.sql`）。口令与会话 token 只存 SHA-256 哈希；交卷在服务端判分并展开逐题明细；时间一律为服务端北京时间字符串；发布时对试卷做快照，之后改题库不影响进行中的考试。

### 本地联调（无 wrangler 也能跑全链路）

本机没有独立 node 时用 Qoder 自带 Electron 顶替（下例假定直接有 `node` 亦可）：

```bash
# 1. 本地 D1 模拟（node:sqlite，数据落 .local/exam-dev.sqlite3，端口 8799）
ELECTRON_RUN_AS_NODE=1 "/d/Qoder CN/Qoder CN.exe" tools/exam-worker-local.mjs
# 2. 导入 42 套信考选择题到题库（可加 --dry / --out 离线导出）
ELECTRON_RUN_AS_NODE=1 "/d/Qoder CN/Qoder CN.exe" tools/exam-bank-push.mjs
# 3. 前端（5180，vite 已把 /api 代理到 8799）：打开 http://127.0.0.1:5180/exam/#/teacher
ELECTRON_RUN_AS_NODE=1 "/d/Qoder CN/Qoder CN.exe" node_modules/vite/bin/vite.js --port 5180
# 回归：200 人并发进入/保存/集中交卷 + 全流程断言（38 项）
ELECTRON_RUN_AS_NODE=1 "/d/Qoder CN/Qoder CN.exe" tools/exam-simulate.mjs
```

本地默认管理口令 `local-exam-admin-2026`（环境变量 `EXAM_ADMIN_TOKEN` 可覆盖），仅存在于本地库。

### Cloudflare 一次性配置（上线前手动做一次）

1. ~~创建 D1~~ 已完成：`xchj-exam` 已建，Database ID `5f461c83-be84-4f7e-8028-66548ad14257` 已回填 `wrangler.jsonc`；
2. ~~执行迁移~~ 已完成：`worker/migrations/0001_exam.sql` 已在后台 D1 Console 远端执行（6 张 `exam_*` 表就绪）；
3. 设置 Worker Secret `EXAM_ADMIN_TOKEN`（后台 Workers & Pages → ai-fxb → Settings → Variables and secrets → Add secret）——这就是教师端管理口令，仓库与日志里都不出现；
4. 推送部署（GitHub 自动构建即可）；
5. 把题库灌进线上：`EXAM_ADMIN_TOKEN=<管理口令> node tools/exam-bank-push.mjs --base https://3ecat.me`（先跑 `--dry` 核对条数）。

## 目录结构

```
ai-fxb/
├─ package.json               # workspace 根:build / build:learn / build:lan / learn:data / dev:* / preview / typecheck
├─ _headers                   # Workers 静态资产响应头:缓存策略(注意 CF 按顺序匹配,后写的同头规则覆盖前面的)
├─ wrangler.jsonc             # Cloudflare Workers 部署配置:资产目录 = dist + Worker 入口 + KV 绑定 + D1 绑定 EXAM_DB(已指向 xchj-exam)
├─ 启动.bat                    # Windows 双击:装依赖 → 构建 → 起本地服务器 → 开浏览器
├─ worker/
│  ├─ index.js                # 后端接口路由:/api/late(迟到名单,Workers KV)与 /api/exam/*(统一考试,转交 exam.js)
│  ├─ exam.js                 # 统一考试接口:名单/题库/组卷/考试/判分/统计/CSV 导出(D1,北京时间)
│  └─ migrations/0001_exam.sql # D1 建表:exam_students/questions/papers/attempts/answers + exams
├─ lan/
│  ├─ server.mjs              # 机房内网版服务(静态页面 + 复用 worker/index.js,数据存 data/late.json)
│  └─ bat/                    # 机房版 bat 模板:启动服务 / 更新迟到名单 / 安装·卸载开机自启 / 说明.txt
├─ scripts/
│  ├─ assemble.mjs            # 五个 app 的 dist 拼装成发布目录 dist/
│  ├─ preview.mjs             # 本地静态服务器(服务 dist/,默认 0.0.0.0:5178;含内存 KV 版 /api/late)
│  └─ build-lan.mjs           # 打包机房内网版:esbuild + Node SEA → release-lan/迟到名单机房版/
├─ packages/
│  └─ core/                   # @ai-fxb/core:提示词、归一化、稳定 id、合并规则(浏览器与快照脚本共用)
├─ apps/
│  ├─ resume/                 # 简历站(Vite + React,base = /)
│  ├─ console/                # AI 窗口(Vite + React + TS,base = /ai-fxb/)
│  │  ├─ index.html
│  │  ├─ public/data/snapshot.json    # 公开快照(由 Actions 生成,不手工编辑)
│  │  └─ src/
│  │     ├─ main.tsx          # 入口:?admit=true 时给 <html> 加 .admit
│  │     ├─ components/       # 外壳、各板块面板(含已下线的 NewsPanel)、三个弹窗
│  │     ├─ lib/              # settings/store/api/generate/snapshot/demo
│  │     ├─ net/              # 情报蛛网页签 + vendor/spider(MIT 第三方动画层)
│  │     ├─ three/            # 3D 背景(three.js 从 npm 取,动态 import)
│  │     └─ styles/console.css
│  ├─ learn/                  # 教资冲刺台(Vite + React + TS,base = /learn/,不依赖 @ai-fxb/core)
│     ├─ content/private/cert.json     # 三科教资明文 —— 已 gitignore,只留本机
│     ├─ public/data/content.json      # cert.json 加密后的唯一入库产物,浏览器用它解密
│     ├─ public/student/index.html     # 旧学生版链接的跳转桩(/learn/student/ → /learn/)
│     └─ src/
│        ├─ components/       # Gate(锁屏)/Quiz(练习)/MockExam(限时模拟)
│        ├─ views/            # Cert(三科备考工作台)
│        ├─ lib/              # crypto(解密)/store(路由+门禁)/progress(本地进度)/types
│        └─ styles/learn.css
│  └─ late/                   # 今日迟到名单(Vite + React + TS,base = /late/,不依赖 @ai-fxb/core)
│     ├─ public/logo.png      # 学校 logo(与模拟考共用同一枚校徽)
│     └─ src/
│        ├─ components/       # LateView(口令门+名单展示)/AdminPage(管理页:粘贴预览+发布)
│        ├─ lib/              # api(调 /api/late)/parse(名单文本解析)/date(北京时间)/types
│        └─ styles/late.css
├─ tools/
│  ├─ generate-snapshot.mjs   # 每日快照生成脚本(GitHub Actions 调用)
│  ├─ check-learn-content.mjs # 校验三科章节、题目、分值与模拟卷引用
│  ├─ build-learn-content.mjs # 把 content/private/cert.json 加密成 public/data/content.json(本地跑,不进 CI)
│  ├─ exam-worker-local.mjs   # 统一考试本地联调:node:sqlite 模拟 D1,端口 8799(数据落 .local/)
│  ├─ exam-bank-push.mjs      # 把 42 套信考选择题(1619 题)批量导入题库(本地或线上)
│  └─ exam-simulate.mjs       # 200 人并发进入/保存/交卷 + 38 项全流程回归断言
└─ .github/workflows/
   └─ update-snapshot.yml     # 每日定时生成快照并提交
```

## 说明

- 请通过 `http://127.0.0.1:5178` 访问，不要用 `file://` 直接打开 HTML，否则浏览器跨域限制会导致接口调用失败。
- 本项目为个人本地工具，API 调用按你自己的千问 token 计费。
- **首屏只加载正文**：`three.js`(172KB gzip)只为装饰性 3D 背景服务，不在首屏请求——页面 `load` 后走空闲队列才动态 `import`；关掉 3D 时完全不下载。蛛网动画层(`net`)是独立懒加载 chunk，它那个页签目前下线（`SHOW_NET_TAB=false`），正常情况下访客不会拉到。构建按 `react`/`three` 拆了 chunk，两个 app 的 React chunk 内容一致、哈希相同，跨路由只下载一次。
- `_headers` 负责缓存策略：`/assets/*` 与 `/ai-fxb/assets/*`、`/learn/assets/*`、`/late/assets/*` 带 content-hash，给一年 `immutable`；首页、`/ai-fxb/data/snapshot.json`、`/learn/data/content.json` 与 `/late/` 每次回源（保证当天快照与最新内容可见）；其余 5 分钟 + `stale-while-revalidate`（国内到边缘节点一次往返 1~8 秒，能不回源就不回源）。`/api/late` 的响应头由 Worker 直接设为 `no-store`，不受 `_headers` 影响。
- `/learn` 的页面：`/learn/` 这一张只保留 `#/cert`，不带 hash 也进入教资冲刺总览。hash + 静态目录，托管端不用配任何重写规则；从前的 `#/c/<课件号>`、`#/s/<课件号>`、`#/prep`、`#/students`、`#/map`、`#/private/<视图>` 和 `/learn/student/` 都还会跳，发出去的链接不会变死链。
- localStorage 键名沿用旧版（`ai-fxb-settings-v1` / `ai-fxb-cache-v4` / `ai-fxb-models-v1` / `ai-fxb-usage-v1` / `ai-fxb-3d`），改造前配好的 Key、缓存与用量统计不会丢；教资学习进度另用 `learn-cert-progress-v1`，与旧折叠键互不影响。
