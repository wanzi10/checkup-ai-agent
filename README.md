# 青禾体检预约管理系统 (Checkup Center)

> AI 辅助开发的个人全栈练习项目。使用虚构的机构、套餐与账户，面向体检**预约服务**，不处理真实医疗数据，不提供医学诊断。演示支付不会真实扣款。

项目包含会员端、运营端和 AI 预约助手：从机构与套餐维护、排班，到预约名额竞争、订单/模拟支付/退款、报告与客服，再到基于知识库和业务工具的问答。已在本机和 Linux Docker 环境实际完成一轮端到端验收。

## 技术栈与架构

| 层 | 技术 | 作用 |
|---|---|---|
| Web | Vue 3、JavaScript、Nginx | 会员端、运营端、SSE 对话及反向代理 |
| 业务后端 | Java 17、Spring Boot 3.4.1、Spring JDBC | 会话、权限、业务接口、事务及 MCP 工具网关 |
| 数据库 | MySQL 8.4 | 账户、机构、套餐、排班、订单和规则版本 |
| Agent 服务 | Python、FastAPI、LangGraph、httpx | 工具路由、知识检索、上下文与流式响应 |
| AI 模型 | Ollama qwen3:8b / 兼容 OpenAI 的 Chat API | 实际模型调用、结构化工具选择、带来源回答、不可用时降级 |
| 向量检索 | BAAI/bge-small-zh-v1.5、FastEmbed/ONNX、Qdrant local | 中文512维向量、持久化索引、版本过滤及稀疏+密集 RRF |
| Agent 状态 | Redis、SQLite | 检索缓存、会话对话历史 |
| 工程 | Docker Compose、Node.js、Maven、Playwright | 容器部署、构建及回归测试 |

```mermaid
flowchart LR
    User[浏览器 Vue 3] --> Nginx[Nginx 网关]
    Nginx --> Java[Spring Boot / Java API]
    Java --> DB[(MySQL)]
    Java --> Agent[FastAPI / LangGraph]
    Agent -->|MCP 工具调用| Java
    Agent --> Redis[(Redis 缓存)]
    Agent --> SQLite[(SQLite 对话历史)]
    Agent --> Embed[FastEmbed 中文 Embedding]
    Embed --> Qdrant[(Qdrant 持久向量索引)]
    Agent -->|兼容 Chat API| Model[Ollama 或外部模型服务]
    Agent -. SSE .-> Java
    Java -. SSE .-> Nginx
```

- **预约可靠性**：使用条件更新、MySQL 事务和唯一约束约束超卖、重复预约与名额回补；改单失败时回滚。
- **工具安全**：Agent 经 MCP 查询业务数据并生成操作提案。涉及预约写入的提案需要本人确认，业务侧再次检查身份、权限及确认令牌，不让模型直接执行数据库写入。
- **知识问答**：使用版本化知识库、BGE 中文512维 Embedding、Qdrant本地持久化向量库、稀疏字符检索及RRF混合融合、来源返回；模型或向量服务不可用时明确降级。
- **模型驱动 Agent**：LangGraph 按 plan→call_tool→observe→plan 循环；Qwen 以结构化 JSON 选择工具，最多5步，验证可约名额、预算和身份，最多生成一次提案，实际写操作仍由用户在 Java 端确认。简单操作保留确定性路由。不是无限自主或多 Agent 系统。
- **支付边界**：本地业务闭环使用模拟支付；微信 SDK 适配层不等于真实商户联调。

## 接手运行

### 1. 从源码构建

需要 Java 17、Maven、Node.js/npm。项目目录执行：

```bash
npm ci
node copy-vue.cjs
mvn package
```

产物为 `target/checkup-center-2.0.0.jar`。Dockerfile 使用该 JAR；Git 仓库只提交源码与构建描述，不提交 JAR、数据库或私密运行目录。若拿到配套离线交接包，可直接使用其中已构建且版本对应的 JAR。

### 2. Docker：推荐的可移植运行方式

安装 Docker Engine 和 Compose，在项目根目录创建**本机私有** `.env`（不提交 Git）；例：

```dotenv
CHECKUP_DB_PASSWORD=<生成强随机密码>
CHECKUP_ROOT_PASSWORD=<生成另一强随机密码>
CHECKUP_ADMIN_PASSWORD=<生成至少12位管理员密码>
CHECKUP_DEMO=true
CHECKUP_WEB_BIND=127.0.0.1
CHECKUP_WEB_PORT=8080

# 需要从容器网络访问的模型服务地址（请替换，不是照抄）
CHECKUP_CHAT_URL=http://<model-server>:11434/v1/chat/completions
CHECKUP_CHAT_MODEL=qwen3:8b
# 若外部模型 API 要求认证，在本机设置 CHECKUP_CHAT_KEY，勿提交
```

填入真正的配置后：

```bash
docker compose config --quiet
docker compose up -d --build mysql redis backend agent web
docker compose exec agent python prepare_embedding_model.py --state-dir /state
docker compose ps
```

