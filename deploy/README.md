# 牌语 · 部署到自己的宝塔 Linux 服务器

> 服务器：阿里云轻量应用服务器（宝塔 Linux 面板），2 核、约 1GB 内存、30GB 系统盘、公网 IP `39.106.174.56`。
> **当前线上状态**：host 网络单容器，应用直接监听 `80`，访问 `http://39.106.174.56/`。
> 内存是本次部署最关键的约束，方案选择请先看下面的对比。

## 一、先选方案

| | 方案 A：轻量单服务（**当前使用**） | 方案 B：完整四服务 |
|---|---|---|
| 组成 | 1 个 Python 容器（静态页面 + 讯飞模型代理） | Nginx + Spring Boot + MySQL 8.4 + LangChain Agent + 模型代理 |
| 常驻内存 | 约 60–100MB | 约 900MB–1.3GB（已做低内存调优） |
| 2核1G 能否跑 | ✅ 轻松 | ⚠️ 需加 2GB swap 或升级到 2–4GB，否则 MySQL/JVM 会被 OOM kill |
| 启动速度 | 1–2 分钟 | 5–15 分钟（拉镜像 + 起 MySQL） |
| 数据 | 浏览器本地（游客模式），可选 WorkBuddy 云服务 | 同上；自建 MySQL/Java 后端为保留的可选通道 |
| 适合 | 先用起来、免登录、个人/小范围使用 | 要保留 Java + MySQL + LangChain 全栈架构、后续做服务端多用户 |

> **当前版本（AI 抽牌版）**：首页是「牌语」的抽牌对话。用户写下想问的事，选择牌种（**塔罗牌 78 张 / 雷诺曼牌 36 张**）与牌数（单张 / 三张），浏览器随机抽出不重复的牌（塔罗可开逆位），AI 再按牌阵位置逐张解读、给整体说法和一个小建议；之后可以继续追问，AI 会顺着上一轮的牌面接着聊。解读偏自我觉察与闲聊参考，界面有免责说明。
>
**当前代码的真实数据链路**：默认免登录，抽牌记录与偏好设置存在浏览器 localStorage；每一轮解读走本站 `/api/llm/chat` 服务端代理直连讯飞，密钥只在服务器上，**不经过 WorkBuddy 云端模型、不消耗积分**；登录后才把称呼同步到 WorkBuddy 云数据库。`/api/llm/chat` 接受完整 `messages` 数组，天然支持多轮上下文；抽牌结果由前端写进消息，后端不需要任何改动。技术栈、部署方式、模型配置（讯飞 `spark-x2.6-4b`、temperature、限流、超时）与上一版完全一致。方案 B 里的 MySQL/Java 仍处于「已部署但前端未启用」状态，是给后续做服务端数据持久化预留的。

> **塔罗牌图（本次新增）**：78 张韦特（Rider-Waite）牌面来自「公众号：第19号牌」提供的图片，已统一缩放为 WebP（400×667，共约 5.7MB），放在 `frontend/public/cards/tarot/t01.webp ~ t78.webp`，构建时拷入 `preview_app/static/cards/tarot/`，随更新包一起分发。编号与牌库顺序一一对应：`1–22` 大阿卡纳（愚者→世界）；`23–36` 权杖、`37–50` 圣杯、`51–64` 宝剑、`65–78` 星币，每组 Ace→King。抽到塔罗牌时显示真实牌面，逆位整张旋转 180°；雷诺曼仍用原来的文字牌面。日后换牌图只需按同名 `t01.webp ~ t78.webp` 覆盖图片，**不用改代码、不用改模型配置**。

## 二、服务器准备

1. **装 Docker**（`get.docker.com` 在这台机器上连不通，用阿里云源）：
   ```bash
   yum install -y yum-utils
   yum-config-manager --add-repo https://mirrors.aliyun.com/docker-ce/linux/centos/docker-ce.repo
   yum makecache          # 注意：CentOS 7 的 yum 不支持 makecache fast
   yum install -y docker-ce docker-ce-cli containerd.io
   systemctl enable --now docker
   docker --version
   ```
   若 `docker compose version` 报缺插件，装 `docker-compose-plugin` 或下载 compose 二进制到
   `/usr/local/lib/docker/cli-plugins/docker-compose`。
