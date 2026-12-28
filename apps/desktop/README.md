# HotWave Desktop（桌面端）

面向 A 股的个人金融 AI Agent 桌面客户端，界面参考 **DeepSeek Harness 桌面端**（中性灰底、发丝边框、三栏布局、克制的蓝色强调），技术栈为 **Tauri 2 + Vue 3 + TypeScript**。

桌面端不重复实现业务逻辑：它通过 Rust 侧代理连接本机 HotWave 运行时（默认 `http://127.0.0.1:8791`），复用运行时已有的 `/api/*` 客户端契约（见 [docs/client-api.md](../../docs/client-api.md)）。

## 界面预览

![对话（浅色）](docs/screenshot-chat-light.png)

![对话（深色）](docs/screenshot-chat-dark.png)

![交易](docs/screenshot-portfolio.png)

> 截图由浏览器预览模式连接真实 HotWave 运行时生成。

## 功能

| 页面 | 能力 |
|---|---|
| 对话 | SSE 流式对话，推理过程折叠、工具调用状态、历史消息分页、停止生成；按日期查看当天历史对话；支持上传/粘贴/拖拽图片与 PDF、Word、txt 等文件，历史消息展示图片缩略图与文件卡片 |
| 行情 | 自选股行情（批量报价，A 股交易时段每 2 秒自动刷新）、按名称/代码精确与模糊搜索、自选、个股详情与分时/日K/周K/月K 图表；打开页面默认选中第一只自选 |
| 交易 | 模拟盘 / 实盘账户切换，总资产 / 可用资金 / 持仓市值，持仓与成交记录 |
| 简报 | 按北京时间自然日查看心跳 / 告警 / 定时任务简报，全部已读 |
| 监控 | 监控标的增删、实时告警 SSE 推送、今日告警统计 |
| 日志 | 交易 / 风控 / 系统执行日志，按模式筛选与分页 |
| 设置 | 参考 DeepSeek Harness 的分类设置：运行时地址 / Token、运行时安装状态与版本更新、OCR（内置 ddddocr-node）状态与检测按钮、外观，以及按 8 个分组编辑 `~/.hotwave/.env` 全部已登记参数（模型 / 运行时 / Agent / 交易与风控 / 监控 / 心跳 / IM 渠道 / DSH 插件） |
| 运行概览 / 帮助中心 | 右侧面板：运行时状态、模拟账户、盘中监控与帮助中心；点击「手机绑定」在主内容区打开手机绑定页面（与对话/行情等页面同级切换），包含 APP 下载链接与二维码、Tailscale 安装及配对说明、生成配对二维码（展示有效期倒计时）以及解绑已绑定手机 |

侧边栏支持收起，`⌘N` / `Ctrl+N` 新建对话（聚焦输入框），`⌘B` / `Ctrl+B` 收起侧边栏；`#market`、`#portfolio` 等 hash 可直接定位页面。

## 安装时的 HotWave 运行时检查

桌面端只是客户端，业务逻辑在核心运行时 `hotwave` 中。为了避免用户装完桌面端后无法使用，安装/首次启动时会检查本机是否已安装运行时：

- **检测依据**：`hotwave` 命令（PATH / npm 全局目录）、`~/.hotwave` 数据目录、或运行时已在线，任一成立即视为已安装；同时检测 npm 与 Node.js 版本。
- **版本比较**：运行 `hotwave --version` 与 `npm view hotwave version --registry=https://registry.npmmirror.com` 比较已安装版本和 npm 最新版本；不是最新版时标记为可更新。
- **Windows（NSIS 安装器）**：`src-tauri/nsis/hooks.nsh` 的 `NSIS_HOOK_POSTINSTALL` 在安装阶段直接执行 `npm install -g hotwave@latest --registry=https://registry.npmmirror.com`（未安装则安装、已安装但不是最新则更新）；没有 npm 时弹窗提示先安装 Node.js 22.12+。
- **macOS（DMG）**：DMG 拖拽安装无法执行脚本，桌面端每个版本首次启动时都会检查一次（即使运行时在线）：未安装则自动安装，已安装但不是最新版则自动执行 `npm install -g hotwave@latest --registry=https://registry.npmmirror.com` 更新；之后运行时不可用时也会检查。状态与「更新 HotWave」按钮显示在离线横幅与「设置 → HotWave 运行时」中，可手动重试。
- 自动安装/更新统一附加 `--registry=https://registry.npmmirror.com`（国内 npm 镜像），需要本机已有 Node.js 22.12+ 与 npm 以及网络。
- **实盘 OCR（ddddocr-node）**：OCR 已随 `hotwave` npm 依赖内置，运行时启动后在后台做一次模型与原生依赖自检。设置页「HotWave 运行时」卡片显示 OCR 状态（ddddocr-node 版本、Node 版本）并提供「检测 OCR」按钮；`hotwave ocr status` / `hotwave ocr selftest` 也可手动查看与检测。
- **Windows 静默运行**：桌面端调用 `hotwave` / `npm` / `node` / `tasklist` / `taskkill` 等控制台程序时统一使用 `CREATE_NO_WINDOW`，点击设置、检测运行时、重启运行时或启动本地运行时都不会弹出控制台窗口。
- **升级后自动重启本地运行时**：桌面端启动、CLI 安装/更新完成或点击「检测」时会比较正在运行的本地运行时版本（`/api/health`）与已安装 CLI 版本；不一致时自动重启运行时，避免旧进程继续引用升级前已删除的代码或文件。设置页显示「当前版本」与「运行中版本」，不一致时给出提示。
- **本地运行时自动启动**：桌面端启动时会先做健康检查；如果未在设置页配置远程服务器地址（运行时地址解析为 `127.0.0.1` / `localhost` / `::1` 等回环地址）且本地运行时未启动，会自动执行 `hotwave start` 并等待健康检查通过后连接；CLI 未安装或不是最新时会先安装/更新。如果配置了远程地址（例如 Tailscale 域名或其它主机 IP），不会自动启动本地运行时，仅连接远程主机。