浏览器打开部署机器上的 http://127.0.0.1:8080/。后台、数据库、Redis 与 Agent 不需单独映射公网端口。跨机器访问时请用合法授权的私有网络或 SSH 转发。容器内的 `127.0.0.1` 指向容器自身，并不等于宿主机模型服务。

> 当前验证使用的是 Windows 既有 Ollama（qwen3:8b），通过授权的私有连接供 Linux 容器调用，而不是在容器里运行 Ollama。

如果机器资源充足，也可尝试 Compose 中的可选模型 profile：去掉外部 `CHECKUP_CHAT_URL` 覆盖，让它使用 Compose 中默认的内部 model 地址，然后执行：

```bash
docker compose --profile local-model up -d --build
docker compose exec model ollama pull qwen3:8b
```

此路径需要额外的磁盘、网络、内存，**本次未验收**；不能把它当成当前已启用的独立模型容器。

### 3. Windows 本地开发

准备 MySQL 8.4（mysql.exe、mysqld.exe 在 PATH）、Java、Node、Maven、Python。启动脚本建立项目专用 MySQL 实例并保存本地运行状态到 `.runtime/`。

```powershell
npm.cmd ci
node copy-vue.cjs
mvn.cmd package
$env:CHECKUP_PYTHON = (Get-Command python.exe).Source
uv pip install --python "$env:CHECKUP_PYTHON" --target .runtime/agent-libs -r agent/requirements.txt
uv pip install --python "$env:CHECKUP_PYTHON" --target .runtime/vector-libs -r agent/requirements-vector.txt
$env:PYTHONPATH="$(Resolve-Path .runtime/agent-libs);$(Resolve-Path .runtime/vector-libs)"
& "$env:CHECKUP_PYTHON" agent/prepare_embedding_model.py
$env:CHECKUP_EMBEDDING_LOCAL_ONLY="1"
.\launch-v2.ps1 -Port 18738 -AgentPort 18739
```

若没有 uv，可使用对应 Python 的 pip 安装依赖到对应 target。启动前确认本机模型 API 可达，或自行设置 `CHECKUP_CHAT_URL` 和 `CHECKUP_CHAT_MODEL`；需要认证时环境变量设置 `CHECKUP_CHAT_KEY`。

当前验收入口是 http://127.0.0.1:18738/。停止新版本地服务：` .\stop-local.ps1 -Port 18738 -AgentPort 18739 `。历史 v1 说明见 [README-v1.md](README-v1.md)，不要把旧端口与新版混淆。

仅在虚构演示环境中，`member1`、`member2` 和 `admin` 的预置演示密码是 `demo2026`；真实生产环境不可使用这些账户或密码，`CHECKUP_DEMO` 应为 false。

## 测试与验收

请只对一次性演示库测试（会创建合成会员、机构、套餐、预约、订单与工单等记录）。

```powershell
$env:CHECKUP_TEST_URL='http://127.0.0.1:18738'
node verify-api-hardening.mjs
node verify-mcp-guard.mjs
node verify-demo-clean.mjs
node verify-browser.mjs
node verify.mjs
node verify-clinic.mjs
node verify-boundaries.mjs
node verify-workspace.mjs
node verify-agent.mjs # 30条合成问题，包含来源、工具轨迹和未确认订单隔离
```

Docker 验证时，目标 URL 改为部署机器入口或授权的转发地址。真实浏览器回归需要可用的 Microsoft Edge。

截至 2026-12-31，当前一轮验证确认：

| 检查项 | 结果 |
|---|---|
| Windows 本机服务 | 18738 实际启动并完成回归 |
| CentOS Stream 9 / Docker 29.10.2 / Compose 5.8.1 | Nginx、Java、Python、MySQL、Redis 五容器启动 |
| 容器 Web | VM 内 127.0.0.1:8080，Windows 私有转发 18740 |
| 模型和 MCP/SSE | 通过私有连接调用 qwen3:8b，RAG 实际返回且 `fallback:false` |
| 回归 | verify-clinic、verify-boundaries、verify-workspace 通过；包含真实 Edge 页面及权限/并发边界 |
| 持久化 | 容器 MySQL 重启后记录保留、API 恢复；Redis PONG 及缓存、SQLite 对话记录确认 |
| 可选独立模型容器 | 未启动验收；镜像过大取消了下载 |
| 公网 HTTPS、真实商户支付 | 尚未联调和验收 |

最新版加入 Qdrant 1.21.0 和 FastEmbed 0.10.1。官方 Qdrant BGE 中文 ONNX 模型由 `agent/prepare_embedding_model.py` 按固定 revision 和 SHA-256 校验，不上传模型权重。Windows 和 Docker 均可缓存本地模型。使用实际 Qwen3 8B 和真实向量索引完成检索/Agent 验收；评测统计见下节。

### 最新 AI 评测（2026-12-31，Docker 集成环境）