2. **配镜像加速**（不配会卡在拉 `python:3.12-slim`）：
   ```bash
   mkdir -p /etc/docker
   cat > /etc/docker/daemon.json <<'EOF'
   {"registry-mirrors":["https://docker.m.daocloud.io","https://docker.1ms.run","https://dockerproxy.com"]}
   EOF
   systemctl restart docker
   ```
3. **放行端口**：阿里云轻量控制台「防火墙」+ 宝塔「安全」放行 `80`、`443`。
   实测 4173 端口规则即使添加也可能不生效，所以当前用 80。
4. **域名（可选）**：把域名 A 记录解析到服务器公网 IP。

> **本机的坑**：Docker bridge 端口映射（`ports: 4173:3000`）在这台机器上，连服务器自己访问公网 IP 都 Connection refused；
> 改成 `network_mode: host` + uvicorn 直接监听 80 后才通。服务器未安装 Nginx（`/www/server/nginx` 不存在），
> 所以暂不反代；将来要上域名 + HTTPS，需先装 Nginx，把 compose 改回 bridge + 4173 再反代。

## 三、上传代码

1. 把 `shike-lite-server.zip`（轻量包）或 `shike-meal-planner-server.zip`（完整源码包）上传到 `/www/wwwroot/`。
2. 在 `/www/wwwroot/` 下解压（压缩包内已含顶层目录，**不要再指定子目录**）：
   ```bash
   cd /www/wwwroot
   unzip -o shike-lite-server.zip -d /www/wwwroot
   cd /www/wwwroot/shike-meal-planner/deploy
   ```
3. **包里不含任何密钥**。配置统一放在 `deploy/.env`：
   ```bash
   cp .env.example .env
   vi .env        # 至少填 LLM_API_KEY
   ```
   讯飞配置：
   ```
   LLM_API_KEY=ak-xxxxxxxxxxxxxxxxxxxxxxxx
   LLM_BASE_URL=https://maas-api.cn-huabei-1.xf-yun.com/v2
   LLM_MODEL=spark-x2.6-4b
   LLM_TEMPERATURE=0.2
   LLM_TIMEOUT=180
   LLM_THINKING=disabled
   ```
   `.env` 只留在服务器上，不要提交仓库、不要发给别人。方案 B 还要改掉默认数据库密码。

## 四、一键启动

```bash
cd /www/wwwroot/shike-meal-planner/deploy

# 方案 A（当前使用）
bash deploy.sh lite

# 方案 B（完整架构，1G 内存务必加 swap）
bash deploy.sh full --with-swap
```

脚本会检查 Docker、生成/校验 `.env`、可选创建 2GB swap、`docker compose up -d --build`，最后做 `/api/health` 健康检查并打印访问地址。

## 五、配域名和 HTTPS（将来做）

当前是 host 网络直接监听 80，没有 Nginx。要走宝塔反代时：

1. 先把 `deploy/docker-compose.yml` 改回 bridge 模式（`ports: "4173:3000"`，去掉 `network_mode` 和 `command` 的 `--port 80`），`.env` 里 `WEB_PORT=4173`，然后 `bash deploy.sh lite`。
2. 宝塔「网站」→ 添加站点（域名或公网 IP），PHP 版本选「纯静态」。
3. 站点设置 → **反向代理** → 目标 URL 填 `http://127.0.0.1:4173`（配置参考 `deploy/bt-site.conf`），
   必须带 `proxy_read_timeout 200s;`，否则模型响应慢时会被掐断、对话里会提示「没连上模型」。
4. 站点设置 → SSL → Let's Encrypt 申请证书 → 开启「强制 HTTPS」。

## 六、验证

```bash
bash check.sh lite          # 方案 B 用: bash check.sh full
curl -s http://127.0.0.1/api/health
```

正常返回类似（`mode: "divination"` 表示当前是抽牌版）：
```json
{"status":"ok","service":"shike-h5","mode":"divination","llm":{"provider":"server-proxy","configured":true,"model":"spark-x2.6-4b"}}
```

浏览器里再验证三件事：写个问题选「塔罗牌 / 三张」点抽牌 → 页面先出现三张牌（含正逆位与关键词），随后 AI 按位置逐张解读 → 直接输入文字追问，AI 顺着刚才的牌面接着聊、不会重新抽牌。再切到「雷诺曼牌 / 单张」抽一次，确认牌库换成 36 张、不显示逆位。若模型不可用，对话区会显示具体原因并提供「重试解读」按钮（重试不会换牌）。

## 七、日常运维

