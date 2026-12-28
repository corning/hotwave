# HotWave 热浪

> 面向 A 股市场的个人金融 AI Agent 终端：对话投研、行情工具、模拟/实盘（目前仅支持东方财富）交易、实时监控与定时决策；数据落本地 SQLite，支持桌面端/手机移动端可通过扫码配对接入。

![Node](https://img.shields.io/badge/node-%3E%3D22-339933)
![SQLite](https://img.shields.io/badge/storage-SQLite-003B57)
![License](https://img.shields.io/badge/core-MIT-brightgreen) ![License](https://img.shields.io/badge/apps-BSL%201.1-orange)
![Mobile](https://img.shields.io/badge/mobile-Flutter-02569B)

## 仓库结构

本仓库采用 **核心 MIT 开源 + 客户端源码可见（BSL）**：核心运行时与可选客户端分开发布，**核心可独立运行**

| 目录 | 内容 | 是否必需 | 许可证 |
|------|------|----------|--------|
| 根目录 | 核心运行时 / npm 包 `hotwave`（CLI + Agent + 数据 + 交易） | 必需 | MIT |
| [apps/mobile](https://github.com/corning/hotwave/tree/main/apps/mobile) | Flutter 手机端（扫码配对、对话、行情、交易记录、简报） | 可选 | BSL 1.1（源码可见） |
| [apps/desktop](https://github.com/corning/hotwave/tree/main/apps/desktop) | 桌面端（Tauri 2 + Vue 3，界面参考 DeepSeek Harness 桌面端） | 可选 | BSL 1.1（源码可见） |
| [docs](docs) | 客户端接口契约与配对说明 | 文档 | 同所属组件 |

```bash
pnpm install && pnpm build && pnpm start      # 只跑核心，建议安装桌面端，方便配置
cd apps/mobile && flutter pub get && flutter run   # 可选手机端
```

- 客户端契约：[docs/client-api.md](docs/client-api.md)
- 配对与 Tailscale：[docs/pairing.md](docs/pairing.md)

## 下载客户端安装包

客户端都没有在应用商店分发，安装包托管在 [GitHub Releases](https://github.com/corning/hotwave/releases/tag/v0.2.11)，可直接下载或手机扫码。

**手机端**（GitHub Releases 托管）：

| 平台 | 安装包 | 大小 | 说明 |
|------|--------|------|------|
| Android | [HotWave-1.0.2-android.apk](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-1.0.2-android.apk) | 33 MB | release 构建，当前使用 debug 签名，可直接侧载安装；发布版仅允许 HTTPS（Tailscale） |
| HarmonyOS | [HotWave-1.0.2-harmonyos.hap](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-1.0.2-harmonyos.hap) | 21 MB | 调试签名，需开发者模式，用 `hdc install` 安装 |
| iOS | 暂未提供 | — | 可自行下载源码本地编译安装|

**手机扫码直接下载**

| Android（APK） | HarmonyOS（HAP） |
|:---:|:---:|
| <img src="docs/assets/qrcode-android.png" width="180" alt="Android APK 下载二维码" /> | <img src="docs/assets/qrcode-harmonyos.png" width="180" alt="HarmonyOS HAP 下载二维码" /> |
| 扫码下载 Android APK（33 MB） | 扫码下载 HarmonyOS HAP（21 MB） |

二维码内容为 GitHub Releases 的安装包直链（`v0.2.11`）

校验：[SHA256SUMS-mobile.txt](https://github.com/corning/hotwave/releases/download/v0.2.11/SHA256SUMS-mobile.txt)。

**桌面端**（GitHub Releases 托管）：

| 平台 | 安装包 | 大小 | 说明 |
|------|--------|------|------|
| macOS (x64) | [HotWave-0.2.9-macos-x64.dmg](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-0.2.9-macos-x64.dmg) | 3.8 MB | Tauri 2 + Vue 3；未签名 / 未公证，首次打开请见下方 [macOS 首次打开说明](#macos-首次打开未签名--未公证) |
| Windows (x64) | [HotWave-0.2.9-windows-x64-setup.exe](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-0.2.9-windows-x64-setup.exe) | 2.3 MB | NSIS 安装包；未签名，SmartScreen 可能提示，首次安装请见下方 [Windows 首次安装说明](#windows-首次安装未签名)；需要 WebView2 运行时（Windows 11 / 新版 Windows 10 自带） |

校验：[SHA256SUMS-desktop.txt](https://github.com/corning/hotwave/releases/download/v0.2.11/SHA256SUMS-desktop.txt)。

### macOS 首次打开（未签名 / 未公证）

桌面端 DMG 未签名、未公证，浏览器下载后 macOS 会提示「无法打开 “HotWave”，因为无法验证开发者」。这是 Gatekeeper 对未公证应用的正常拦截，不代表安装包损坏。请先确认安装包来自本仓库 GitHub Releases，然后：

1. 将 DMG 中的 `HotWave.app` 拖到「应用程序」。
2. 在终端执行：

   ```bash
   xattr -dr com.apple.quarantine /Applications/HotWave.app
   open /Applications/HotWave.app
   ```

   如果应用还在下载目录或其它位置，把路径换成实际路径即可。
3. 或者打开「系统设置 → 隐私与安全性 → 安全性」，找到 HotWave 的拦截记录，点击「仍要打开」并确认。

> 在 macOS 15 及更新版本上，右键 →「打开」可能仍会弹出该提示，请使用上面的终端命令或「仍要打开」。该命令只会移除本次下载给 `HotWave.app` 添加的隔离属性（quarantine），不会关闭其他应用的 Gatekeeper 保护；请确认来源可信后再执行。重新下载新版本后可能需要对新的 `.app` 再执行一次。

### Windows 首次安装（未签名）

Windows 安装包未签名，浏览器下载后可能弹出「Windows 已保护你的电脑」（Microsoft Defender SmartScreen）。这是 Windows 对未签名、暂无声誉的应用的常规拦截，不代表安装包损坏。请先确认安装包来自本仓库 GitHub Releases，并核对 [SHA256SUMS-desktop.txt](https://github.com/corning/hotwave/releases/download/v0.2.11/SHA256SUMS-desktop.txt)，然后按以下方式放行：

1. 在 SmartScreen 弹窗中点击「更多信息」，再点击「仍要运行」。
2. 也可以先解除“来自网络”标记再运行：
   - 右键安装包 → 属性 → 勾选「解除锁定」→ 确定，然后双击安装；
   - 或在 PowerShell 中执行：

     ```powershell
     Unblock-File .\HotWave-0.2.9-windows-x64-setup.exe
     ```

     然后双击安装。
3. 如果解除锁定后仍出现 SmartScreen 提示，仍按第 1 步点击「更多信息 → 仍要运行」。

> 上述操作只会放行当前这个安装包，不会关闭系统 SmartScreen；请务必确认安装包来源和 SHA256 校验值。重新下载新版本后可能需要再次放行。安装包需要 WebView2 运行时（Windows 11 / 新版 Windows 10 通常已自带）。

> **Node.js 版本**：HotWave 需要 Node.js 22.12 或更高版本（推荐 Node.js 22 LTS 最新版）。若启动时提示 `ERR_REQUIRE_ESM` 或日志末尾出现 `Node.js v20.x`，说明当前使用的是过旧的 Node.js；请安装 [Node.js 22 LTS](https://nodejs.org/) 或使用 nvm 执行 `nvm use 22` 后重新打开桌面端/终端。

> **运行时自动安装与更新**：桌面端安装时会检查本机 HotWave 核心运行时（`hotwave` 命令或 `~/.hotwave` 数据目录），并比较 CLI 版本与 npm 上的最新版本。
> Windows 安装器在安装阶段执行 `npm install -g hotwave@latest --registry=https://registry.npmmirror.com`（未安装则安装、已安装但不是最新则更新）；macOS DMG 为拖拽安装、无法执行脚本，桌面端每个版本首次启动时做同样的版本检查与安装/更新。
> 安装/更新统一使用国内 npm 镜像 `--registry=https://registry.npmmirror.com`，依赖本机已有 Node.js 22.12+（npm）与网络；未检测到 npm 时会提示先安装 Node.js。
>
> **本地运行时自动启动**：如果未在设置页配置远程服务器地址（运行时地址为本机回环地址），桌面端启动时会检查本地 HotWave 运行时是否已启动；未启动则自动执行 `hotwave start`，等待健康检查通过后连接（CLI 未安装或不是最新时会先安装/更新）。配置了远程地址时不会自动启动本地运行时。

安装包统一托管在 GitHub Releases；发布新版本时上传对应 Release 资产并同步更新本页链接与二维码即可。

## 界面预览

### 手机端

| 驾驶舱 | 账户与设置 | 热点资讯 | 自选股 |
| :---: | :---: | :---: | :---: |
| <img src="docs/assets/app-images/a001.jpg" width="150" alt="手机端 - 驾驶舱" /> | <img src="docs/assets/app-images/a002.jpg" width="150" alt="手机端 - 账户与设置" /> | <img src="docs/assets/app-images/a003.jpg" width="150" alt="手机端 - 热点资讯" /> | <img src="docs/assets/app-images/a004.jpg" width="150" alt="手机端 - 自选股" /> |

<sub>手机端支持扫码配对、对话投研、行情与自选、热点资讯、模拟 / 实盘账户、简报、监控与主题设置。</sub>

### 桌面端

![桌面端界面预览：对话与运行概览](docs/assets/desk-images/001.png)

<sub>桌面端：对话、行情、交易、简报、监控、日志、分类设置与运行概览，界面参考 DeepSeek Harness。</sub>

## 目录

- [仓库结构](#仓库结构)
- [下载客户端安装包](#下载客户端安装包)
- [界面预览](#界面预览)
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
- [16. 联系作者](#16-联系作者)
- [17. License](#17-license)

---

## 1. 项目简介

HotWave（热浪）是一个面向 A 股市场的个人金融 Agent终端：核心运行时采用 MIT 许可证开源，客户端源码可见（BSL 1.1，非 OSI 开源）。集成大模型、工具调用、行情数据、交易通道、风控、监控、定时任务和本地数据库装进同一个进程，对外提供 HTTP/SSE 与 WebSocket 两种接入方式。

本项目仅用于技术分享与学习研究，不提供证券投资顾问服务，也不推荐具体股票。

设计取向：

- **独立端优先**：行情数据由内置 provider 直连上游，不依赖任何后端服务即可完整运行。
- **单用户**：一台设备一个 Agent，数据全部在 `~/.hotwave`。
- **本地持久化**：交易记录、执行日志、心跳简报、监控告警、对话历史、自选股全部落本地 SQLite。
- **扫码配对**：手机 APP 扫二维码即完成绑定，走Tailscale私有网络；同一实例只允许一部手机。
- **统一风控闸**：默认模拟盘、仅支持东方财富账号实盘（注意：本程序不负责任何损失，请自担风险）。

## 2. 功能特性

| 能力 | 说明 |
|------|------|
| 对话式投研 | HTTP/SSE 与 WebSocket chat，流式输出推理、工具状态与最终答复；支持图片、PDF、Word、txt 等附件（上传、粘贴、拖拽） |
| 29 个内置工具 | 9 个行情、10 个交易、6 个文件/命令、3 个长期记忆、1 个 OCR |
| 内置行情源 | 腾讯 / 东方财富 / 同花顺直连，接口契约与原后端一致 |
| 模拟盘 / 实盘 | 默认模拟盘；实盘需同时开启 TRADE_MODE=live 与 LIVE_TRADE_ENABLED=true |
| 统一风控闸 | 交易时段、单笔金额、单票仓位；实盘另有 ST、涨跌停、限价、每日次数校验 |
| 本地 SQLite | 交易/日志/简报/告警/自选/对话历史，支持一致性备份 |
| 扫码配对 | 一次性票据 + 设备密钥，单手机约束，可随时解绑 |
| 进程内监控 | 默认 5 秒轮询，涨跌幅/放量/涨跌停告警，60 秒同标的冷却 |
| 心跳决策 | 默认 10 分钟唤醒（北京时间、仅交易日），注入 HEARTBEAT.md/STRATEGY.md；无 STRATEGY.md 只分析不下单 |
| 通知路由 | 心跳简报、监控告警、时段切换按渠道配置推送到 IM |
| 多模型 | 基于 pi-ai，支持 Anthropic、OpenAI 及兼容端点 |
| 上下文压缩 | 超预算时把早期消息摘要进 system prompt，最近消息原样保留 |
| 长期记忆 | memory_search / memory_get / memory_save 接入 Agent，工作区文档注入系统提示 |
| 验证码识别 | 内置 ddddocr-node，按需启动一次性 Node 工作进程 |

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

> HTTP、`/ws`、客户端 API 全部只走 `8791`。

### 3.2 模块分层

| 层 | 目录 | 职责 |
|----|------|------|
| 内核 | [src/kernel](src/kernel) | Agent 循环、事件流、工具契约与注册表、参数校验、SSE 编码 |
| 数据 | [src/data](src/data) | SQLite、单用户数据仓库、内置行情 provider（direct） |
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
- [src/runtime/auth.ts](src/runtime/auth.ts)：HTTP/WS 统一鉴权与反代识别
- [src/runtime/prompt.ts](src/runtime/prompt.ts)：工作区文档注入系统提示
- [src/kernel/compact.ts](src/kernel/compact.ts)：上下文裁剪/压缩
- [src/common/market-time.ts](src/common/market-time.ts)：北京时间与交易日历
- [src/trader/router.ts](src/trader/router.ts)：交易路由、写锁、风控与实盘对账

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
│   └── dev/                   test-offline（离线自测）
├── workspace-templates/       Agent 工作区模板
├── skills/auto-trade/         自动交易技能说明
├── scripts/dev.mjs            开发启动器（自动选择 Node >= 22）
├── docs/                      客户端契约与配对说明
├── apps/
│   ├── mobile/                Flutter 手机端（可选）
│   │   └── packages/flutter_kline/   vendored K 线组件（Apache-2.0）
│   └── desktop/               桌面端（Tauri 2 + Vue 3，可选）
├── .env.example               配置模板
└── README.md
```

## 5. 快速开始

### 5.1 环境要求

- **Node.js >= 22.12**
- **pnpm >= 10**（仓库锁定 10.23）
- **模型 API Key**：ANTHROPIC_API_KEY 或 OPENAI_API_KEY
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
[runtime] WebSocket ws://127.0.0.1:8791/ws
[runtime] 已生成 WebSocket 管理员 Token 并写入 ~/.hotwave/.env
```

验证：

```bash
curl http://127.0.0.1:8791/health
curl http://127.0.0.1:8791/api/health
```

终端里也可以直接对话并附加文件（图片、PDF、Word、txt 等）：

```bash
hotwave chat "总结这份报告" --file report.pdf --image chart.png
cat question.txt | hotwave chat --file report.pdf
```

### 5.3 手机配对（Tailscale）

1. 主机与手机加入同一个 tailnet。(不清楚请点击了解，组建个人私域网络，远程连家里电脑。https://tailscale.com/)
2. 主机暴露单端口：

```bash
tailscale serve --bg --https=443 http://127.0.0.1:8791
```

3. 配置配对地址（写进 `.env` 后重启）：

```env
HOTWAVE_PUBLIC_URL=https://<你的机器>.tailnet.ts.net
```

4. 确认 Tailscale 反代请求仍需要鉴权：远程请求会带代理头，运行时不会按回环放行；管理员 Token 已自动生成到 `~/.hotwave/.env`。
5. 生成二维码：

```bash
hotwave pair
```

终端会打印配对二维码与链接（也可在桌面客户端生成，2 分钟有效、单次使用）。手机 APP 扫码后即完成绑定。

6. 管理设备：

```bash
hotwave devices    # 查看已配对设备
hotwave unpair     # 解除配对（换机或设备丢失时使用）
```

> **单手机约束**：同一实例只允许一部手机。换机必须先 `hotwave unpair`，再 `hotwave pair`；直接扫码会被拒绝并提示。

### 5.4 非 Tailscale 场景

不配置 `HOTWAVE_PUBLIC_URL` 时，`hotwave pair` 会使用本机局域网 IPv4，二维码只在同一局域网内有效。生产使用不建议这样暴露。

## 6. 配置参考

### 6.1 用 CLI 管理配置（推荐）

配置统一落在 `~/.hotwave/.env`，用 `hotwave` 命令读写，避免手改出错：

```bash
hotwave config                          # 列出全部可配置项与当前值（敏感值打码）
hotwave get TRADE_MODE                  # 查看单项
hotwave get HOTWAVE_GW_TOKEN --reveal   # 查看敏感项明文
hotwave set TRADE_MODE=live             # 修改单项
hotwave set TRADE_MODE=live LIVE_TRADE_ENABLED=true   # 一次多项
hotwave unset HOTWAVE_PUBLIC_URL        # 取消（行注释保留，可再次 set 恢复）
```

特点：

- **只接受已登记的变量**：拼错或不存在的键会被拒绝，并提示正确名称（如旧别名 `AGENT_RUNTIME_TOKEN` → `HOTWAVE_GW_TOKEN`）
- **写入前校验**：`TRADE_MODE=bogus`、`AGENT_RUNTIME_PORT=70000` 这类非法值会被直接拒绝
- **保留注释与分组**：模板里被注释的 `# TRADE_MODE=...` 会被原位改写成生效行，不会打乱文件结构
- **自动收紧权限**：文件写回后为 `600`
- 修改后需**重启运行时**生效：`hotwave restart` 会停止当前实例并用最新 `.env` 重新启动（也可以 `hotwave stop` 后再 `hotwave start`）；`hotwave set` 会提示当前运行的 pid。桌面端在设置页保存 `.env` 参数后会自动重启运行时使其生效。

### 6.2 加载顺序

1. `~/.hotwave/.env`
2. 当前工作目录 `.env`（覆盖前者）

### 6.3 模型与运行时

| 变量 | 默认值 | 说明 |
|------|--------|------|
| HOTWAVE_PROVIDER | anthropic | anthropic / openai / google |
| HOTWAVE_MODEL | **必填** | 模型 ID，必须与 provider 匹配；不提供猜测默认值 |
| HOTWAVE_MODEL_VISION | auto | 图片输入能力：`auto` 按内置模型表判断，`on` / `off` 强制开启或关闭（自定义视觉模型用） |
| HOTWAVE_BASE_URL | 空 | 代理或兼容端点 |
| ANTHROPIC_API_KEY / OPENAI_API_KEY | 空 | 按 provider 选择：anthropic 用前者，openai/google 用后者 |
| AGENT_SYSTEM_PROMPT | 内置 A 股分析师 | 覆盖系统提示 |
| AGENT_MAX_TURNS | 6 | 单次 run 最大轮次 |
| AGENT_MAX_TOKENS | 8192 | 单轮输出上限 |
| AGENT_RUNTIME_HOST / PORT | 127.0.0.1 / 8791 | HTTP 与 /ws 监听地址 |
| HOTWAVE_GW_TOKEN | 空 | 管理员 Token；留空时首次启动自动生成并写入 `~/.hotwave/.env`（`AGENT_RUNTIME_TOKEN` 仅旧部署兼容） |
| HOTWAVE_PUBLIC_URL | 空 | 二维码中的主机地址（Tailscale 域名） |
| HOTWAVE_HOME | ~/.hotwave | 数据根目录 |
| AGENT_WORKSPACE | HOTWAVE_HOME/workspace | 工作区 |

### 6.4 行情数据源

行情**全部内置**，无需任何配置：报价、K 线、分时、逐笔、F10、热榜、异动票池、大单、全市场列表/搜索、资讯、交易日历均由 `src/data/providers/direct` 直连上游（腾讯 / 东方财富 / 同花顺）。

### 6.5 交易与风控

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
| STOCK_ACCOUNT_USERNAME | 空 | **实盘资金账号**（东方财富登录账号） |
| STOCK_ACCOUNT_PASSWORD | 空 | **实盘交易密码**（东方财富登录密码） |

#### 实盘账号配置

**目前实盘只支持东方财富证券账号**，其他券商（华泰、中信、国金等）暂未适配。

在主机 `~/.hotwave/.env` 中配置：

```env
TRADE_MODE=live
LIVE_TRADE_ENABLED=true
STOCK_ACCOUNT_USERNAME=你的东方财富资金账号
STOCK_ACCOUNT_PASSWORD=你的东方财富交易密码
```

也可以用 CLI 写入（推荐，避免手改出错）：

```bash
hotwave set STOCK_ACCOUNT_USERNAME=你的资金账号
hotwave set STOCK_ACCOUNT_PASSWORD=你的交易密码
hotwave set TRADE_MODE=live LIVE_TRADE_ENABLED=true
# 重启运行时后生效
```

说明：

- 账号密码只用于登录东方财富网页交易接口（`https://jywg.18.cn`），仅存本机 `~/.hotwave/.env`（文件权限 `600`），不会上传到任何地方，也不会随 npm 包分发。
- 首次登录需要识别验证码：OCR 由内置的 `ddddocr-node` 提供，随 `hotwave` npm 依赖一起安装；`hotwave start` 启动后会在后台校验一次模型与原生依赖（`hotwave ocr status` 可随时查看，`hotwave ocr selftest` 单独跑识别自检）。登录会话缓存在 `~/.hotwave/sessions/eastmoney_trader.session`（25 分钟有效，过期自动重新登录）。登录成功后每 5 分钟做一次只读资产查询作为会话心跳，连续 3 次失败会清掉本地有效期并重新登录。
- **只查询资金/持仓不需要打开实盘开关**：`GET /api/account/summary?mode=live` 会用同一套账号读取真实资产；`TRADE_MODE` + `LIVE_TRADE_ENABLED` 只决定是否允许下单。
- 未配置账号时，实盘相关接口返回 `未配置交易账户`，模拟盘不受影响。
- 请务必先在模拟盘验证策略；实盘风险自负。

### 6.6 监控与心跳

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
| HEARTBEAT_START / END | 09:00 / 15:20 | 北京时间活跃时段；非 A 股交易日自动跳过 |

### 6.7 IM 渠道与 OCR

渠道变量见 `.env.example`：TELEGRAM_*、FEISHU_*、DINGTALK_*、WECHAT_*，以及 `CHANNELS_ENABLED`、`CHANNELS`。

OCR：已内置 `ddddocr-node`（依赖 `onnxruntime-node` 的预编译二进制，覆盖 Windows / macOS / Linux）；运行 `hotwave ocr status` 查看状态并执行识别自检，`hotwave ocr selftest` 只跑自检。`hotwave ocr install` 仅为兼容旧脚本保留，会执行同样的检查。

## 7. 客户端接入（APP / 桌面端）

> 完整契约见 [docs/client-api.md](docs/client-api.md)；配对与 Tailscale 见 [docs/pairing.md](docs/pairing.md)。手机端源码在 [apps/mobile](https://github.com/corning/hotwave/tree/main/apps/mobile)。

### 7.1 配对协议

```
主机: hotwave pair
  → POST /api/pair/ticket（仅本机）
  → 返回 { url, expiresAt }，二维码内容为 url#t=<ticket>

APP: 扫码 → POST /api/pair/redeem { ticket, deviceName, platform }
  → 返回 { deviceId, deviceSecret }
  → APP 存 Keychain/Keystore（OHOS 无插件时降级本地存储），后续请求带 Authorization: Bearer <deviceSecret>
```

- 票据 2 分钟有效、单次使用、失败 5 次锁定 10 分钟。
- 设备密钥只存 SHA-256 哈希，可在主机 `hotwave devices` 查看。
- 解绑立即失效；旧连接在下一请求被拒。
- 免鉴权仅限“源地址回环 + 无代理转发头 + Host 为本机”的真回环；Tailscale serve 等反代请求必须携带设备密钥或管理员 Token。
- 管理员 Token 首次启动自动生成，统一使用 `HOTWAVE_GW_TOKEN`；`AGENT_RUNTIME_TOKEN` 仅保留为旧部署兼容别名。

### 7.2 客户端接口

客户端只需要把原来的宿主地址换成本机 `http://host:8791`（Tailscale 下为 `https://host.tailnet.ts.net`），并携带设备密钥。

主要接口：

| 能力 | 路径 |
|------|------|
| 健康检查 | GET /api/health |
| 对话 | POST /api/chat/send（SSE，支持 `attachments`：名称 / MIME / base64）、GET /api/chat/history（返回附件元数据）、POST /api/chat/abort |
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
例外：`/api/chat/history` 返回顶层 `messages` + `hasMore`（支持 `date`/`before`/`beforeDate` 分页），`/api/heartbeat-reports/unread` 返回顶层 `unread`，与手机端解析保持一致。

### 7.3 桌面端

桌面端位于 [apps/desktop](apps/desktop)，基于 **Tauri 2 + Vue 3**，界面参考 DeepSeek Harness 桌面端的三栏布局与视觉风格，复用同一套 `/api` 契约，包含对话（SSE，支持按日期查看历史）、行情与分时/日K/周K/月K（A 股交易时段每 2 秒自动刷新自选与所选个股行情）、交易/持仓、简报、监控、日志与设置页面；设置页同样参考 DeepSeek Harness，按分类编辑 `~/.hotwave/.env` 中的全部已登记参数。右侧「帮助中心 → 手机绑定」会在主内容区打开手机绑定页面，提供 APP 下载二维码、Tailscale 安装及配对说明，可直接生成带有效期倒计时的配对二维码，并可解绑已绑定手机。

- Rust 侧负责读取 `~/.hotwave/.env` 中的地址与管理员 Token，并代理全部 HTTP / SSE 请求（Token 不进入 WebView，规避 WebView 的 Origin/CORS 限制）；
- 本机默认直连 `http://127.0.0.1:8791`，远程主机可在设置页填写地址与管理员 Token；
- 详细说明与构建命令见 [apps/desktop/README.md](apps/desktop/README.md)。

## 8. HTTP 与 WebSocket 接口

### 8.1 运行时 HTTP（本机运维）

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /health | 运行时健康检查 |
| GET | /state | 运行状态与心跳信息 |
| POST | /chat/send | 对话 SSE（本机调试） |
| POST | /chat/abort | 中断当前对话 |
| GET/POST | /monitor/status、/monitor/subscribe 等 | 监控 |

### 8.2 WebSocket /ws

同一端口 `8791`，路径 `/ws`；没有第二个网关端口。

握手：

```
Server                                Client
  │◀──── WebSocket 连接 ────────────────│
  ├─ event: connect.challenge ─────────▶│ nonce
  │◀──── req: connect ──────────────────┤ { token: deviceSecret | adminToken, nonce }
  ├─ 无设备/无 Token 时拒绝             │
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

默认 29 个。DSH 简单宿主工具插件可追加（默认 `dsh_` 前缀），用 `hotwave plugin install <包名|本地目录>` 安装（写入 `~/.hotwave/plugins`，npm 源默认 `https://registry.npmmirror.com`，可用 `HOTWAVE_NPM_REGISTRY` 覆盖）：

```bash
hotwave plugin list                  # 列出插件与兼容性检查结果
hotwave plugin install <pkg|./dir>   # 安装并启用（重启运行时生效）
hotwave plugin enable|disable <pkg>  # 启用 / 禁用
hotwave plugin info <pkg>            # 查看入口与兼容性提示
hotwave plugin uninstall <pkg>       # 卸载
```

仅支持“简单宿主工具插件”：包入口导出 Cordis 插件（`apply` 或服务类），只依赖 `tools` / `systemPrompt` 等服务，通过 `tools.register` 注册工具、通过 `systemPrompt.section` 注入提示词片段。**不支持** DSH Bundle 的 `dsh.bundle.patch` / `cordis.patch.yml` 应用、DSH 客户端 UI 插件，以及 `session` / `agent` / `llm` / `fs` / `shell` / `web` 等完整服务；`DSH_PLUGINS` 环境变量仍可作为临时清单（优先于 `~/.hotwave/config/dsh-plugins.json`）。

**行情（9）**：finance_kline、finance_pankou_data、finance_index_data、finance_f10_data、finance_10jqka_hot、finance_eastmoney_hot、market_anomaly、market_big_order、market_analysis。

**交易（10）**：trader_login、trader_mode、trader_balance、trader_position、trader_entrust、trader_deal、trader_buy、trader_sell、trader_cancel、trader_stock_info。

**文件/命令（6）**：read、write、edit、exec、list、grep。

**记忆（3）**：memory_search、memory_get、memory_save（读取系统提示中注入的 MEMORY.md 索引，可检索/写入）。

**OCR（1）**：ocr_captcha。

文件工具限制在工作区内；`exec` 不是操作系统级沙箱。

## 10. 交易与风控

| 模式 | 条件 | 行为 |
|------|------|------|
| paper | 默认 | 内存撮合，T+1，不下真实委托 |
| live | TRADE_MODE=live 且 LIVE_TRADE_ENABLED=true | 东方财富网页交易接口 |
| dry-run | TRADE_DRY_RUN=true | 写类工具只预演 |

风控闸（TradeRouter）：

- 交易日 + 北京时间 09:25-11:30 / 13:00-15:00（节假日按内嵌日历跳过）
- 单笔金额上限、单票仓位上限
- 实盘：ST/退市、涨跌停、必须限价、每日次数（DB 持久化）、可用持仓
- **0 元成交护栏**：行情不可用时直接拒单，不会以零成本建仓
- 写操作（buy/sell/cancel/liquidate）在 `TradeRouter` 内串行，HTTP/WS/工具三条入口不再并发
- 实盘下单捕获委托号落 pending，60 秒后台对账回写 filled/cancelled/rejected；超时先查当日委托，2 分钟内重复同参下单会被拦截

交易记录、执行日志、心跳简报均写本地 SQLite；模拟盘重启时从 `trades` 表重放持仓与现金。

## 11. 监控、心跳与通知

- 监控引擎随网关启动，5 秒轮询，涨跌幅/放量/涨跌停告警，60 秒同标的冷却，告警落 `monitor_alerts`。
- 心跳默认 10 分钟一次，仅 A 股交易日北京时间活跃时段运行；盘中注入 `STRATEGY.md`，结果推 IM 并写 `heartbeat_reports`。
- **未配置 `STRATEGY.md` 时，心跳提示词明确禁止自动下单，只做行情分析。**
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

桌面端（可选）单独构建，需要 Node.js ≥ 22、Rust ≥ 1.77，macOS 需 Xcode Command Line Tools：

```bash
cd apps/desktop
npm install
npm run tauri dev      # 启动桌面端（需先启动主机运行时）
npm run tauri build    # 构建 .app / .dmg，产物在 src-tauri/target/release/bundle/
```


```bash
pnpm install
pnpm build            # tsc
pnpm dev              # tsx 跑源码
pnpm lint             # ESLint（src/test/scripts）
pnpm test:unit        # Node test：鉴权/压缩/模拟盘/日历/Agent Loop
pnpm test:offline     # 离线集成自测（不依赖任何外部服务）
```

`test:offline` 覆盖：

- SQLite 建库与表结构（无 users 等多用户表）
- 交易/日志/简报/告警/自选 CRUD
- 内置行情 provider（mock 上游：quote/kline 解析）
- 行情不可用时的 0 元成交护栏
- 单手机配对约束、票据过期、解绑重配
- 客户端 API：health、配对鉴权、交易、自选、历史
- 数据库 VACUUM INTO 备份

新增单测（`test/`）覆盖：

- 鉴权矩阵（直连/反代头/外网 Host/设备密钥/管理员 Token/Origin）
- 上下文压缩（LLM 摘要、降级、toolResult 边界）
- 模拟盘负数/0/非整手/限价越界与 0 元护栏
- 聊天 user+assistant 同一 runId 落库、分页
- 北京时间/交易日历/节假日
- Agent Loop 工具调用与 abort
- 环境变量解析/启动校验（非法值 fail fast、provider/model 必填）

## 14. 排障

| 现象 | 原因 | 处理 |
|------|------|------|
| 端口被占用 | 已有实例或其它程序 | `lsof -nP -iTCP:8791`；停旧实例或 `--take-over` |
| 手机扫码后连不上 | Tailscale 未连通 / PUBLIC_URL 错 | 手机先连 tailnet；确认 `tailscale serve` 与 `HOTWAVE_PUBLIC_URL` |
| 扫码提示已配对 | 单手机约束 | 主机执行 `hotwave unpair` 后重新 `hotwave pair` |
| 行情工具报数据获取失败 | 上游网络受限 | 检查主机能否访问 `qt.gtimg.cn` / `push2.eastmoney.com` |
| 监控 lastSource=tencent | provider 取数失败，已回落 | 属正常兜底；持续出现再查网络 |
| 心跳无简报 | 非交易日/非活跃时段 / 上游失败 / 模型无输出 | `GET /state` 看 heartbeat 字段与日志；非交易日属正常跳过 |
| 远程 401 | Tailscale 反代或 Token 不匹配 | 携带设备密钥；或设置/读取 `HOTWAVE_GW_TOKEN`；确认没有把反代请求误当本机 |
| WebSocket 连不上 | 未配对且未配置 Token | 首次启动会自动生成 `HOTWAVE_GW_TOKEN`，可从 `~/.hotwave/.env` 读取 |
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
- 手机必须扫码配对；设备密钥优先存 Keychain/Keystore，主机只存 SHA-256 哈希。
- 默认模拟盘；实盘需 `TRADE_MODE=live` 与 `LIVE_TRADE_ENABLED=true`。
- 默认只监听回环，且只对“真回环”免鉴权；Tailscale serve 反代请求仍要求设备密钥/Token。管理员 Token 首次启动自动生成。
- 写操作不再有人工审批：量化交易时间敏感，风险通过交易模式、风控参数与启动前知悉来管理。
- `~/.hotwave` 含账户与交易数据（`.env`/数据库 600，目录 700）；不要把 `.env`、数据库、工作区提交到 Git。
- 模型可能判断错误，行情也可能异常；任何自动交易都建议先模拟盘验证。
- 本项目仅用于技术分享与学习研究，作者未取得证券投资咨询业务资格，不提供证券投资顾问或证券投资咨询服务。
- 不推荐具体股票，不提供收费投顾、代客理财或收益承诺；模型输出、行情数据与交易功能均不构成投资建议。

## 16. 联系作者

遇到部署、行情数据、交易风控或桌面/手机端问题，欢迎加微信交流：

<p align="center">
  <img src="docs/assets/author-wechat.jpg" width="320">
</p>


> 也可以直接在 <a href="https://github.com/corning/hotwave/issues">GitHub Issues</a> 提交问题；
> 涉及实盘账户、API Key 等信息请勿在公开 Issue 中贴出。

## 17. License

本仓库采用**分组件授权**：

| 部分 | 许可证 |
|------|--------|
| 核心运行时（仓库根目录、npm 包 `hotwave`） | **MIT**，详见 [LICENSE](LICENSE) |
| [apps/mobile](https://github.com/corning/hotwave/tree/main/apps/mobile) | **Business Source License 1.1**（源码可见，非 OSI 开源），详见 [apps/mobile/LICENSE](https://github.com/corning/hotwave/blob/main/apps/mobile/LICENSE) |
| [apps/desktop](https://github.com/corning/hotwave/tree/main/apps/desktop) | **Business Source License 1.1**（源码可见，非 OSI 开源），详见 [apps/desktop/LICENSE](https://github.com/corning/hotwave/blob/main/apps/desktop/LICENSE) |
| `apps/mobile/packages/flutter_kline` | Apache-2.0（第三方，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)） |

> 仓库根目录的 [NOTICE](NOTICE) 汇总了分组件授权与版权信息。

客户端采用 **Business Source License 1.1**：源码公开可读，个人非商业用途（自建实例、修改自用）免费；**生产性/商业用途需获得书面商业授权**（付费服务、商业产品集成、企业内部商业运营均包含在内）。

BSL 参数：

| 参数 | 值 |
|------|----|
| Licensor | Corning |
| Licensed Work | HotWave Desktop Client 0.2.9 / HotWave Mobile Client 1.0.2（首发 2026-12-09） |
| Additional Use Grant | 个人非商业使用，含自建实例与为个人使用而修改 |
| Change Date | 2030-12-09 |
| Change License | MIT License |

> 注意：BSL 属于 **source-available**（源码可见），**不是 OSI 认可的开源许可证**。Change Date 到期后，相应版本自动转为 MIT。

Copyright (c) 2026 Corning