## 设置页：分类编辑 `.env`

设置页采用 DeepSeek Harness 式的「左侧分类 + 右侧行式设置项」布局：

- 分组来自核心 `src/common/config-registry.ts` 的 `CONFIG_SPECS`（构建时复用同一份清单，与 `hotwave config/set/unset` 保持一致）；`IM 渠道` 下再按通用 / Telegram / 飞书 / 钉钉 / 微信分小节。
- 每项按类型渲染控件：布尔开关、枚举下拉、数字输入、文本 / 列表 / `HH:MM` 输入；敏感项（API Key、账号密码、Token 等）不回显，只显示「已设置」，留空表示保持不变。
- 修改经 Rust 写入 `~/.hotwave/.env`（与核心 `env-file.ts` 语义一致：优先原位改写、注释模板行直接启用、保留注释、文件权限 0600）；保存前用核心的 `validateConfigValue` 校验范围 / 枚举 / 必填。
- 「取消设置」会把对应行注释掉（可再次设置恢复）。
- **自动生效**：保存 `.env` 参数后约 1.2 秒内没有新的修改且运行时在线时，桌面端会自动重启本机 HotWave 运行时（停止旧实例 → 用最新 `.env` 执行 `hotwave start` → 等待健康检查）；设置页也提供「重启运行时」按钮，可手动触发。若实例由 launchd 托管，macOS 上通过 `launchctl kickstart -k` 重启以保持常驻。
- 运行时正在运行且桌面端找不到 `hotwave` 命令时无法启动新实例，会提示先在终端安装/执行 `hotwave restart`。重启逻辑使用 CLI 的 `start` 命令，因此兼容尚未包含 `restart` 命令的旧版 CLI。
- CLI 提供 `hotwave stop` 与 `hotwave restart`（`hotwave restart` 在非 launchd 场景下等价于停止旧实例并用当前进程加载最新 `.env` 启动，在 launchd 场景下通过 `kickstart -k` 重启）；监听地址 / 端口 / Token 变更后桌面端自身的连接配置也需重启或重新保存。
- 桌面端连接地址与管理员 Token 属于客户端覆盖配置（保存在 `~/.hotwave/desktop.json`），与 `.env` 参数分开。

## 为什么需要 Rust 代理

HotWave 运行时对非 GET 请求校验 `Origin`/`Sec-Fetch-Site`，且不返回 CORS 头；Tauri WebView 的请求会携带 `tauri://localhost` 之类的 Origin，会被运行时拒绝。桌面端因此让 **Rust 侧承担全部 HTTP / SSE 传输**：

- 读取 `~/.hotwave/.env` 中的 `HOTWAVE_GW_TOKEN`（或 `AGENT_RUNTIME_TOKEN`）与监听地址，**Token 不下发给 WebView**；
- `api_request`：通用 HTTP 代理，自动注入 `Authorization`；
- `start_sse` / `stop_sse`：读取上游字节流并按 SSE 帧经 Tauri Channel 推给前端，支持随时中断；
- 设置页保存的覆盖配置写入 `~/.hotwave/desktop.json`（权限 0600）。

核心运行时无需任何改动。本机回环访问默认免 Token；远程主机（Tailscale）在设置页填写地址与管理员 Token 即可。

## 开发与构建

要求：Node.js ≥ 22、Rust ≥ 1.77、macOS 需要 Xcode Command Line Tools。