| 操作 | 命令（在 `deploy/` 目录） |
|---|---|
| 看日志 | `docker compose -f docker-compose.yml logs -f` |
| 重启 | `bash deploy.sh lite` |
| 停止 | `docker compose -f docker-compose.yml down` |
| 只改 `.env`（换模型/密钥/限流） | `vi .env` 后 `docker compose -f docker-compose.yml up -d --force-recreate`，**不用重新打包** |
| 更新代码 | 见第八节 |
| 备份 | 方案 A 抽牌记录与偏好都在浏览器，可用右上角「新对话」重置；建议开启可选登录同步称呼到云；方案 B 备份 MySQL 卷 |
| 卸载 | `docker compose -f <文件> down -v`（`-v` 会删数据库卷，谨慎） |

## 八、代码更新流程（推荐）

改完本地源码后，不要手动一个个传文件，用现成脚本：

### 第 1 步：本地生成更新包

在 Windows 上打开 **Git Bash**（或任意 bash），进入工作区执行：

```bash
cd /c/Users/nanako/WorkBuddy/2026-12-08-16-29-35
bash deploy/make-update.sh
```

脚本会：
1. `npm run build` 重新构建前端（`frontend/dist`）
2. 把 `frontend/dist` 同步到 `preview_app/static`（自动清掉旧 hash 文件）
3. 打包出 `shike-update.zip`（百 KB 级的小包），同时拷一份到 `D:\shike-update.zip`

包内只包含：
```text
preview_app/main.py、requirements.txt、static/**
deploy/Dockerfile.lite、docker-compose.yml、deploy.sh、update.sh
```
**不含 `.env` 和任何密钥**，所以服务器上已配好的讯飞密钥不会被覆盖。

### 第 2 步：上传并解压

宝塔「文件」→ `/www/wwwroot/` → 上传 `shike-update.zip` → 右键「解压」，目标目录保持 `/www/wwwroot`。
（压缩包自带 `shike-meal-planner/` 顶层目录，不要多填子目录。）

### 第 3 步：服务器一键更新

```bash
cd /www/wwwroot/shike-meal-planner/deploy
bash update.sh
```

`update.sh` 会：备份当前 `preview_app` 到 `preview_app.bak.<时间戳>`（只保留最近 3 份）→
`docker compose up -d --build --force-recreate` 重建镜像 → 轮询 `/api/health` → 成功打印健康 JSON，
失败则打印日志命令和**回滚命令**。因为有 Docker 层缓存，后续更新通常 10–30 秒完成。

### 不同类型改动对照

| 改了什么 | 是否要重新打包 | 说明 |
|---|---|---|
| `frontend/src/**`（React 页面） | ✅ 要 | `make-update.sh` 会自动 build 并同步 dist |
| `preview_app/main.py`（接口/代理逻辑） | ✅ 要 | 一起打进包，重新 build 镜像 |
| `deploy/.env`（密钥、模型、温度、限流） | ❌ 不要 | 直接改服务器文件并 `--force-recreate` 重启容器 |
| `backend/**`、`agent/**`（Java / LangChain） | ⚠️ 另一套 | 属于方案 B：需本地 `mvn package`、重新构建 jar，再用 `docker-compose.full.yml` 部署 |

> 更新包会覆盖服务器 `deploy/` 下的 compose 与 Dockerfile，但**绝不会动 `.env`**。
> 如果你在服务器上手工改过 compose（例如换端口），解压前先备份一份。

## 九、常见坑

- **OOM / 容器反复重启**：1G 内存跑方案 B 必现。加 swap 或升级内存；`free -h`、`docker stats` 可确认。
- **解读一直提示没连上模型**：检查 `.env` 的 `LLM_API_KEY`、`docker compose logs` 里的 502/504、以及反代的 `proxy_read_timeout`。返回 429 说明触发了单 IP 每小时限流，可调 `LLM_RATE_LIMIT_PER_HOUR`（抽牌版默认 120 次/小时）。
- **页面能开但接口 404**：确认访问的是同一域名下的 `/api/llm/chat`；方案 B 的 `nginx.server.conf` 已把该路径转到 `llm-proxy`。
- **密钥泄露**：不要把 `.env`、`preview_app/llm_config.json` 放进网站根目录或提交到 Git。
- **端口不通**：先 `ss -lntp | grep ':80 '` 看有没有进程；若 bridge 模式不通，改 host 网络（见第二节）。
- **构建很慢**：`Dockerfile.lite` 已内置清华 pip 源；若仍慢，确认 `/etc/docker/daemon.json` 的镜像加速已生效。
- **SSH 免密连不上**：这台机器 root 远程登录被策略拦、admin 的公钥认证在 preauth 阶段被断开，
  实际部署走阿里云 Web 终端即可，不必强求 SSH。

