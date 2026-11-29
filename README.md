# HotWave 热浪

> 面向 A 股市场的单用户金融 AI Agent 终端：对话投研、行情工具、模拟/实盘交易、实时监控与定时决策，全部运行在一个 Node.js 进程里；数据落本地 SQLite，手机 APP 通过扫码配对接入。

![Node](https://img.shields.io/badge/node-%3E%3D22-339933)
![SQLite](https://img.shields.io/badge/storage-SQLite-003B57)
![License](https://img.shields.io/badge/core-MIT-brightgreen) ![License](https://img.shields.io/badge/apps-personal%20use%20only-orange)
![Mobile](https://img.shields.io/badge/mobile-Flutter-02569B)

## 仓库结构

本仓库包含核心运行时与可选客户端，**核心可独立运行**，客户端不参与 npm 发布：

| 目录 | 内容 | 是否必需 | 许可证 |
|------|------|----------|--------|
| 根目录 | 核心运行时 / npm 包 `hotwave`（CLI + Agent + 数据 + 交易） | 必需 | MIT |
| [apps/mobile](https://github.com/corning/hotwave/tree/main/apps/mobile) | Flutter 手机端（扫码配对、对话、行情、交易记录、简报） | 可选 | 仅个人使用免费 |
| [apps/desktop](https://github.com/corning/hotwave/tree/main/apps/desktop) | 桌面端（Tauri + Vue，目录预留，尚未实现） | 可选 | 仅个人使用免费 |
| [docs](docs) | 客户端接口契约与配对说明 | 文档 | 同所属组件 |

```bash
pnpm install && pnpm build && pnpm start      # 只跑核心
cd apps/mobile && flutter pub get && flutter run   # 可选手机端
```

- 客户端契约：[docs/client-api.md](docs/client-api.md)
- 配对与 Tailscale：[docs/pairing.md](docs/pairing.md)

## 目录

- [仓库结构](#仓库结构)
- [1. 项目简介](#1-项目简介)
- [2. 功能特性](#2-功能特性)
- [3. 系统架构](#3-系统架构)
- [4. 目录结构](#4-目录结构)
- [5. 快速开始](#5-快速开始)
- [6. 配置参考](#6-配置参考)
- [7. 客户端接入（APP / 桌面端）](#7-客户端接入app--桌面端)
- [8. HTTP 与 WebSocket 接口](#8-http-与-websocket-接口)
- [9. 工具清单](#9-工具清单)
- [10. 交易与风控](#10-交易与风控)
- [11. 监控、心跳与通知](#11-监控心跳与通知)
- [12. 数据存储与备份](#12-数据存储与备份)
- [13. 开发与测试](#13-开发与测试)
- [14. 排障](#14-排障)
- [15. 安全与免责](#15-安全与免责)
- [16. License](#16-license)

---

## 1. 项目简介

HotWave（热浪）是一个开源的单用户金融 Agent 运行时，面向 A 股市场。它把大模型、工具调用、行情数据、交易通道、风控、监控、定时任务和本地数据库装进同一个进程，对外提供 HTTP/SSE 与 WebSocket 两种接入方式。

设计取向：

- **独立端优先**：行情数据由内置 provider 直连上游，不依赖任何后端服务即可完整运行。
- **单用户**：没有注册、登录、多租户；一台设备一个 Agent，数据全部在 `~/.hotwave`。
- **本地持久化**：交易记录、执行日志、心跳简报、监控告警、对话历史、自选股全部落 SQLite。
- **扫码配对**：手机 APP 扫二维码即完成绑定，不需要账号密码；同一实例只允许一部手机。
- **默认安全**：默认模拟盘、默认只监听回环地址、实盘需要双重开关。

## 2. 功能特性

| 能力 | 说明 |
|------|------|
| 对话式投研 | HTTP/SSE 与 WebSocket chat，流式输出推理、工具状态与最终答复 |
| 26 个内置工具 | 9 个行情、10 个交易、6 个文件/命令、1 个 OCR |
| 内置行情源 | 腾讯 / 东方财富 / 同花顺直连，接口契约与原后端一致 |
| 模拟盘 / 实盘 | 默认模拟盘；实盘需同时开启 TRADE_MODE=live 与 LIVE_TRADE_ENABLED=true |
| 统一风控闸 | 交易时段、单笔金额、单票仓位；实盘另有 ST、涨跌停、限价、每日次数校验 |
| 本地 SQLite | 交易/日志/简报/告警/自选/对话历史，支持一致性备份 |
| 扫码配对 | 一次性票据 + 设备密钥，单手机约束，可随时解绑 |
| 进程内监控 | 默认 5 秒轮询，涨跌幅/放量/涨跌停告警，60 秒同标的冷却 |
| 心跳决策 | 默认 10 分钟唤醒，注入 HEARTBEAT.md 与 STRATEGY.md，由模型自主决策 |
| 通知路由 | 心跳简报、监控告警、时段切换按渠道配置推送到 IM |
| 多模型 | 基于 pi-ai，支持 Anthropic、OpenAI 及兼容端点 |
| 验证码识别 | 本机 ddddocr，按需启动一次性 Python 进程 |

## 3. 系统架构

### 3.1 单进程拓扑

```
                    ┌──────────────────── HotWave 运行时（单进程） ────────────────────┐
                    │                                                                │
  LLM Provider ◀───▶│  Agent Loop ──▶ Tool Registry ──▶ 行情 / 交易 / 文件 / OCR     │
                    │       │                │                                       │
  手机 APP ──扫码──▶│  HTTP + WS :8791   ┌───┴────┐                                  │
  桌面端（可选）     │  /api/*  /ws       │        │                                  │
                    │                    │        ├──▶ TradeRouter ──▶ 模拟盘 / 东财  │
                    │  内置行情 provider ─┘        ├──▶ MonitorEngine ──▶ 告警/通知   │
                    │  （腾讯/东财/同花顺）         └──▶ Heartbeat ──▶ LLM 决策        │
                    │                                                                │
                    │  本地 SQLite  ~/.hotwave/data/hotwave.db                        │
                    └────────────────────────────────────────────────────────────────┘
```

单端口设计：HTTP 与 WebSocket 共用 `8791`，WebSocket 走 `/ws`。这样 Tailscale 只需要暴露一个入口：

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8791
```

> 兼容保留 `:18789` 本机网关，供本机脚本/未来桌面端使用；手机端统一走 `8791/ws`。

### 3.2 模块分层

| 层 | 目录 | 职责 |
|----|------|------|
| 内核 | [src/kernel](src/kernel) | Agent 循环、事件流、工具契约与注册表、参数校验、SSE 编码 |
| 数据 | [src/data](src/data) | SQLite、单用户数据仓库、行情 provider（direct / server） |
| 运行时 | [src/runtime](src/runtime) | 组合根、客户端 API、配对、会话 Agent、网关、监控、通知 |
| 工具 | [src/tools](src/tools) | 行情、交易、文件/命令工具 |
| 交易 | [src/trader](src/trader) | 交易路由、模拟盘、东方财富实盘、记录落库、验证码 |
| 渠道 | [src/channels](src/channels) | Telegram、飞书、钉钉、微信 |
| 通用 | [src/common](src/common) | 路径、环境、单实例锁、OCR、股票标注 |

关键文件：

- [src/data/db.ts](src/data/db.ts)：SQLite 建库、WAL、备份
- [src/data/stores.ts](src/data/stores.ts)：交易/日志/简报/告警/自选/对话/设备
- [src/data/providers/direct.ts](src/data/providers/direct.ts)：内置行情路径分发
- [src/runtime/api.ts](src/runtime/api.ts)：APP/桌面客户端 API
- [src/runtime/pairing.ts](src/runtime/pairing.ts)：扫码配对与单手机约束
- [src/runtime/chat-sse.ts](src/runtime/chat-sse.ts)：对话 SSE
- [src/trader/router.ts](src/trader/router.ts)：交易路由与风控闸

## 4. 目录结构

```
hotwave/
├── src/                       核心运行时（npm 包 hotwave）
│   ├── cli.ts                 CLI（init/start/pair/unpair/devices/export/doctor）
│   ├── kernel/                Agent 循环与插件内核
│   ├── data/                  SQLite、数据仓库、行情 provider
│   ├── runtime/               运行时、客户端 API、网关、配对
│   ├── tools/ / trader/       工具、交易路由、模拟盘、实盘
│   ├── channels/              IM 渠道
│   ├── capabilities/          长期记忆
│   ├── common/                路径/环境/锁/OCR
│   └── dev/                   selftest（legacy）、test-offline
├── workspace-templates/       Agent 工作区模板
├── skills/auto-trade/         自动交易技能说明
├── scripts/dev.mjs            开发启动器（自动选择 Node >= 22）
├── docs/                      客户端契约与配对说明
├── apps/
│   ├── mobile/                Flutter 手机端（可选）
│   │   └── packages/flutter_kline/   vendored K 线组件（Apache-2.0）
│   └── desktop/               桌面端（预留，可选）
├── .env.example               配置模板
└── README.md
```

## 5. 快速开始

### 5.1 环境要求

- **Node.js >= 22**
- **pnpm >= 10**（仓库锁定 10.23）
- **模型 API Key**：ANTHROPIC_API_KEY 或 OPENAI_API_KEY
- **Python 3**（可选，仅实盘验证码识别）
- **Tailscale**（手机远程访问时需要）

### 5.2 安装与启动

```bash
pnpm install
cp .env.example .env        # 至少填写模型与 Key
pnpm dev                    # 开发模式（tsx 跑源码）
```

或从 npm 安装：

```bash
npm i -g hotwave
hotwave init
hotwave start
```

首次启动会创建 `~/.hotwave`（工作区、配置、SQLite 数据库），并输出：

```
[runtime] home=~/.hotwave workspace=...
[runtime] listening http://127.0.0.1:8791
[runtime] 内嵌网关 ws://127.0.0.1:8791/ws
```

验证：

```bash
curl http://127.0.0.1:8791/health
curl http://127.0.0.1:8791/api/health
```

### 5.3 手机配对（Tailscale）

1. 主机与手机加入同一个 tailnet。
2. 主机暴露单端口：

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8791
```

3. 配置配对地址（写进 `.env` 后重启）：

```env
HOTWAVE_PUBLIC_URL=https://<你的机器>.tailnet.ts.net
```

4. 生成二维码：

```bash
hotwave pair
```

终端会打印配对二维码与链接（2 分钟有效、单次使用）。手机 APP 扫码后即完成绑定，**无需账号登录**。

5. 管理设备：

```bash
hotwave devices    # 查看已配对设备
hotwave unpair     # 解除配对（换机或设备丢失时使用）
```

> **单手机约束**：同一实例只允许一部手机。换机必须先 `hotwave unpair`，再 `hotwave pair`；直接扫码会被拒绝并提示。

### 5.4 非 Tailscale 场景

不配置 `HOTWAVE_PUBLIC_URL` 时，`hotwave pair` 会使用本机局域网 IPv4，二维码只在同一局域网内有效。生产使用不建议这样暴露。

## 6. 配置参考

### 6.1 加载顺序

1. `~/.hotwave/.env`
2. 当前工作目录 `.env`（覆盖前者）

### 6.2 模型与运行时

| 变量 | 默认值 | 说明 |
|------|--------|------|
| HOTWAVE_PROVIDER | anthropic | anthropic / openai / google |
| HOTWAVE_MODEL | deepseek-chat | 必须与 provider 匹配，建议显式设置 |
| HOTWAVE_BASE_URL | 空 | 代理或兼容端点 |
| ANTHROPIC_API_KEY / OPENAI_API_KEY | 空 | 运行时从二者之一读取 |
| AGENT_SYSTEM_PROMPT | 内置 A 股分析师 | 覆盖系统提示 |
| AGENT_MAX_TURNS | 6 | 单次 run 最大轮次 |
| AGENT_MAX_TOKENS | 8192 | 单轮输出上限 |
| AGENT_RUNTIME_HOST / PORT | 127.0.0.1 / 8791 | HTTP 与 /ws 监听地址 |
| AGENT_RUNTIME_TOKEN | 空 | 本机管理 Token（手机用设备密钥） |
| HOTWAVE_GW_PORT | 18789 | 兼容的本机网关端口 |
| HOTWAVE_PUBLIC_URL | 空 | 二维码中的主机地址（Tailscale 域名） |
| HOTWAVE_HOME | ~/.hotwave | 数据根目录 |
| AGENT_WORKSPACE | HOTWAVE_HOME/workspace | 工作区 |
| TZ | 系统时区 | 建议 Asia/Shanghai |

### 6.3 行情数据源

| 变量 | 默认值 | 说明 |
|------|--------|------|
| HOTWAVE_DATA_SOURCE | direct | direct 内置直连；server 兼容旧后端 |
| TRADE_API_BASE | http://localhost:8000/api | 仅 server 模式使用 |

内置 direct 覆盖：报价、K 线、分时、逐笔、F10、热榜、异动票池、大单、全市场列表/搜索、资讯、交易日历。

### 6.4 交易与风控

| 变量 | 默认值 | 说明 |
|------|--------|------|
| TRADE_MODE | paper | paper / live |
| LIVE_TRADE_ENABLED | false | 实盘第二道开关 |
| TRADE_DRY_RUN | false | true 时写类工具只预演 |
| PAPER_INITIAL_CASH | 1000000 | 模拟盘初始资金 |
| MAX_POSITION_RATIO | 0.3 | 单票仓位上限 |
| MAX_ORDER_AMOUNT | 100000 | 单笔金额上限（元） |
| LIVE_TRADE_SESSION_ONLY | true | 实盘仅交易时段 |
| MAX_LIVE_ORDERS_PER_DAY | 20 | 实盘每日下单上限 |
| APPROVAL_MODE | always-auto | guarded 时写类工具拦截 |

### 6.5 监控与心跳

| 变量 | 默认值 | 说明 |
|------|--------|------|
| MONITOR_ENABLED | true | 值为 false 时关闭 |
| MONITOR_INDEX_LIST | 4 个默认指数 | 逗号分隔 |
| MONITOR_INTERVAL | 5 | 轮询间隔（秒） |
| MONITOR_PRICE_PCT | 3.0 | 涨跌幅阈值（%） |
| MONITOR_VOLUME_RATIO | 2.0 | 放量倍数 |
| MONITOR_QUOTE_SOURCE | auto | auto / direct / tencent |
| HOTWAVE_HEARTBEAT | true | 值为 false 时关闭 |
| HOTWAVE_HEARTBEAT_INTERVAL_MS | 600000 | 心跳间隔 |
| HEARTBEAT_START / END | 09:00 / 15:20 | 活跃时段 |

### 6.6 IM 渠道与 OCR

渠道变量见 `.env.example`：TELEGRAM_*、FEISHU_*、DINGTALK_*、WECHAT_*，以及 `CHANNELS_ENABLED`、`CHANNELS`。

OCR：`HOTWAVE_PYTHON` 指定解释器，`HOTWAVE_PIP_INDEX` 指定 pip 源。

## 7. 客户端接入（APP / 桌面端）

> 完整契约见 [docs/client-api.md](docs/client-api.md)；配对与 Tailscale 见 [docs/pairing.md](docs/pairing.md)。手机端源码在 [apps/mobile](https://github.com/corning/hotwave/tree/main/apps/mobile)。

### 7.1 配对协议

```
主机: hotwave pair
  → POST /api/pair/ticket（仅本机）
  → 返回 { url, expiresAt }，二维码内容为 url#t=<ticket>

APP: 扫码 → POST /api/pair/redeem { ticket, deviceName, platform }
  → 返回 { deviceId, deviceSecret }
  → APP 存 Keychain/Keystore，后续请求带 Authorization: Bearer <deviceSecret>
```

- 票据 2 分钟有效、单次使用、失败 5 次锁定 10 分钟。
- 设备密钥只存 SHA-256 哈希，可在主机 `hotwave devices` 查看。
- 解绑立即失效；旧连接在下一请求被拒。
- 本机回环请求（CLI/桌面端本地）可免鉴权；远程必须带设备密钥。

### 7.2 客户端接口

客户端只需要把原来的宿主地址换成本机 `http://host:8791`（Tailscale 下为 `https://host.tailnet.ts.net`），并携带设备密钥。

主要接口：

| 能力 | 路径 |
|------|------|
| 健康检查 | GET /api/health |
| 对话 | POST /api/chat/send（SSE）、GET /api/chat/history、POST /api/chat/abort |
| 状态/事件 | GET /api/agent/state、GET /api/agent/events（SSE） |
| 监控 | GET /api/monitor/status、POST /api/monitor/subscribe、POST /api/monitor/unsubscribe、GET /api/monitor/alerts（SSE）、GET /api/monitor/search-stocks |
| 行情 | GET /api/stock/{quote,quote-batch,kline,detail,timeline,trades,f10,hot,search} |
| 交易 | GET /api/trades、GET /api/trades/stats、GET /api/trades/status、POST /api/trades/liquidate |
| 日志/简报 | GET /api/execution-logs、GET /api/heartbeat-reports、GET /api/heartbeat-reports/unread、POST /api/heartbeat-reports/read |
| 自选 | GET/POST /api/watchlist、DELETE /api/watchlist/{symbol} |
| 账户 | GET /api/account/summary |
| 资讯 | GET /api/news/eastmoney |
| 配对 | POST /api/pair/ticket、POST /api/pair/redeem、GET /api/pair/status、POST /api/pair/unpair |

成功响应统一为 `{ ok: true, payload }`；错误为 `{ ok: false, error }`。
例外：`/api/chat/history` 返回顶层 `messages`，`/api/heartbeat-reports/unread` 返回顶层 `unread`，与原 APP 解析保持一致。

### 7.3 桌面端

桌面端（Tauri）可作为本机客户端直连 `127.0.0.1:8791`，复用同一套 `/api`；本期不实现，方案后续单独评估。

## 8. HTTP 与 WebSocket 接口

### 8.1 运行时 HTTP（本机运维）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /health | 运行时健康检查 |
| GET | /state | 运行状态与心跳信息 |
| POST | /chat/send | 对话 SSE（本机调试） |
| POST | /chat/abort | 中断当前对话 |
| GET/POST | /monitor/status、/monitor/subscribe 等 | 监控 |
| GET/POST | /approvals | 本地审批 |

### 8.2 WebSocket /ws

同一端口 `8791`，路径 `/ws`（另有 `18789` 兼容端口）。

握手：

```
Server                                Client
  │◀──── WebSocket 连接 ────────────────│
  ├─ event: connect.challenge ─────────▶│ nonce
  │◀──── req: connect ──────────────────┤ { token: deviceSecret, nonce }
  ├─ 校验设备密钥 / 网关 Token           │
  ├─ res: HelloOk ─────────────────────▶│ protocol, methods, events, device
```

`HelloOk.device` 返回 `{ id, role, name }`，客户端据此展示配对状态。

### 8.3 SSE 事件

| event | data | 说明 |
|-------|------|------|
| delta | content | 正文增量 |
| reasoning_delta | text | 推理内容 |
| thinking | tool | 工具开始 |
| thinking_done | tool, isError | 工具结束 |
| final | content | 最终文本 |
| error | message | 运行错误 |
| done | messageId | 流结束 |

## 9. 工具清单

默认 26 个。DSH 插件可追加（默认 `dsh_` 前缀）。

**行情（9）**：finance_kline、finance_pankou_data、finance_index_data、finance_f10_data、finance_10jqka_hot、finance_eastmoney_hot、market_anomaly、market_big_order、market_analysis。

**交易（10）**：trader_login、trader_mode、trader_balance、trader_position、trader_entrust、trader_deal、trader_buy、trader_sell、trader_cancel、trader_stock_info。

**文件/命令（6）**：read、write、edit、exec、list、grep。

**OCR（1）**：ocr_captcha。

文件工具限制在工作区内；`exec` 不是操作系统级沙箱。

## 10. 交易与风控

| 模式 | 条件 | 行为 |
|------|------|------|
| paper | 默认 | 内存撮合，T+1，不下真实委托 |
| live | TRADE_MODE=live 且 LIVE_TRADE_ENABLED=true | 东方财富网页交易接口 |
| dry-run | TRADE_DRY_RUN=true | 写类工具只预演 |

风控闸（TradeRouter）：

- 交易时段（北京时间 09:25-11:30 / 13:00-15:00）
- 单笔金额上限、单票仓位上限
- 实盘：ST/退市、涨跌停、必须限价、每日次数、可用持仓
- **0 元成交护栏**：行情不可用时直接拒单，不会以零成本建仓

交易记录、执行日志、心跳简报均写本地 SQLite；模拟盘重启时从 `trades` 表重放持仓与现金。

## 11. 监控、心跳与通知

- 监控引擎随网关启动，5 秒轮询，涨跌幅/放量/涨跌停告警，60 秒同标的冷却，告警落 `monitor_alerts`。
- 心跳默认 10 分钟一次，盘中注入 `STRATEGY.md`，结果推 IM 并写 `heartbeat_reports`。
- 心跳与对话是两条独立 lane；心跳 LLM 调用串行，避免并发下单。
- NotificationRouter 按渠道配置推送心跳/告警/时段切换。

## 12. 数据存储与备份

```
~/.hotwave/data/
├── hotwave.db        SQLite（WAL）
├── hotwave.db-wal
├── all_stocks.json   全市场列表缓存（每日刷新）
└── backup-*.db       VACUUM INTO 快照
```

表结构（单用户，无 user_id）：

| 表 | 内容 |
|----|------|
| trades | 成交记录（含策略标签、盈亏） |
| execution_logs | 执行/风控日志 |
| heartbeat_reports | 心跳简报（runId 去重、token 用量） |
| monitor_alerts | 监控告警原始 JSON |
| watchlist | 自选股 |
| chat_messages | 对话历史（跨重启） |
| devices | 配对设备（单手机唯一索引） |
| settings | 键值（已读时间等） |

备份：

```bash
hotwave export                # → ~/.hotwave/data/backup-<时间>.db
hotwave export /path/to.db    # 指定目标
```

## 13. 开发与测试

手机端（可选）单独构建：

```bash
cd apps/mobile
flutter pub get
flutter analyze
flutter build apk --debug
```

桌面端目录 `apps/desktop` 为占位，方案确认后再迁入。


```bash
pnpm install
pnpm build            # tsc
pnpm dev              # tsx 跑源码
pnpm test:offline     # 离线自测（不依赖任何后端）
pnpm test:integration # legacy：需要旧 hotwave_server，已不推荐
```

`test:offline` 覆盖：

- SQLite 建库与表结构（无 users 等多用户表）
- 交易/日志/简报/告警/自选 CRUD
- 内置行情 provider（mock 上游：quote/kline 解析）
- 行情不可用时的 0 元成交护栏
- 单手机配对约束、票据过期、解绑重配
- 客户端 API：health、配对鉴权、交易、自选、历史
- 数据库 VACUUM INTO 备份

## 14. 排障

| 现象 | 原因 | 处理 |
|------|------|------|
| 端口被占用 | 已有实例或其它程序 | `lsof -nP -iTCP:8791`；停旧实例或 `--take-over` |
| 手机扫码后连不上 | Tailscale 未连通 / PUBLIC_URL 错 | 手机先连 tailnet；确认 `tailscale serve` 与 `HOTWAVE_PUBLIC_URL` |
| 扫码提示已配对 | 单手机约束 | 主机执行 `hotwave unpair` 后重新 `hotwave pair` |
| 行情工具报数据获取失败 | 上游网络受限 | 检查主机能否访问 `qt.gtimg.cn` / `push2.eastmoney.com` |
| 监控 lastSource=tencent | provider 取数失败，已回落 | 属正常兜底；持续出现再查网络 |
| 心跳无简报 | 非活跃时段 / 上游失败 / 模型无输出 | `GET /state` 看 heartbeat 字段与日志 |
| 数据库被锁 | 非单实例或外部工具占用 | 关闭外部 SQLite 客户端；Hotwave 本身强制单实例 |
| 换机后旧手机仍能连 | 未解绑 | `hotwave unpair`；旧密钥立即失效 |

诊断：

```bash
hotwave paths
hotwave doctor
hotwave devices
curl http://127.0.0.1:8791/api/health
```

## 15. 安全与免责

- 默认只监听 `127.0.0.1`；远程访问请通过 Tailscale，不要直接暴露公网。
- 手机必须扫码配对；设备密钥存于系统钥匙串，主机只存哈希。
- 默认模拟盘；实盘需 `TRADE_MODE=live` 与 `LIVE_TRADE_ENABLED=true`。
- `~/.hotwave` 含账户与交易数据，权限 600；不要把 `.env`、数据库、工作区提交到 Git。
- 默认 `APPROVAL_MODE=always-auto`，写类工具不产生人工确认；真正的实盘边界是交易模式与风控开关。
- 模型可能判断错误，行情也可能异常；任何自动交易都建议先模拟盘验证。
- 本项目不构成投资建议，不承诺收益。

## 16. License

本仓库采用**分组件授权**：

| 部分 | 许可证 |
|------|--------|
| 核心运行时（仓库根目录、npm 包 `hotwave`） | **MIT**，详见 [LICENSE](LICENSE) |
| [apps/mobile](https://github.com/corning/hotwave/tree/main/apps/mobile) | **仅个人使用免费**（非商业），详见 [apps/mobile/LICENSE](https://github.com/corning/hotwave/blob/main/apps/mobile/LICENSE) |
| [apps/desktop](https://github.com/corning/hotwave/tree/main/apps/desktop) | **仅个人使用免费**（非商业），详见 [apps/desktop/LICENSE](https://github.com/corning/hotwave/blob/main/apps/desktop/LICENSE) |
| `apps/mobile/packages/flutter_kline` | Apache-2.0（第三方，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)） |

客户端允许个人免费使用、复制与修改；**任何商业使用需获得书面授权**（付费服务、商业产品集成、企业内部商业使用均包含在内）。

Copyright (c) 2026 voocel（核心运行时）  
Copyright (c) 2026 Corning（手机端 / 桌面端）
