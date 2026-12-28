# Changelog

## 0.2.11（核心 0.2.11 / 桌面端 0.2.9 / 手机端 1.0.2）

### 核心 / CLI

- 修复东财 push2 被限流/封禁时全市场股票列表无法刷新：新增 IPv4 / IPv6 按请求自动回退，并在东财不可用时回退新浪财经全市场列表（A 股 + ETF）。
- 股票列表刷新失败改为指数退避（5 / 10 / 20 / 40 / 60 分钟）；移除每分钟轮询定时器，改为 08:30 后首次访问时按需刷新，并增加并发刷新去重；读取本地缓存按文件 mtime 判断日期，部分分组失败不再覆盖为残缺列表。
- 东财会话心跳间隔由 60 秒调整为 300 秒（5 分钟）。
- 东财验证码识别：ddddocr 默认字符集会偶发把数字认成 o/i/z/g 等形状相近的字母；改为在 logits 上只保留数字 + blank 候选重新解码，并强制校验 4 位纯数字。非法结果不再提交登录，而是由外层重新下载验证码（同一张图不重复 OCR）。
- 东财登录模块：新增会话心跳（每 60 秒做一次只读资产查询确认登录态，连续 3 次失败自动重新登录）；增加内存会话缓存与并发登录去重，验证码登录改为最多 3 次有界重试；恢复本地 session 前先用心跳确认；`_getValidKey` 解析失败会明确抛错。
- 清理历史 Python 相关注释与文档表述；桌面端设置页及若干源码文件统一格式化。
- 对话新增附件：图片（png/jpg/webp/gif）在模型支持视觉时作为多模态图片块发送；PDF、Word（doc/docx）、txt/md/csv/json 等在本地抽取文字后拼入模型上下文（单文档 3 万字、合计 6 万字截断）。
- `/api/chat/send` 新增 `attachments` 字段（名称、MIME、base64 或 data URL）；单次最多 5 个附件，图片单张 5 MB、文档单个 15 MB、合计 20 MB。历史接口返回附件元数据与图片预览，重启后文档抽取文本和图片上下文可回放。
- 新增 `HOTWAVE_MODEL_VISION=auto|on|off`：控制模型图片输入能力；自定义视觉模型可设为 `on`，文本模型发送图片会得到明确提示。
- 新增 `hotwave chat` 命令：支持终端流式对话、标准输入与 `--file` / `--image` 附加文件。

### 桌面端

- 修复交易页实盘持仓「浮动盈亏」始终显示 0：改用东财持仓接口的 `Ljyk`（券商按含费用持仓成本计算的盈亏），字段缺失时才回退为（现价 − 成本价）× 数量；持仓市值优先使用接口返回的 `Zxsz`。
- 修复行情页自选股分时图横轴：固定展示 09:30–11:30 / 13:00–15:00 / 15:00–15:30 的完整交易时段，按真实时间落位（午休压缩），盘中不再把已有分时数据拉满全天；新增时间刻度线与 09:30、10:30、11:30/13:00、14:00、15:00、15:30 标签。
- 对话输入框新增附件按钮、粘贴图片、拖拽文件、图片压缩预览与发送；历史消息展示图片缩略图与文件卡片。

### 手机端

- 对话支持从相册选择图片（压缩到 1600px）、选择 PDF / Word / 文本文件、粘贴剪贴板文本；消息气泡展示图片缩略图与文件卡片。鸿蒙端通过系统 DocumentViewPicker 原生桥选择文档（file_picker 无 OHOS 实现）。

### 客户端安装包

- 桌面端 0.2.9（macOS x64 DMG / Windows x64 NSIS）、手机端 1.0.2（Android APK / HarmonyOS HAP）随 GitHub Release v0.2.11 发布；核心 npm 包 `hotwave@0.2.11` 同步发布。

## 0.2.9（核心 0.2.7）

### 核心 / CLI

- 版权署名统一为 Corning，移除历史署名；根目录新增 `NOTICE`，明确“核心 MIT 开源 + 客户端源码可见（BSL）”。
- 系统提示词的角色定位调整为“研究分析助手”；README 补充仅用于技术分享与学习研究、不提供证券投资顾问服务、不推荐具体股票的声明。
- 桌面端与手机端 BSL 的 Licensed Work 版本号分别修正为 0.2.7 与 1.0.1。

### 客户端安装包

- 桌面端 0.2.7、手机端 1.0.1 无改动，安装包继续由 GitHub Release v0.2.8 托管。

## 0.2.8（核心 0.2.6 / 桌面端 0.2.7）

### 核心 / CLI

- 修复全市场股票列表分页：东财 clist 接口实际单页上限为 100（即使传 `pz=200`），旧代码按 200 判断结束导致只缓存第一页、股票搜索几乎为空；现在按接口返回的 `total` 翻页，并丢弃残缺旧缓存。
- 股票搜索新增东财搜索建议接口作为首选（按代码/名称/拼音精确与模糊匹配，不再依赖全市场列表是否已缓存），接口异常时回退到本地全市场列表；过滤港股/美股/场外基金/指数，精确匹配优先。
- `/api/stock/kline` 正确透传 `period`（日/周/月/季/年等）；交易时段 K 线缓存缩短到 2 秒。

