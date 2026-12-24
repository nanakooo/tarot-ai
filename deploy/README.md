# Docker 部署与故障排查

下面所有命令都在项目根目录执行。先看根目录 README.md 准备 .env。两套部署选一套运行，默认共用网页端口。

| 选择 | 服务 | 适合场景 |
| --- | --- | --- |
| docker-compose.yml | 一个 Python 容器，含构建好的 React 页面和 SQLite | 首次运行、个人使用 |
| docker-compose.full.yml | Nginx、Python、MySQL 8.4、Java | 学习多服务、需要独立 MySQL 或 Java |

### 新版解读的运行限制

- `LLM_RATE_LIMIT_PER_HOUR`：每个客户端地址每小时最多接受的解读请求数，默认 120。
- `LLM_GLOBAL_RATE_LIMIT_PER_HOUR`：单进程每小时全局请求上限，默认 300（护栏重写仍可能产生额外一次模型调用）。
- `LLM_MAX_CONCURRENT`：单进程最多同时运行的模型请求，默认 4。
- `LLM_MAX_OUTPUT_TOKENS`：每次模型生成的输出 Token 上限，默认 1800。供应商不支持此参数时可设为 0 并测试。
- 这些限制是进程内保护，不是用户认证，也不是跨容器总额度。公网商业化部署前需增加鉴权、共享限流与真实账单监控；不可信反向代理不能直接信任客户端转发头。
- 轻量版和完整版都会将同源牌面种子文件打入镜像。解读有牌面时，先校验再通过 SSE 展示，连接有 15 秒心跳；无牌聊天仍可直接流式生成。
- 旧版 `deploy/docker-compose.yml` 也已改为容器内 3000 端口、默认仅绑定本机；`deploy/make-update.sh` 生成源码更新包，服务端按 Dockerfile 重新构建。请在更新前备份旧源码、数据库与配置，不要覆盖真实 `.env`。

## 从旧包迁移

- 将新版解压到新目录，保留旧目录与数据备份。旧版 deploy 下的预构建镜像、主机网络和更新脚本已由根目录 Compose 文件替代。原来从根目录启动的是完整版，新版根目录默认轻量版。
- 旧版 deploy/.env 或 preview_app/llm_config.json 中的模型设置请手动迁移到根目录 .env。不要把真实密钥写入源码、Dockerfile、前端环境变量或截图。保留原配置中的服务地址与模型对应关系。
- 新版默认绑定 127.0.0.1:4173。原先直接使用宿主机 80 的部署，需同步调整反代。旧版 8000、3307 端口不再发布。Java 改为仅本机 8080，跨域通配设置已移除。
- 旧项目若使用 MySQL，先备份并核对原 Compose 项目名和卷名。目录名变化可能创建新卷。恢复已有库时沿用原数据库账号与密码，修改 .env 不会重设卷内的老密码。确认新版可用后再停用旧部署。

## 轻量版日常操作

```sh
docker compose config -q
docker compose up -d --build
docker compose ps
docker compose logs --tail=80 shike
docker compose down
```

前三行依次校验配置、后台构建启动、检查状态。第四行看最近日志。最后一行仅在需要停止并移除容器时使用。只改 .env 后运行 `docker compose up -d --force-recreate`，单纯 restart 不会重新载入环境变量。修改代码、前端或数据库文件后用带 --build 的启动命令。

## 完整版

先停止轻量版，在根目录 .env 设置 DB_PASSWORD 和 MYSQL_ROOT_PASSWORD，两个值应不同。只用旧饮食推荐才填 AGENT_BASE_URL。使用下列命令。

```sh
docker compose -f docker-compose.full.yml config -q
docker compose -f docker-compose.full.yml up -d --build
docker compose -f docker-compose.full.yml ps
docker compose -f docker-compose.full.yml logs --tail=80 mysql agent backend frontend
```

打开 http://127.0.0.1:4173/api/health 检查 Python，首选库应为 mysql。打开 http://127.0.0.1:8080/api/health 检查 Java。网页不依赖 Java 的业务接口。停止完整版使用 `docker compose -f docker-compose.full.yml down`。不要随意加 -v，它会一并删除 Compose 管理的数据卷。

