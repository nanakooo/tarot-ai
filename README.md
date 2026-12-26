# 牌语 · 源码和学习指南

第一次运行建议用轻量版。React 负责抽牌和展示，Python 负责查牌意、组织提示词和调用模型。内置 SQLite 有 78 张塔罗牌和 34 张雷诺曼牌和 64 张易经牌。只运行塔罗应用时无需启动 Java 或安装 MySQL。

## 先跑起来

安装并启动 Docker Desktop 或带 Compose V2 的 Docker Engine。解压后在能看到本文件和 docker-compose.yml 的目录打开终端。原压缩包里的个人配置、Git 历史和构建缓存没有打包进来。

1. Windows PowerShell 运行 `Copy-Item .env.example .env`。macOS 或 Linux 运行 `cp .env.example .env`。已有 .env 时先备份，避免覆盖。
2. 用编辑器打开 .env，填好同一供应商的 LLM_API_KEY、LLM_BASE_URL 和 LLM_MODEL。示例沿用原项目的讯飞地址和模型名，请按自己的账号权限核对。只想试抽牌可以先留空密钥。
3. 在根目录运行下面的命令。首次构建要下载镜像和依赖，需要联网。

```sh
docker compose config -q
docker compose up -d --build
docker compose ps
```

打开 [牌语](http://127.0.0.1:4173) 和 [健康检查](http://127.0.0.1:4173/api/health)。轻量版正常时应有 knowledge.driver 为 sqlite、available 为 true、cards 为 176。llm.configured 只代表填了密钥。抽一张牌并点击解读，才能确认供应商、余额和模型权限可用。

[Docker 部署、升级和排错](deploy/README.md) 介绍完整版、旧项目迁移、日志和数据卷。原有前端的 WorkBuddy 云端公开配置和统计脚本保留，游客档案和聊天保存在浏览器。登录及云端同步依赖原云项目的设置。清除站点数据会丢失本机记录。

## 跟踪一次解读

可以按下面的顺序打开文件，在每个入口打断点。例子用“要不要跳槽”抽到一张愚者逆位。

| 步骤 | 文件和函数 | 可以观察什么 |
| --- | --- | --- |
| 1. 抽牌 | frontend/src/decks.js 的 buildSpread | 浏览器确定牌、位置和方向。重试只重复请求 |
| 2. 发消息 | frontend/src/chat.js 的 buildRequestBody | context 中的 id 是 major-0，isReversed 是 true。历史限长但保留本轮牌面 |
| 3. 控制界面 | frontend/src/useReading.js 的 requestReading | 请求序号阻止旧回复写入新对话。临时气泡与正式存档分开 |
| 4. 接口校验 | agent/app/schemas.py 和 routes/chat.py | FastAPI 将 JSON 转成 ChatRequest，再执行限流和格式检查 |
| 5. 查资料 | agent/app/knowledge.py 的 lookup | 一次连接查询正逆位、牌面意象、元素、场景、组合与原则。按 deck 和 id 过滤，避免串牌 |
| 6. 选场景 | agent/app/intent.py 的 classify 和 ranking.py 的 best_topic | 将问题场景和提问意图分开，例如“抢到补货”属于购物场景、“能不能”属于结果型。明确新场景不会被强行套入工作/财务释义 |
| 7. 组装提示 | agent/app/prompts.py 的 build_messages | 系统规则、领域策略、意图策略、牌阵结构及少量示例动态组合。称呼和牌面只作为数据 |
| 8. 调模型 | agent/app/llm.py 和 agent.py | 普通和流式共用 generate。同步查库放在线程内，避免堵住其他流式请求 |
| 9. 核对回复 | agent/app/report.py、guard.py、quality.py | 校验报告结构、真实牌面及明显的内容重复或场景错误；共享一次重写额度 |

普通接口 POST /api/llm/chat 返回 JSON。POST /api/llm/chat/stream 按 SSE 事件返回。meta 表示模型信息，delta 是新增的文字，reset 要清空草稿，done 才能存档，error 触发重试提示。流式过程中可能短暂显示稍后被改写的内容。规则检查无法判断全部语义错误。

### 想调 AI 时改哪里

- 想调整回答语气、长度或追问方式，改 prompts.py。只调整创造性可先在 .env 改 LLM_TEMPERATURE，再重建容器配置。前端不再写死 0.4。
- 想增加场景或提问方式，改 intent.py 中的分类词表和对应策略，并在 agent/tests/test_intent.py 添加回归问题。它是轻量规则识别，并非完整的语义分类器；不明确时保守处理。
- 专业解读补充词库维护在 agent/app/tarot_profiles.py：78 张牌，156 个独立方向解读及 78 条解释边界。SQLite/MySQL 仍保存牌面事实和基础知识，补充词库按牌 ID 与当前方向读取，不改变数据库原有结构；雷诺曼不使用塔罗正逆位资料。
- 原创解读案例维护在 agent/app/reading_cases.py。每条包含场景、意图、牌组、牌阵、顺序、方向、相似问法、核心解读、象征依据和实际行动。仅严格命中相同牌面与近似问题时取最高相似度的一条；否则沿用原动态提示词。不记录真实用户历史。
- 知识检索先安排所有实际抽到的牌的基本释义、方向专业解释、牌面意象，再按剩余字符预算补充场景及组合。经典图像与花色象征参考 [V&A 塔罗历史](https://www.vam.ac.uk/articles/tarot-cards/) 与 [A. E. Waite, The Pictorial Key to the Tarot](https://en.wikisource.org/wiki/The_Pictorial_Key_to_the_Tarot)。本项目的现代场景解读与案例为原创反思指南，不是历史原文、经验证的预测模型或临床/金融意见；体系之间也存在差异。
- 维护后运行 `python -m unittest agent.tests.test_kb_depth -v`，核对全部牌覆盖、案例元数据、正逆位、跨场景和多牌顺序约束；完整接口回归请用 `python -m unittest discover -s agent/tests -v`。
- 单张牌的 synthesis 字段可留空；有内容时展示为“现实变量”，多张牌仍展示“牌面联系”。旧报告保持兼容。quality.py 用明显的文本相似度和少量场景规则检查重复/跑题，不调用第二个评审模型；只在明确质量问题时使用已有的一次重写机会，不能保证所有生成内容都准确或自然。
- 想增加同义问法，改 ranking.py 的 HINTS。例如给工作主题补“转岗”。本地向量是中文双字词频，余弦相似度衡量用词重合，领域词加分。每张牌取一个场景，分数不超过 0.06 时回退通用资料。它无需额外模型或向量数据库，对没有共同词的近义句能力有限。
- 想改牌面，先看 frontend/src/decks.js 和 tools/build_kb_supplement.py。后者会覆盖部分基础牌义。下列操作会重新生成文件，先保存自己的定制内容，按顺序在项目根目录执行。

```sh
node tools/export-decks.mjs
python tools/build_kb_supplement.py
python tools/build_sqlite_kb.py
python tools/build_kb_supplement.py --check
```

重建 SQLite 后还需重新构建镜像。当前种子有 393 条场景、38 条组合和 7 条笔记。已有 MySQL 卷不会随源码更新，详见部署指南。

## Java 从哪开始读

原项目的 backend 是独立的旧饮食模块。塔罗页面的游客档案和云档案不调用这个模块。为保留旧接口和数据表，包名 com.shike.meal 和表名保持不变。推荐从一条新增记录开始，文件都在 backend/src/main/java/com/shike/meal 下。

1. MealController 接收 POST /api/meals。@RequestBody 把 JSON 转成 MealRequest，@Valid 检查日期、餐次和长度。
2. MealService.create 处理空分量和多余空格。@Transactional 把一次写操作包进事务。
3. MealRecord 是表的一行。MealRecordRepository 继承 JpaRepository，调用 save 就能保存。查询方法名中的 By 表示筛选条件，OrderBy 表示排序。
4. 回到 Controller，Spring 将保存后的实体转成 JSON。试着把 mealType 改成无效值，观察 400。删除后再删同一个 id 应返回 404。
5. 再读 RecommendationService。先查缓存，未命中再请求独立饮食服务。远程调用期间不占用长事务。原项目未提供 POST /recommend 的实现，未配置 AGENT_BASE_URL 时生成或刷新返回 503。该模块固定使用用户 1，仅适于本机学习。

本机有 JDK 17 和 Maven 3.9 时可单独启动 Java，preview 使用文件型 H2。测试使用独立内存 H2。

```sh
cd backend
mvn clean package
java -jar target/meal-planner-1.0.0.jar --spring.profiles.active=preview --server.address=127.0.0.1
```

在另一个 PowerShell 窗口执行示例，访问的是 Java 端口。

```powershell
$meal = @{ mealDate = '2026-01-01'; mealType = 'lunch'; foodName = '米饭' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8080/api/meals -ContentType 'application/json; charset=utf-8' -Body $meal
Invoke-RestMethod http://127.0.0.1:8080/api/meals
```

## 不用 Docker 的开发方式

需要 Python 3.12 和 Node.js 22.12 以上的 22.x。先准备好根目录 .env。在根目录创建虚拟环境，激活后再装依赖。macOS 或 Linux 将第二行替换为 `source .venv/bin/activate`。

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r agent/requirements.txt
python -m unittest discover -s agent/tests -v
python -m uvicorn agent.app.main:app --env-file .env --port 8000 --reload
```

另开终端，运行以下命令后访问 http://127.0.0.1:5173 。Vite 会把 /api 转发到本机 8000。

```sh
cd frontend
npm ci
npm test
npm run build
npm run dev
```

也可以在构建网页后回到根目录运行 `python -m uvicorn preview_app.main:app --env-file .env --port 3000`，用 3000 端口预览合并后的应用。

## 已验证范围

### 网页版结构化 AI 解读报告

- 首次抽牌、补读待解读牌组会在 `/api/llm/chat` 或 `/api/llm/chat/stream` 上发送 `responseFormat: "report"`，普通追问发送 `"text"`。旧客户端可不传此字段，默认返回普通文字。
- `agent/app/report.py` 用统一规则要求模型输出 JSON，并校验每张牌的 ID、数量、方向、非空内容等。报告标题、牌名、牌位从已经验收的真实牌面补全，不信任模型随意生成的元数据。
- 响应中的 `content` 始终是可阅读的纯文本；报告成功时另有 `report`（版本 1）。SSE 不发送模型原始 JSON，只有最终 `done` 事件携带验收报告；格式错误最多按现有配置重写一次，若最终返回通过牌面检查的完整正文则降级为普通聊天，而非显示半截 JSON。
- `frontend/src/components/ReadingReport.jsx` 展示整体解读、逐张解析、主题/牌面联系、行动建议和反思问题；支持复制、下载文字报告和将反思问题带入追问输入框。报告与本次抽牌 ID 关联，随本机对话及归档保存，历史普通文字仍可显示。
- `frontend/src/report.js` 处理前端报告校验与有界的追问摘要，长对话会保留最近牌阵及对应报告。报告仅供自我觉察参考，没有虚构概率或吉凶评分。检测结构和明确牌面错误并不等于保证语义完全准确。
- 本轮验证：前端 11 项自动化测试、生产构建、4 项独立 Python 报告解析测试及 Python 语法检查通过；完整 FastAPI 集成测试需要安装 `agent/requirements.txt` 后再运行，尚未连接真实模型或完成浏览器实机验证。

### 本轮优化（牌语交互与解读）

- 三张塔罗牌阵新增感情关系、事业发展、行动建议；雷诺曼仍使用自己的背景 / 核心 / 走向布局。
- 手动抽牌与快捷抽牌共存；翻牌完成后可保存牌面，新对话时可以进入本机历史继续追问。历史最多保存 30 段，不会传到云端，共用浏览器需留意隐私。
- 最近牌组及原问题在本地聊天截取时保留；停止或失败后可重新解读，不会重新洗牌。旧历史中已经被截掉的牌面无法恢复。
- Python 使用 `knowledge/cards_seed.json` 验证牌名、ID、牌位与方向。首次有牌解读在完成护栏检查之前不显示模型草稿；因此首字等待可能变长，页面会报告真实的检索、生成和校验状态。
- 新增进程级并发、全局小时请求上限、输出 Token 限制及 SSE 心跳，具体环境变量见 `deploy/README.md`。公开部署仍应增加用户鉴权与共享限流。
- 当前默认仍运行 React + Python + SQLite，Java 的遗留餐食模块没有做破坏性迁移。五张/十张牌阵、云同步和完整商业化业务后端仍是后续扩展项。

以下为上一个版本的运行记录，不能视为本轮修改已完成全部实机验证：

React 构建和 5 项前端测试通过，Python 12 项离线测试通过，Java 2 项 H2 集成测试和 Maven 打包通过。浏览器验证了抽牌、刷新补读、无密钥提示和重置。通过本地模拟的兼容接口核对了真实 LangChain 客户端的普通和流式请求。两份 Compose 文件均通过配置解析。未连接真实付费模型、云账号或 MySQL 实例，未在 Docker 守护进程中构建和启动镜像。


## GSAP 前端动效

项目使用 `gsap` 和 `@gsap/react`，参照 `.agents/skills/gsap-core`、`gsap-react`、`gsap-timeline`、`gsap-performance`。

- 抽牌桌：洗牌时将可见牌收拢、交错、展开；手动抽牌仍是两次点击，快速抽牌按牌位顺序错峰飞入与 3D 翻转。洗牌和飞牌期间禁用重复操作，完成后一次提交对应牌面。
- 动画层独立：扇形布局、洗牌、抬升、悬浮倾斜及翻转使用不同元素；优先对 transform/opacity 做动画，并通过 useGSAP 的作用域清理时间轴。
- 报告：只有当前会话新生成的结构化报告逐段淡入，恢复历史时直接显示。普通流式文本仍使用原打字机。
- 切换页面：仅做短淡入，不对外层施加 transform，避免影响固定定位的输入区及抽牌弹窗。系统开启减少动态效果时跳过非必要动画。

本地开发（先按原有说明启动 API 服务）：

```powershell
cd frontend
npm ci
npm test
npm run dev -- --host 127.0.0.1
```

在浏览器打开终端提示的本地 URL。建议手动回归：初次洗牌、重新洗牌、单牌两次点击、三牌快速抽取、手动抽一张后快速抽剩余牌、翻牌中关闭、移动端拖动、历史报告恢复/分享和系统减少动态效果模式。


## UI Skills 界面优化

参考 ibelick/skills 的 `baseline-ui` 和 `fixing-accessibility` 规范。保留原有 React、CSS 和 GSAP，不新增 UI 框架。

- `frontend/src/ui-polish.css`：集中维护新主题标记、桌面侧边导航、移动导航、首页、牌桌和报告样式。输入区使用 Flex 布局自然占位，不再依赖写死的滚动补偿高度。
- `frontend/src/useModalDialog.js`：原生 dialog 弹窗的打开与关闭，保留 GSAP 牌桌几何测量；用 Escape 处理关闭，浏览器管理弹窗焦点。
- `ChatPage` / `HistoryPage` / `ProfilePage`：首页引导、空记录入口、选择控件的可访问状态。

本地预览：进入 `frontend`，执行 `npm run dev -- --host 127.0.0.1`，并启动原有 API 服务。若端口启动失败，请先确认是否已有 Vite 进程占用，不需修改项目网络配置。

## 易经牌卡（64 卦）

- 三种牌组优先排列：易经、塔罗、雷诺曼。旧偏好一次迁移为易经，保留其他偏好；之后可切换并保存选择。
- 易经独立国风界面、六十四卦图鉴、上/下卦和六爻、大象传、单卦与三卦。三卦是现代「处境 / 关键 / 行动」牌阵，不是传统起卦得到的本卦、互卦、变卦。不推定动爻或正逆位。
- 牌面由用户提供的 ZIP 原图转为 WebP，原始设计及文字不修改。导入工具校验全部 64 个文件名与六爻编码（自下而上）、编号、上下卦映射。
- 古典资料来自用户 gallery.html 及数据表中的大象传，按今本卦序参考 [中国哲学书电子化计划《周易》](https://ctext.org/book-of-changes/zh)、[维基文库《周易》卦序](https://zh.wikisource.org/zh-hans/周易) 和 [国家图书馆《周易》导读](https://www.nlc.cn/upload/attachments/2023-12-01/0932c8ff.pdf)。本项目单独维护的 64 条卦辞/彖传义旨为现代概述而非逐字原典；256 条爱情、工作、资源与选择等释义及 10 组卦间对照是原创建议，不用于事实或吉凶预测。
- 重新导入原始图片：`python tools/import_iching.py`（需 FFmpeg 与原 ZIP）；改写知识后依次执行 `python tools/build_iching_kb.py`、`python tools/build_sqlite_kb.py`。已有 MySQL 卷备份后导入 `deploy/kb_iching.sql`；空卷自动执行。注意原有完整牌库共 176 张。
- 知识库和 Agent API 需与前端同时更新，不能只部署 dist。前端回归：`npm test --prefix frontend`；离线知识库和报告验收：`python -m unittest agent.tests.test_iching agent.tests.test_kb_depth agent.tests.test_intent agent.tests.test_report`。


## V10：二选一牌阵与模型成本保护

- 塔罗牌选择「二选一」后填写两个不同选项，五张牌依次是当前处境、A 的发展、A 的走向、B 的发展、B 的走向。可手抽或自动抽；后端拒绝伪造牌位及非塔罗五张牌阵。
- 持久化用量账本 `LLM_USAGE_DB`（Docker 命名卷 `llm_usage:/srv/runtime`）。模型每次调用（含重试）单独记账；供应商 Usage 标为 `provider`，缺失或中断时标为 `estimated`，不当作真实账单。默认完整响应以获取 Usage；仅确认供应商支持时开启 `LLM_STREAM_USAGE=on`。
- 费用价格通过 `LLM_INPUT_PRICE_PER_MILLION`/`LLM_OUTPUT_PRICE_PER_MILLION`（实际合同每百万 Token 价格，同一币种）配置，未配置时费用显示 null，不虚报零元。账本不保存问题/回复或原始 IP。
- 默认单 IP 每分钟 6 次、每小时 40 次、滚动每日 80 次、并发 1；全站每小时 300 次、每日 600 次、并发 4；每日预估 Token 预算 100 万。已有 `.env` 会覆盖对应默认值。限流拒绝 429，超大请求 413。每日预算为供应商用量与保守预留的混合计数，并非保证账单硬封顶；必要时同时设置供应商控制台额度。反代理应覆盖客户端转发头，禁止直接暴露内部 Agent。
- 查看报表：轻量版 `docker compose exec shike python -m agent.app.usage --days 7`；完整版 `docker compose -f docker-compose.full.yml exec agent python -m agent.app.usage --days 7`。按日、模型、计量来源、状态、币种输出 Token、已配置价格估算费用及拦截次数。
- 可选 `/api/admin/usage?days=7`：须服务端独立 `LLM_ADMIN_TOKEN`（至少32字符），Authorization Bearer 校验。默认关闭；仅本机或 HTTPS 下使用，不要在 HTTP 公网或前端配置中传管理密钥。
- 公开接口仍是匿名服务，IP 限流不能替代账户级配额或防分布式 DDoS，商业化前应增加登录、网关/WAF 和支付权益。
## Windows 一键发布

在本机 main 分支上双击 `publish.cmd`，或运行 `python tools/publish.py "提交说明"`。新增文件先用 git add 选定，已跟踪文件的改动会自动暂存。发布前检查暂存内容、常见密钥格式、Python 和 npm 依赖漏洞、前后端测试、构建与知识库。通过后提交并推送 origin/main，再用同一提交构建轻量版镜像。失败后可重新运行。发布会保留服务器原有配置备份，健康检查失败时恢复前一版。

本机需要 Git for Windows、Python 3.12、Node.js 22、GitHub 推送权限及 .tools 下的 tarot-host 和 tarot-release。私钥仅供本机使用。服务器通过受限 SSH 命令运行 /opt/tarot-releases/publish.sh，更新服务端脚本时需单独安装。发布目录保留历史包和镜像，需定期检查磁盘空间。
