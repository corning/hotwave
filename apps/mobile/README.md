# HotWave Mobile — 手机端（Flutter）

> 本目录是 [HotWave 主仓](../../README.md) 的可选客户端。核心运行时在仓库根目录，可独立运行。

单用户 HotWave 的手机客户端：行情/资讯、AI 对话、简报、模拟盘，以及 Agent 状态（无人工审批）。
**没有账号体系**：首次使用通过扫码与主机配对，后续所有请求携带设备密钥。

## 定位

- **扫码配对**：主机执行 `hotwave pair` 显示二维码，APP 扫码即完成绑定；不需要手机号/密码/注册。
- **单手机约束**：同一 HotWave 实例只允许一部手机；换机需先在主机执行 `hotwave unpair`。
- **直连主机**：通过 Tailscale 访问主机的 8791 端口（HTTP 与 WebSocket `/ws` 同端口）。
- **本地优先**：交易记录、简报、对话历史均来自主机本地 SQLite，不再依赖云端账号。

## 技术栈

| 项 | 选型 |
|---|---|
| 框架 | Flutter ≥ 3.22.1（当前使用鸿蒙分支 `oh-3.22.0`，Dart 3.4） |
| 状态 | Riverpod 2.x |
| 路由 | GoRouter 12（`StatefulShellRoute.indexedStack` + 4 Tab 底部导航） |
| UI | TDesign Flutter 0.2.0 |
| 网络 | dio（REST）+ `dart:io HttpClient`（SSE） |
| 扫码 | Android/iOS/macOS 用 `mobile_scanner`；HarmonyOS 用系统 ScanKit（`hotwave/scan` 通道）；都失败时用「粘贴配对链接 / 读取剪贴板」 |
| 存储 | `shared_preferences`（主机地址 + 设备密钥） |
| 图表 | 本地 `flutter_kline`（path 依赖） |

## 目录结构

```
lib/
├─ main.dart                       # PairingStore.load() → HttpUtil.init() → runApp
├─ src/
│  ├─ config/api.dart              # host / baseUrl / 配对与业务接口路径
│  ├─ router/config.dart           # 路由 + 守卫（未配对 → /connect）
│  ├─ store/connection/            # 配对：host + deviceSecret 持久化、兑换、解绑
│  ├─ services/                    # chat / monitor / trade / stock / news / heartbeat / watchlist / account
│  ├─ views/connect/pair_page.dart # 扫码配对 / 配对管理
│  ├─ views/{home,market,stock,trade,heartbeat,user,agent,webview,splash}/
│  └─ utils/http_util.dart         # Dio 单例 + Bearer 设备密钥 + 401 清配对
└─ assets/images/
```

## 配对与连接流程

```
主机：hotwave start → hotwave pair → 二维码 https://host/pair#t=<ticket>

APP：/connect 扫码（或粘贴链接）
  → POST /api/pair/redeem { ticket, deviceName, platform }
  → 保存 host + deviceSecret（SharedPreferences）
  → 跳 /home
```

- 票据 2 分钟有效、单次使用；失败 5 次锁定 10 分钟。
- 已配对设备：`/connect` 变为「配对管理」，可查看主机/设备并解除配对。
- 401（设备被解绑/密钥失效）：清除本地配对并回到 `/connect`。
- 主机地址规范化：补协议、去末尾 `/`、剥离 `/api` 后缀。

## 路由

| 路径 | 页面 | 说明 |
|---|---|---|
| `/connect` | 扫码配对 / 配对管理 | 未配对时全局守卫强制跳转 |
| `/splash` | 启动页 | 品牌动画后按配对状态进入 |
| `/home` | 驾驶舱 | Tab 1 |
| `/stocks` | 股票 | Tab 2 |
| `/news` | 热点 | Tab 3（东财 7×24 资讯） |
| `/my` | 我的 | Tab 4（账户、日志、主题、配对管理） |
| `/chat` | AI 对话 | SSE 流式；流式中发送键变「停止」；支持相册图片、PDF/Word/文本文件与剪贴板文本粘贴（鸿蒙文档选择走系统原生桥） |
| `/heartbeat` | 简报中心 | 未读红点 |
| `/agent` | Agent 状态 | 状态卡 + 中断（进程由主机 launchd/systemd 管理） |
| `/trades` `/trades/analysis` | 交易记录/分析 | 模拟盘为主 |
| `/execution-logs` | 执行日志 | 交易/风控/告警留痕 |
| `/monitor` | 监控告警 | SSE 订阅 |
| `/settings/theme` | 主题设置 | 4 套暗色主题 |
| `/webview` | 内嵌 H5 | 帮助/关于 |