## 十、塔罗知识库（SQL，可选增强）

模型每次解读前，服务端按本次抽到的牌去 SQL 库查释义，把结果作为一段 system 消息注入提示词，再调讯飞。
**这是增强项，不是依赖**：库没配、连不上、表不存在时自动跳过，网站照常解牌；`/api/health` 的 `knowledge` 字段可看当前驱动与连通状态。

### 表结构（`deploy/kb_schema_seed.sql` 自动建好）

| 表 | 用途 | 主键 |
|---|---|---|
| `cards` | 每张牌的基础档案：正/逆位释义、关键词、元素、占星、画面、提醒 | `(deck, card_id)` |
| `card_topics` | 同一张牌在感情/工作/抉择等场景下的补充释义 | `(deck, card_id, topic)` |
| `card_combos` | 两张牌的组合含义 | `(deck, card_a, card_b)` |
| `kb_notes` | 解牌基调、逆位处理等通用原则 | `id` |

**唯一键是 `card_id`**（如 `major-0`、`minor-cups-3`、`len-22`，取自前端 `decks.js` 的 `card.id`），不是 `num` —— 小阿卡纳四个花色的 `num` 会重复。`card_no` 是牌图编号（塔罗 1–78 / 雷诺曼 1–36），方便对照 `t01.webp` 维护。

### 服务器接 MySQL（3 步）

1. 宝塔面板 → 数据库 → 新建数据库（例如 `shike_tarot_kb`，字符集 `utf8mb4`），记下账号与凭据。
2. 导入 `deploy/kb_schema_seed.sql`：phpMyAdmin 选中该库点「导入」，或
   `mysql -u<用户> -p shike_tarot_kb < /www/wwwroot/shike-meal-planner/deploy/kb_schema_seed.sql`
   文件用 `CREATE TABLE IF NOT EXISTS` + `INSERT IGNORE`，重复导入不会覆盖你后来补充的内容。
3. 在 `/www/wwwroot/shike-meal-planner/deploy/.env` 里手动补下面几项（模板文件里没有，需自己加；完整变量名见 `preview_app/knowledge.py` 的 `_mysql_config()`）：

   | 变量 | 填什么 |
   |---|---|
   | `KB_DRIVER` | `auto` |
   | `KB_MYSQL_HOST` | `127.0.0.1` |
   | `KB_MYSQL_PORT` | `3306` |
   | `KB_MYSQL_USER`、`KB_MYSQL_PASSWORD` | 上一步建库时的账号与凭据 |
   | `KB_MYSQL_DB` | 上一步的库名 |
   | `KB_MAX_CHARS`、`KB_TIMEOUT` | 选填，默认 `3000` / `2` |

   容器是 host 网络，`127.0.0.1` 就是宿主机，能直连宝塔本机 MySQL；这与「方案 B」里 Docker 起的 MySQL(3307) 不是一回事。之后按第八节正常上传解压 + `bash update.sh` 即可，**compose、模型、密钥、端口都不用动**。

### 以后怎么加知识

直接在 phpMyAdmin 里改表，改完**不用重启、不用重新打包**，下一次解读就会带上新内容（每次请求实时查库）：

- `cards.upright / reversed`：补更完整的牌义
- `cards.element / astrology / imagery / advice`：补元素、占星、画面、提醒
- `card_topics`：按 `topic`（`love` / `work` / `money` / `choice` / `health` / `general`）加同一张牌在不同问题下的说法
- `card_combos`：加两张牌的组合提示
- `kb_notes`：加流派笔记，`scope` 填 `global` / `tarot` / `lenormand`

### 本地 / 兜底

包里自带 `preview_app/data/tarot_kb.db`（SQLite，114 张牌 + 示例主题与笔记），没配 MySQL 时自动用它，方便本地预览和 MySQL 故障降级。
重新生成种子数据：`node tools/export-decks.mjs`（同时刷新 `deploy/kb_schema_seed.sql`），再 `python tools/build_sqlite_kb.py`。
若要完全关闭知识库，在 `.env` 里设 `KB_DRIVER=off`。