### MySQL 初始化

空卷第一次启动先执行 deploy/kb_schema_seed.sql，再执行 deploy/kb_supplement.sql。第二份包含 UPDATE 和 REPLACE，会修改同键数据。已有卷请先备份，再比较需要更新的内容，不要为了导入数据直接删卷。下列命令只读，可核对数据量。

```sh
docker compose -f docker-compose.full.yml exec mysql mysql -u shike -p shike
```

按提示输入 DB_PASSWORD。若改过 DB_USERNAME，把 -u 后的 shike 换成新用户名。进入 MySQL 后执行以下语句。

```sql
SELECT COUNT(*) FROM cards;
SELECT COUNT(*) FROM card_topics;
SELECT COUNT(*) FROM card_combos;
SELECT COUNT(*) FROM kb_notes;
```

MySQL 初次启动需通过健康检查，之后 Python 才启动。运行期间 MySQL 查询异常时 Python 尝试随包的只读 SQLite。健康接口仍报告首选库，方便定位问题。没有匹配的牌不会触发切库。

## 宝塔公网入口

1. 确认应用在服务器本机 `http://127.0.0.1:4173/api/health` 可访问。保留 Compose 的 `WEB_BIND=127.0.0.1`，在云安全组保持应用端口和数据库端口关闭，仅对公网开放网站的 80/443，SSH 和宝塔面板仅对管理员来源开放。
2. 把 [bt-http.conf](bt-http.conf) 的内容放在 Nginx 主配置的 `http {}` 中，只添加一次。用 [bt-site.conf](bt-site.conf) 替换站点原来的反代配置，保留证书配置和 ACME 验证入口。两个 `proxy_pass` 的端口应与实际 `WEB_PORT` 一致。移除原反代生成的 `location /`、`location ^~ /` 或任何会截获聊天路径的优先匹配规则。
3. 在宝塔为站点配置有效证书并开启 HTTPS 跳转。用 `nginx -t` 校验配置，确认成功后再重载。用浏览器打开 HTTPS 页面并试一次流式解读，确认正常返回。

保护生效后，聊天接口按来源 IP 限制为平均每分钟 12 次，允许 8 个突发请求，同一 IP 最多 4 个并发聊天请求，超限返回 429。请求体上限为 128 KiB，流式响应仍逐段转发。如有 CDN 或上游代理，只为其可信网段配置 Nginx `real_ip`，否则同一出口的用户可能共享额度。

公网入口会隐藏 API 文档和 `/api/admin/`。如果配置了 `LLM_ADMIN_TOKEN`，从服务器本机通过应用端口查询 `/api/admin/usage`，或通过 SSH 隧道访问。公网聊天仍是匿名接口，模型请求用量由应用的额度配置约束。

## 常见问题

| 现象 | 排查步骤 |
| --- | --- |
| 网页打不开 | 先看 ps 和日志。端口冲突时改 WEB_PORT 并重新启动。远程服务器的 127.0.0.1 指向服务器本机 |
| 牌图缺失 | 检查 frontend/public/cards/tarot 下有 78 张 WebP、frontend/public/cards/lenormand 下有 36 张 WebP，重新构建镜像；确认新构建的 dist 已包含两套牌图 |
| 解读提示 503 | 检查根目录 .env 的 LLM_API_KEY，再重新创建容器。Java 推荐接口的 503 另查 AGENT_BASE_URL |
| 502 或流式 error | 核对模型名、地址、额度和日志。供应商不支持流式时设 LLM_STREAM=off，不支持 thinking 时设 LLM_THINKING=auto |
| 回复一次全部出现 | 检查外层代理是否关闭缓冲。可参照 deploy/bt-site.conf。另检查 LLM_STREAM |
| 出现 429 | 单进程按来源地址计数，默认每小时 120 次。经过多层反代可能共享额度。多实例部署需在网关统一限流 |
| MySQL 一直不健康 | 核对已有卷账号、启动日志、表名和初始化顺序。检查库内是否已建 cards 表 |

公开部署前先配置 HTTPS、访问控制、费用上限和网关限流。默认模型代理没有用户鉴权，前端登录只负责云档案。不要直接把调试端口或数据库暴露到公网。