> 已删除：`/login`、`/restricted`、`/settings/profile`、`/settings/hotwave-bindings`。

## 接口约定（与 HotWave 运行时）

- 认证：`Authorization: Bearer <deviceSecret>`；设备密钥优先存 Keychain/Keystore（OHOS 无插件时降级本地存储）；401 → 清配对并跳 `/connect`。
- 成功：`{ ok: true, payload }`；失败：`{ ok: false, error }`。
- 例外：`/api/chat/history` 返回顶层 `messages`；`/api/heartbeat-reports/unread` 返回顶层 `unread`。
- 对话：`POST /api/chat/send`（SSE：`delta / reasoning_delta / thinking / thinking_done / final / done`）。
- 监控：`GET /api/monitor/alerts`（SSE：`monitor_alert / monitor_status`）。
- 行情：`/api/stock/{quote,quote-batch,kline,detail,timeline,trades,f10,hot,search}`。
- 账户：`/api/account/summary` 返回扁平字段 `totalAssets / availableFunds / positionMarketValue`。
- 主机仍在发送 `X-Device-*` 请求头；服务端忽略但不影响功能。

## 运行

```bash
cd apps/mobile
flutter pub get
flutter analyze        # 必须 0 issue
flutter run
```

国内网络：

```bash
PUB_HOSTED_URL=https://pub.flutter-io.cn \
FLUTTER_STORAGE_BASE_URL=https://mirrors.huaweicloud.com/flutter \
flutter pub get
```

> `flutter_kline` 已 vendored 到 `packages/flutter_kline`（Apache-2.0，见根 `THIRD_PARTY_NOTICES.md`），无需外部仓库。

## 构建与分发

| 平台 | 命令 | 说明 |
|---|---|---|
| Android | `flutter build apk --release` | 相机扫码可用 |
| iOS | `flutter build ipa --release` | 需在 Info.plist 声明相机权限（已配置） |
| HarmonyOS | DevEco / `flutter build hap` | 扫码走系统 ScanKit（EntryAbility 内置 `hotwave/scan` 通道）；也可粘贴配对链接 |
| macOS | `flutter build macos` | 本机调试 |

> 发布前请配置自己的 release 签名：在 `android/key.properties` 写入 keystore 信息（该文件不入库）。未配置时 release 构建会回退 debug 签名，仅适合侧载自用。

### 已生成的安装包

不通过应用商店分发，安装包由 [GitHub Releases](https://github.com/corning/hotwave/releases/tag/v0.2.11) 托管（本地构建产物放在 `release/` 目录）：

| 平台 | 文件 | 构建方式 |
|---|---|---|
| Android | [HotWave-1.0.2-android.apk](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-1.0.2-android.apk) | `flutter build apk --release`（当前无 release 密钥，debug 签名） |
| HarmonyOS | [HotWave-1.0.2-harmonyos.hap](https://github.com/corning/hotwave/releases/download/v0.2.11/HotWave-1.0.2-harmonyos.hap) | DevEco / `flutter build hap`（调试签名，需开发者模式 `hdc install`） |
| iOS | 暂未提供 | 需要 Apple 开发者账号与 Xcode 签名 |

### 扫码下载

| Android（APK） | HarmonyOS（HAP） |
|:---:|:---:|
| <img src="../../docs/assets/qrcode-android.png" width="150" alt="Android APK 下载二维码" /> | <img src="../../docs/assets/qrcode-harmonyos.png" width="150" alt="HarmonyOS HAP 下载二维码" /> |

二维码指向 GitHub Releases（`v0.2.11`）下的对应安装包，手机扫码即可直接下载。

校验文件：[SHA256SUMS-mobile.txt](https://github.com/corning/hotwave/releases/download/v0.2.11/SHA256SUMS-mobile.txt)。Android release 包仅允许 HTTPS（Tailscale 访问）；局域网明文 HTTP 配对请使用 debug 构建。

## License

**Business Source License 1.1**（源码可见，非 OSI 开源许可），详见 [LICENSE](LICENSE)。

- 个人非商业使用免费：可自建实例、修改自用、再分发；
- 生产性/商业使用（含付费服务、商业产品集成、企业内部商业运营）需获得书面商业授权；
- 参数：Licensor=Corning，Change Date=2030-12-09，Change License=MIT（到期后自动转 MIT）；
- 第三方组件 `flutter_kline` 仍为 Apache-2.0，见仓库根 `THIRD_PARTY_NOTICES.md`。
