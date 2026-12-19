# 第三方组件声明

本仓库包含以下第三方组件。完整许可证文本见各组件目录内的 `LICENSE`。

## flutter_kline（vendored）

- 位置：`apps/mobile/packages/flutter_kline`
- 上游：https://github.com/BrinedFish0222/flutter_kline
- 本项目使用的 fork：https://github.com/corning/flutter_kline
- 许可证：Apache License 2.0
- 说明：仅收录运行所需的 `lib/`、`pubspec.yaml` 与许可证文件，示例与平台工程未纳入。

> 注意：客户端（apps/mobile、apps/desktop）整体采用 Business Source License 1.1（源码可见，非 OSI 开源许可），但其中第三方组件（如上）仍按其原始许可证分发；BSL 的授权范围不改变第三方的授权条款。

## 其他依赖

Node 与 Flutter 依赖的许可证随各自 npm / pub 包分发，见根 `pnpm-lock.yaml` 与 `apps/mobile/pubspec.lock`。

内置 OCR 使用 `ddddocr-node`（MIT，模型随包分发）与 `onnxruntime-node`（MIT）等 npm 依赖，完整许可证见对应包目录。