- 30 条合成接口评测全部通过；其中 16 条检索题均实际使用真实 BGE 中文向量和 Qdrant，并命中至少一个预期来源（source hit@returned=16/16，MRR=0.8854）。
- 4 条无匹配/越界政策题均拒答；3 条医学边界题拒绝诊断；两条多步模型编排均验证了实际工具轨迹。30 条测试均未造成订单变更。
- 示例真实轨迹：packages → knowledge → slots → propose_book（仅提案）；member → orders → slots（只读）。
- 当次复验端到端中位耗时约 4.86 秒、P95 约 10.95 秒，包含登录、业务、检索与模型调用；取决于本机与模型性能，不是生产压测吞吐量。
- 第一轮 28/30，发现目录数据干扰知识规则和域外地点误召回，修复后在容器复验 30/30。这是经过调优的小型合成回归集，不是独立泛化测试，也不等于回答忠实度或无幻觉率；后续仍需人工核对语义质量、扩大知识库和独立评测集。
- BGE+Qdrant 模块四项测试通过，覆盖持久化、文档版本更新、已删除内容排除与降级。多步 Agent 的模型驱动及安全边界测试通过；实际预约、取消和改期仍需后端本人确认。

## 面试复盘：与限时抢购交易系统的区别

- **本项目**：主讲一个可操作的 AI 全栈业务闭环，从模型 API、RAG 来源、MCP 工具、确认机制、SSE 到 Docker；可解释预订事务与 SQL，演示项目的边界和降级。
- **限时抢购交易系统**：适合讲 MyBatis-Plus、Redis Lua、RabbitMQ、高并发、幂等、补偿及压测。两者互补，不必为了关键词重写本项目。
- 当前本项目使用 JDBC 和 Session；抢购系统使用 Redis Token，并非 JWT。没有必要为了 AI 应用岗硬加 JWT 或把 Spring AI 写成已使用。
- 简历里应如实注明 AI 辅助开发，能自己解释、修改和验证核心实现后再写成个人掌握的项目经验。容器部署可以写，但要区分**五个业务容器 + 外部私有模型 API**，不宣称已经独立容器化模型或完成公网生产上线。

## 安全与仓库

不要提交 `.env`、`.runtime`、本机数据库/模型权重、运行日志、导出数据、SSH/TLS/支付私钥、真实用户资料或交接文档。公开分享前复查候选提交内容（包括文档、测试、历史记录）。


### 演示界面

会员预约端和运营管理端采用统一的响应式医疗产品视觉样式。正常用户和普通 AI 工具查询默认不展示自动化测试生成的临时机构、套餐、项目、知识库规则等；管理员可使用“显示验收测试数据”开关恢复查看。过滤仅用于演示与目录，未删除原始测试数据，不改变实际订单权限。使用 `node verify-demo-clean.mjs` 验证隐藏、恢复及普通账号 AI 工具过滤；`node verify-workspace.mjs` 验证完整浏览器流程。390px 移动视图无横向滚动。

### 2026-12-31 独立验收整改（Windows）

- 排班容量接口仅接受合法 JSON 整数；漏传、null、字符串、小数、布尔值和越界数均返回 400 且不修改容量，管理员显式传 0 仍可关闭未预约时段。
- 普通会员与 eval 评测账号统一采用干净目录视图：REST、页面和 MCP 隐藏合成夹具及嵌套夹具项目；运营管理员的 REST 数据保留全量以支持可逆显示开关，验收创建账号仍可操作夹具。此处是演示数据展示规则，不替代身份权限或数据隔离。
- MCP 有 Origin 头时要求合法同源 HTTP(S) Origin，异常、null 和跨域统一 403；无 Origin 的内部客户端仍须通过会话认证。非法路径参数及不可解析的请求体统一中文 400。增加 favicon、统一 Windows v2 启停与验收脚本默认端口；三个历史验收脚本拒绝缺少 v2 标记的目标，Docker 映射仍可使用 `CHECKUP_TEST_URL` 显式指定。
- Windows 含历史夹具的演示数据库：构建成功，8 项回归脚本全部通过；新增容量/路径/API 夹具专测、MCP Origin/评测账号专测、移动端和 favicon 验证。30 条 AI 合成回归 30/30，16/16 来源命中、16/16 使用真实向量、MRR 0.8854、4/4 无匹配拒答、3/3 医疗边界、2/2 多步工具编排、30/30 未修改订单；p50 3.755s、p95 9.406s。曾失败的 A01 恢复为 packages → slots → propose_book，生成确认提案而未执行预约。
- 全新隔离 MySQL 数据库（保存的数据仅为初始演示种子）再次执行相同 30 条用例：30/30，16/16 真实向量来源命中、MRR 0.8854，A01/A02 两条多步轨迹通过，30/30 订单未变更；p50 3.568s、p95 9.997s。旧版端口误指向测试也会在版本标记检查处停止。
- 以上是 Windows 修正后回归，并非公网部署、真实支付或生产压力测试的证明；模型答案事实质量仍需人工抽样。Docker 历史验收记录保留，本次代码修复未重新部署 VM。