### 桌面端

- 行情页在 A 股交易时段（北京时间 09:30-11:30、13:00-15:00）每 2 秒自动刷新自选股批量行情、所选个股行情与日 K；打开页面默认选中第一只自选，K 线图无需手动点选即可展示。
- 行情页新增「分时 / 日K / 周K / 月K」切换；分时使用分时接口绘制价格线与均价线，K 线周期按所选周期请求，交易时段同样每 2 秒刷新。
- 修复行情页周期切换按钮与图例在窄窗口下换行的问题（按钮/图例不换行，保持单行）。
- 移除 K 线周期切换左侧重复的当前周期标题，分时/日K/周K/月K 标签整体靠左。
- 行情页搜索结果超过 5 条时在列表内滚动，列表右上角增加关闭 X；搜索框增加清除 X，可同时清空搜索文字和结果（并忽略仍在途的旧搜索响应）。
- 交易页切换模拟盘/实盘时先清空上一模式的账户、持仓与成交记录，避免接口较慢时继续展示旧数据；进入交易页默认选中运行时当前交易模式（`TRADE_MODE`）。
- 右侧运行概览按当前交易模式展示「实盘账户 / 模拟账户」，不再固定显示模拟账户；账户获取失败时显示错误信息并清除旧数据。
- 「直接添加」只接受 6 位代码或带市场前缀的代码；输入中文名称时先搜索，唯一匹配自动添加，多条时展示搜索结果。旧的错误自选（例如把中文名称当代码）在唯一匹配时自动修正，否则显示无效代码提示并允许移除。
- 更新判断改为按版本号比较：只有 npm 最新版高于当前 CLI 版本时才提示更新，避免本地构建或预发布版本被降级。
- 对话页新增日期筛选：按北京时间自然日查看当天历史（支持「查看最近」清除筛选），上滑分页仍限定在所选日期内；无记录时显示空状态。
- 修复用户消息气泡在短文本下被压成两行的问题（消息容器改为占满宽度、右对齐气泡）；输入框自动增高增加 2px 余量，避免单行文字被误判为两行。

### 客户端安装包

- 桌面端 0.2.7（macOS x64 DMG / Windows x64 NSIS）随 GitHub Release v0.2.8 发布；手机端 1.0.1（Android APK / HarmonyOS HAP，无改动）与核心 npm 包 `hotwave@0.2.6` 同步发布。

## 0.2.7（核心 0.2.5 / 桌面端 0.2.6）

### 核心 / CLI

- Node.js 最低版本明确为 **22.12**（`require(ESM)` 默认可用）；`hotwave` 在加载运行时前检查版本，低于 22.12 时输出明确的升级提示，而不是依赖导入阶段抛出 `ERR_REQUIRE_ESM`。
- 开发启动器 `scripts/dev.mjs` 同样选择 Node.js >= 22.12。

### 桌面端

- 安装/更新 CLI、启动或重启本地运行时前检查 Node.js 版本；低于 22.12 时直接给出可操作的错误提示，不再启动失败后只显示日志里的 `ERR_REQUIRE_ESM`。
- 设置页 Node.js 版本不满足要求时显示「需要 Node.js 22.12+」提示。
- README 增加 Windows 安装后遇到 `ERR_REQUIRE_ESM` / `Node.js v20.x` 的排障说明。

### 客户端安装包

- 桌面端 0.2.6（macOS x64 DMG / Windows x64 NSIS）与手机端 1.0.1（Android APK / HarmonyOS HAP）随 GitHub Release v0.2.7 发布；核心 npm 包 `hotwave@0.2.5` 同步发布。

## 0.2.6（桌面端 0.2.5）

- **升级后自动重启本地运行时**：桌面端启动、CLI 安装/更新完成、设置页点击「检测」时，会对比运行中运行时版本与已安装 CLI 版本；不一致时自动重启本地运行时。修复升级 `hotwave` 后旧的运行时进程继续引用已删除文件（例如 `worker.py` 缺失）的问题。
- 设置页新增「运行中版本」显示，与 CLI 版本不一致时给出提示。
- 核心 npm 包无改动（保持 `hotwave@0.2.4`），手机端保持 1.0.1。

## 0.2.5（核心 0.2.4 / 桌面端 0.2.4）

### 核心 / CLI

- **OCR 改用内置 `ddddocr-node`**：移除 Python、venv、pip 和 `requirements.txt` 依赖，实测识别结果与原 ddddocr 一致（内置样本 3982）；`onnxruntime-node` 提供 Windows / macOS / Linux 预编译二进制，`ddddocr-node` 固定 2.3.0。
- 运行时启动后后台执行一次 OCR 自检；新增 `hotwave ocr selftest`，`hotwave ocr status` 展示 Node 后端、ddddocr-node 版本与检查结果；`hotwave ocr install` 保留为兼容检查命令。
- 移除 `HOTWAVE_PYTHON` / `HOTWAVE_PIP_INDEX` 配置项与设置页 OCR 分组。