```bash
cd apps/desktop
npm install
npm run dev            # 仅前端（Vite，:1420，/api 代理到本机运行时）便于调试界面
npm run tauri dev      # 启动桌面应用（Rust + WebView）
npm run tauri build    # 构建 .app / .dmg（产物在 src-tauri/target/release/bundle/）
```

> **注意 production 构建**：前端资源内嵌依赖 `tauri/custom-protocol` feature，`npx tauri build` 会自动启用。不要直接执行不带该 feature 的 `cargo build --release`，否则二进制仍指向开发地址 `http://127.0.0.1:1420`，安装后启动会白屏；手动构建请使用 `cargo build --release --features tauri/custom-protocol`（Windows 交叉编译同理）。

首次需要启动主机运行时：

```bash
cd ../.. && pnpm start
```

浏览器预览模式（`npm run dev`）不支持修改运行时地址 / Token，仅用于界面开发与截图。

## 目录

```
apps/desktop/
├── src/                     Vue 3 前端
│   ├── App.vue              外壳：侧边栏、顶栏、运行概览右栏
│   ├── style.css            设计令牌与全局样式（--bg/--surface/--accent…）
│   ├── components/          AppIcon 等基础组件
│   ├── views/               Chat / Market / Portfolio / Reports / Monitor / Logs / Settings
│   └── lib/                 api（Tauri invoke + 浏览器预览回退）、store、markdown、format
├── src-tauri/               Rust 后端
│   ├── src/main.rs          配置读取、HTTP 代理、SSE 转发
│   ├── tauri.conf.json      窗口与打包配置
│   └── capabilities/        Tauri 权限
├── index.html
└── vite.config.ts
```

### 已生成的安装包

不通过应用商店分发，安装包由 [GitHub Releases](https://github.com/corning/hotwave/releases/tag/v0.2.11) 托管（本地构建产物放在 `release/` 目录）：

| 平台 | 文件 | 构建方式 |
|---|---|---|
| macOS (x64) | [HotWave-0.2.9-macos-x64.dmg](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-0.2.9-macos-x64.dmg) | `npx tauri build --bundles dmg`（未签名 / 未公证） |
| Windows (x64) | [HotWave-0.2.9-windows-x64-setup.exe](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-0.2.9-windows-x64-setup.exe) | `npx tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`（交叉编译，未签名） |

校验文件：[SHA256SUMS-desktop.txt](https://github.com/corning/hotwave/releases/download/v0.2.11/SHA256SUMS-desktop.txt)。

- macOS：未签名 / 未公证，浏览器下载后首次打开会提示「无法验证开发者」；macOS 15+ 上右键 →「打开」可能无法绕过。先安装到「应用程序」，再执行：

  ```bash
  xattr -dr com.apple.quarantine /Applications/HotWave.app
  open /Applications/HotWave.app
  ```

  或打开「系统设置 → 隐私与安全性 → 安全性」，找到 HotWave 的拦截记录点击「仍要打开」并确认。命令只移除本次下载的隔离属性，不关闭其他应用的 Gatekeeper；请确认安装包来自本仓库 Release。
- Windows：未签名，浏览器下载后可能触发 Microsoft Defender SmartScreen「Windows 已保护你的电脑」提示。请先确认安装包来自本仓库 Release 并核对 `SHA256SUMS-desktop.txt`，然后在弹窗中点击「更多信息 → 仍要运行」；也可以先右键安装包 → 属性 → 勾选「解除锁定」，或执行 `Unblock-File .\HotWave-0.2.9-windows-x64-setup.exe` 后再运行。若仍提示，继续使用「更多信息 → 仍要运行」放行。上述操作不会关闭系统 SmartScreen，重新下载新版本后可能需要再次放行；NSIS 安装包需要 WebView2 运行时（Windows 11 与新版 Windows 10 通常已自带）。
- Node.js：需要 Node.js 22.12 或更高版本（推荐 Node.js 22 LTS 最新版）；若运行时启动报 `ERR_REQUIRE_ESM` 或日志出现 `Node.js v20.x`，请升级 Node.js 22 LTS（或 `nvm use 22`）后重新打开桌面端。桌面端会在启动/重启本地运行时前检查 Node 版本并给出明确提示。
- Windows 包从 macOS 交叉编译：需要 `cargo-xwin`、`rustup target add x86_64-pc-windows-msvc`、`llvm-rc`（可设 `RC=...`）和 `makensis`，然后执行 `npx tauri build --runner cargo-xwin --target x86_64-pc-windows-msvc --bundles nsis`。

## 许可

与手机端一致：**Business Source License 1.1**（源码可见，非 OSI 开源许可），详见同目录 [LICENSE](LICENSE) 与根仓库 [README](../../README.md#17-license)。
