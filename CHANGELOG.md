# Changelog

## 0.2.0

### 破坏性变更

- **移除人工审批**：删除 `ApprovalPolicy`、审批中心页面与 `APPROVAL_MODE`。量化交易时间敏感，风险通过 `TRADE_MODE` / `LIVE_TRADE_ENABLED` / 风控参数在启动前知悉。
- **网关端口合并**：`18789` 兼容端口移除，HTTP 与 `/ws` 统一走 `AGENT_RUNTIME_PORT`（默认 8791）。`HOTWAVE_GW_PORT` / `HOTWAVE_GW_HOST` 不再生效。
- **`HOTWAVE_MODEL` 改为必填**：不再提供 `anthropic + deepseek-chat` 这种非法默认组合。
- `MemoryManager`、`memory_*` 工具接入 Agent；工作区文档（AGENTS/SOUL/USER/MEMORY/STRATEGY）注入系统提示。
- 未配置 `STRATEGY.md` 时，心跳明确禁止自动下单。

### 安全

- `AGENT_RUNTIME_TOKEN` / `HOTWAVE_GW_TOKEN` 只用于管理员；`/api` 与 `/ws` 统一鉴权。
- 本机免鉴权仅限“源地址回环 + 无代理头 + Host 为本机”，Tailscale 反代请求必须携带设备密钥或管理员 Token。
- WebSocket 无设备密钥且无 Token 时拒绝连接；浏览器跨站 Origin 在 upgrade 阶段拒绝。
- `/api` 增加 Origin / Sec-Fetch-Site 校验（CSRF）。
- 首次启动自动生成 `HOTWAVE_GW_TOKEN` 并写入 `~/.hotwave/.env`（`600`）。

### 交易

- 写操作串行锁收敛到 `TradeRouter`，覆盖工具 / HTTP 清仓 / WS 清仓。
- 实盘下单捕获券商委托号并落 `pending`，60s 后台对账回写；超时先查当日委托，2 分钟内重复下单拦截。
- 撤单复用原委托的 `wtrq/market/mmlb`；涨跌停价缓存按北京日期 + 10 分钟失效。
- 每日实盘次数从数据库统计，重启不清零。
- 模拟盘拒绝负数/非整手/低于现价的限价单，费率对齐现行规则。

### 数据与运行时

- SQLite 增加版本化迁移，修复 `chat_messages(agent_id, run_id)` 唯一索引导致 assistant 回复不入库的问题。
- 成交记录与执行日志同事务写入。
- `/api/chat/history` 支持 `date` / `before` / `beforeDate` 分页并返回 `hasMore`。
- `/api/account/summary` 按 `mode=paper|live` 显式取数，模拟盘模式下也能查询真实资金账号。
- 上下文裁剪/压缩：超预算时把早期消息摘要进 system prompt。
- 工具超时/取消真正生效（`exec` 进程组终止）。
- 时间统一按北京时间 + 内置节假日日历（风控/心跳/监控/T+1）。

### 工程

- 新增 `hotwave config` / `get` / `set` / `unset`：校验后写入 `~/.hotwave/.env`，保留注释结构。
- 新增 ESLint / Prettier 配置、`pnpm lint`、`pnpm test:unit`，CI 增加 lint + 单测。
- 清理死代码与未用依赖（`provider`、`abort.ts`、`sessions_spawn`、`fflate` 等）。

### 客户端（apps/mobile）

- 鸿蒙扫码改用系统 ScanKit（`hotwave/scan` 通道），`mobile_scanner` 失败时降级为粘贴/剪贴板配对。
- 鸿蒙端 HTTPS 失败自动降级到 `http://<host>:8791`。
- 设备密钥优先存 Keychain/Keystore；日志脱敏；Android `allowBackup=false`。
- 「我的」页面：主机地址卡片移除（保留「连接设置」），删除帮助/关于入口。
- 热点卡片去掉评论图标与数量。
