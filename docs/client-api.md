# 客户端 API 契约

APP 与桌面端共用。服务端实现位于 `src/runtime/api.ts`，网关位于 `src/runtime/rpc/server.ts`。

## 1. 鉴权

- 远程：`Authorization: Bearer <deviceSecret>`（扫码配对后获得）。
- 本机免鉴权仅限“源地址回环 + 无代理转发头 + Host 为本机”；Tailscale serve 等反代请求必须带设备密钥或管理员 Token。
- 管理 Token：统一使用 `HOTWAVE_GW_TOKEN`；首次启动自动生成并写入 `~/.hotwave/.env`。`AGENT_RUNTIME_TOKEN` 仅旧部署兼容。
- 写操作接口还校验 Origin/Sec-Fetch-Site，跨站请求直接 403。
- 401：客户端应清除本地配对并回到扫码页。

## 2. 响应格式

```json
{ "ok": true, "payload": { } }
{ "ok": false, "error": "原因" }
```

例外（与手机端既有解析保持一致）：

- `GET /api/chat/history` → 顶层 `messages`
- `GET /api/heartbeat-reports/unread` → 顶层 `unread`

## 3. 接口

### 配对

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/pair/redeem | 票据换设备密钥（免鉴权） |
| POST | /api/pair/ticket | 签发票据（仅本机/管理 Token） |
| GET | /api/pair/status | 查询配对状态 |
| POST | /api/pair/unpair | 解除本机配对 |

### 对话

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/chat/send | SSE：`delta / reasoning_delta / thinking / thinking_done / final / done` |
| GET | /api/chat/history | 对话历史（顶层 `messages` + `hasMore`；支持 `date`、`before`、`beforeDate`） |
| POST | /api/chat/abort | 中断当前 run |

### 控制面（审批已删除）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/agent/state | 运行状态（payload） |
| GET | /api/agent/events | SSE，5s 推送状态 |


### 监控

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/monitor/status | 清单 + 引擎状态 |
| POST | /api/monitor/subscribe | `{ symbol, type }` |
| POST | /api/monitor/unsubscribe | `{ symbol }` 或 `{ itemIds }` |
| GET | /api/monitor/alerts | SSE：`monitor_status` / `monitor_alert` |
| GET | /api/monitor/search-stocks | `?q=` |

### 行情 / 资讯

| 方法 | 路径 | 查询参数 |
|------|------|----------|
| GET | /api/stock/quote | symbol |
| GET | /api/stock/quote-batch | symbols（逗号分隔） |
| GET | /api/stock/kline | symbol, limit |
| GET | /api/stock/detail | symbol |
| GET | /api/stock/timeline | symbol, range |
| GET | /api/stock/trades | symbol, limit |
| GET | /api/stock/f10 | symbol, type |
| GET | /api/stock/hot | type, source |
| GET | /api/stock/search | q |
| GET | /api/news/eastmoney | size, sortEnd |

### 交易与记录

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/trades | mode, page, pageSize → `payload.rows` |
| GET | /api/trades/stats | 统计 |
| GET | /api/trades/status | 模式与风控状态 |
| POST | /api/trades/liquidate | 一键清仓（仅实盘） |
| GET | /api/execution-logs | `payload.rows` |
| GET | /api/heartbeat-reports | date（北京时间） |
| GET | /api/heartbeat-reports/unread | 顶层 `unread` |
| POST | /api/heartbeat-reports/read | 标记已读 |
| GET | /api/account/summary | 扁平字段 totalAssets / availableFunds / positionMarketValue |
| GET/POST/DELETE | /api/watchlist | 自选 |

## 4. WebSocket

- 地址：同端口 `/ws`（如 `wss://host.tailnet.ts.net/ws`）。
- 帧：`req` / `res` / `event`。
- 握手：服务端发 `connect.challenge` → 客户端发 `connect { token: deviceSecret | adminToken, nonce }` → `HelloOk`。
- **无设备密钥且无管理员 Token 时连接被拒绝**；浏览器跨站 Origin 在 upgrade 阶段被拒绝。
- `HelloOk.device`：`{ id, role, name }`。

## 5. 变更规则

- 新增字段只能追加，不得改语义；破坏性变更需同步更新本文件与两个客户端。
- 客户端不要依赖未在本文件列出的内部字段。