### 桌面端

- **Windows 控制台静默**：桌面端所有 `cmd` / `node` / `npm` / `hotwave` / `tasklist` / `taskkill` 子进程统一使用 `CREATE_NO_WINDOW`；`hotwave start` 运行时不再使用会产生新控制台的 `DETACHED_PROCESS`。
- 设置页 OCR 状态改为展示内置 ddddocr-node 版本与 Node 版本，移除「安装 OCR 依赖」按钮，改为「检测 OCR」重新执行自检。

### 客户端安装包

- 桌面端 0.2.4（macOS x64 DMG / Windows x64 NSIS）与手机端 1.0.1（Android APK / HarmonyOS HAP）随 GitHub Release v0.2.5 发布；核心 npm 包 `hotwave@0.2.4` 同步发布。

## 0.2.4（客户端更新，桌面端 0.2.3）

- 桌面端 0.2.3：修复 Windows 下通过 `cmd.exe` 调用 `hotwave.cmd` / `npm.cmd` 时引号被错误转义（`\"`）导致本地运行时无法自动启动的问题；改用 `cmd /D /S /C` + `raw_arg` 构造命令行，`.exe` 工具直接启动。
- 桌面端「帮助中心 → 手机绑定」的安装包下载链接更新到最新 Release（v0.2.4）。
- 核心 npm 包无改动（保持 `hotwave@0.2.3`），手机端保持 1.0.1。

## 0.2.3

### 核心与 CLI

- 新增 `hotwave plugin`：管理 DSH 简单宿主工具插件（list / install / uninstall / enable / disable / info / registry），安装到 `~/.hotwave/plugins`，默认使用国内 npm 镜像；仅支持导出包入口、依赖 tools/systemPrompt 的简单宿主工具插件。
- 插件 `systemPrompt.section()` 注册的提示词片段会注入 HotWave 系统提示；插件工具统一加 `dsh_` 前缀；自动检测 Bundle（`dsh.bundle.patch`）与 peerDependencies 版本兼容性并给出告警。
- 新增 `hotwave ocr status` / `hotwave ocr install`；`hotwave start` 后自动检测并后台安装 OCR 依赖，首次实盘查询缺少 ddddocr 时自动安装并重试一次。
- OCR 支持 Windows Python（python / python3 / py -3）与 Python 3.10-3.13 检测；自动安装并发去重，状态可通过 `/api/ocr/status` 查看。
- `requirements.txt` 锁定版本：`ddddocr==1.6.1`、`numpy==2.2.3`、`onnxruntime==1.21.0`、`opencv-python(-headless)==4.11.0.86`、`pillow==10.4.0`（opencv 按平台选择）。

### 桌面端（0.2.2）

- 右侧「快捷入口」改为「帮助中心 → 手机绑定」：在主内容区展示 APP 下载二维码、Tailscale 安装与配对说明，支持生成带有效期倒计时的配对二维码与解绑手机。
- 设置页显示 OCR（ddddocr）依赖状态与安装按钮；运行时自动安装/修复 OCR 依赖。
- 保留国内 npm 镜像安装/更新 CLI、本地运行时自动启动与异常提示。

### 客户端安装包

- 桌面端 0.2.2（macOS x64 DMG / Windows x64 NSIS）与手机端 1.0.1（Android APK / HarmonyOS HAP）随 GitHub Release 发布。

## 0.2.2

### 核心与 CLI

- 新增 `hotwave stop` / `hotwave restart`：停止当前运行时，或用最新 `.env` 重启（launchd 托管实例使用 `launchctl kickstart -k` 保持常驻）。
- 运行时实例识别兼容 CLI 启动方式与 Windows（PowerShell 查询进程命令行），修复 `hotwave start` 被误判为未运行的问题。
- `hotwave set` 的重启提示改为推荐 `hotwave restart`。

### 桌面端

- 新增 Tauri 2 + Vue 3 桌面端（参考 DeepSeek Harness 桌面端界面）：对话、行情、交易、简报、监控、日志、分类设置与运行概览。
- 设置页按分类编辑 `~/.hotwave/.env` 全部已登记参数，保存后自动重启本机运行时使配置生效；修复表格/配置相关界面与运行时重启流程。
- 安装/首次启动时检查并安装或更新 HotWave CLI 到最新版；Windows 安装器安装阶段直接执行 `npm install -g hotwave@latest`。
- 修复生产构建未启用 `custom-protocol` 导致白屏的问题（安装包改为内嵌前端资源）。

### 手机端（1.0.1）

- 聊天页与定时简报页的 Markdown 表格支持横向滚动；表格外层容器固定绘制边框，内层表格仅绘制内部网格线，修复左右滚动时最左/最右边框被裁剪的问题。
- 版本号升级至 1.0.1（Android versionCode 2 / HarmonyOS versionCode 1000001）。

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
